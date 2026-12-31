using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using UiTimer = System.Windows.Forms.Timer;

// Standalone TEST client for the Windows 10 .NET Framework. No SOGA integration.
internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--self-test") return SelfTest.Run();
        bool background = args.Length == 1 && args[0] == "--background";
        using (var mutex = new Mutex(false, @"Local\CafeFlorePosNotifierTest-v1"))
        {
            bool owned = false;
            try
            {
                try { owned = mutex.WaitOne(0); }
                catch (AbandonedMutexException) { owned = true; }
                if (!owned) return 0;
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var context = new Notifier(background)) Application.Run(context);
                return 0;
            }
            finally { if (owned) mutex.ReleaseMutex(); }
        }
    }
}

public sealed class LocalState
{
    public string token { get; set; }
    public string day { get; set; }
    public List<string> sent { get; set; }
    public Dictionary<string,long> snoozedUntilUtcTicks { get; set; }
    public LocalState() { token = ""; day = ""; sent = new List<string>(); snoozedUntilUtcTicks = new Dictionary<string,long>(StringComparer.Ordinal); }
}
public sealed class Group
{
    public string key { get; set; }
    public string category { get; set; }
    public string time { get; set; }
    public int count { get; set; }
}
public sealed class Feed
{
    public string day { get; set; }
    public List<Group> groups { get; set; }
    public long expiresAt { get; set; }
}
public sealed class Communication
{
    public string id { get; set; }
    public string title { get; set; }
    public string message { get; set; }
    public int revision { get; set; }
    public string occurrence_day { get; set; }
    public string show_from { get; set; }
    public string show_until { get; set; }
    internal string Key { get { return occurrence_day+"|notice|"+id+"|"+revision.ToString(CultureInfo.InvariantCulture); } }
}
public sealed class CommunicationsFeed
{
    public int version { get; set; }
    public bool ready { get; set; }
    public string day { get; set; }
    public List<Communication> items { get; set; }
}
public sealed class AckResult
{
    public bool ok { get; set; }
    public bool alreadyAcknowledged { get; set; }
}
internal sealed class PollResult
{
    internal Feed Tasks;
    internal CommunicationsFeed Communications;
    internal int CommunicationsStatus;
}
public sealed class PairResult
{
    public string token { get; set; }
    public long expiresAt { get; set; }
}

internal static class Rules
{
    internal static readonly Dictionary<string,string> Labels = new Dictionary<string,string> {
        {"opening","Otwarcie kawiarni"},{"production","Produkcja i zapasy"},{"day","W trakcie dnia"},
        {"tidy","Kontrola porządku"},{"handover","Przekazanie zmiany"},{"closing","Zamknięcie kawiarni"},{"weekly_cleaning","Porządki tygodniowe"}
    };
    internal static bool ValidToken(string value) { return value != null && Regex.IsMatch(value, "^[a-f0-9]{64}$", RegexOptions.CultureInvariant); }
    internal static bool ValidDay(string value)
    {
        DateTime date;
        return value != null && DateTime.TryParseExact(value,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out date);
    }
    internal static string NormalizeCode(string raw) { return raw.Trim().Replace("-", "").Replace(" ", "").ToUpperInvariant(); }
    internal static bool ValidCode(string value) { return value != null && Regex.IsMatch(value,"^[A-F0-9]{16}$",RegexOptions.CultureInvariant); }
    internal static void ValidateFeed(Feed value)
    {
        if (value == null || !ValidDay(value.day) || value.groups == null || value.groups.Count > 2000 || value.expiresAt <= 0) throw new InvalidDataException();
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var group in value.groups)
            if (group == null || group.category == null || !Labels.ContainsKey(group.category) || group.time == null || !Regex.IsMatch(group.time,"^([01][0-9]|2[0-3]):[0-5][0-9]$") || group.count < 1 || group.count > 10000 || group.key != value.day+"|"+group.category+"|"+group.time || !keys.Add(group.key)) throw new InvalidDataException();
    }
    internal static List<Group> Pending(Feed feed,LocalState state)
    {
        ValidateFeed(feed);
        var sent = state.day == feed.day ? new HashSet<string>(state.sent,StringComparer.Ordinal) : new HashSet<string>(StringComparer.Ordinal);
        return feed.groups.FindAll(group => !sent.Contains(group.key));
    }
    internal static void ValidateCommunications(CommunicationsFeed feed)
    {
        if(feed==null||feed.version!=1||!ValidDay(feed.day)||feed.items==null||feed.items.Count>30||(!feed.ready&&feed.items.Count!=0))throw new InvalidDataException();
        var keys=new HashSet<string>(StringComparer.Ordinal);
        foreach(var item in feed.items)
            if(item==null||item.occurrence_day!=feed.day||item.id==null||!Regex.IsMatch(item.id,"^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")||item.revision<1||item.title==null||item.title.Length<1||item.title.Length>240||item.message==null||item.message.Length<1||item.message.Length>2000||!ValidTime(item.show_from)||!ValidTime(item.show_until)||String.CompareOrdinal(item.show_until,item.show_from)<=0||!keys.Add(item.Key))throw new InvalidDataException();
    }
    private static bool ValidTime(string v){return v!=null&&Regex.IsMatch(v,"^([01][0-9]|2[0-3]):[0-5][0-9]$");}
    // The server feed, not mere display, decides whether an occurrence is still pending.
    // Old 3C.3 "sent" notice keys are deliberately ignored so unacknowledged items recover.
    internal static List<Communication> PendingCommunications(CommunicationsFeed feed,LocalState state,DateTime utcNow,bool replay)
    {
        ValidateCommunications(feed);
        var remaining=new List<Communication>();
        foreach(var item in feed.items){
            long until;
            bool deferred=state.day==feed.day&&state.snoozedUntilUtcTicks.TryGetValue(item.Key,out until)&&until>utcNow.Ticks;
            if(replay||!deferred)remaining.Add(item);
        }
        remaining.Sort((a,b)=>{int byTime=String.CompareOrdinal(a.show_from,b.show_from);return byTime!=0?byTime:String.CompareOrdinal(a.Key,b.Key);});
        return remaining;
    }
    private static LocalState CopyForDay(LocalState state,string day)
    {
        return new LocalState{token=state.token,day=day,
            sent=state.day==day?new List<string>(state.sent):new List<string>(),
            snoozedUntilUtcTicks=state.day==day?new Dictionary<string,long>(state.snoozedUntilUtcTicks,StringComparer.Ordinal):new Dictionary<string,long>(StringComparer.Ordinal)};
    }
    internal static LocalState Snooze(Communication item,LocalState state,DateTime utcNow)
    {
        var next=CopyForDay(state,item.occurrence_day);
        foreach(var key in new List<string>(next.snoozedUntilUtcTicks.Keys))if(next.snoozedUntilUtcTicks[key]<=utcNow.Ticks)next.snoozedUntilUtcTicks.Remove(key);
        next.snoozedUntilUtcTicks[item.Key]=utcNow.AddMinutes(15).Ticks;
        if(next.snoozedUntilUtcTicks.Count>2000)throw new InvalidDataException();
        return next;
    }
    internal static LocalState Mark(Feed feed, LocalState state, List<Group> groups)
    {
        var next=CopyForDay(state,feed.day);
        var keys=new HashSet<string>(next.sent,StringComparer.Ordinal);
        foreach(Group group in groups)keys.Add(group.key);
        next.sent=new List<string>(keys);
        return next;
    }
}

internal sealed class StateStore
{
    private readonly string path;
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("CafeFlore:POS:TEST:v1");
    internal StateStore(string path) { this.path=path; }
    internal static StateStore Default() { return new StateStore(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CafeFlore-Pos-Test","state.bin")); }
    private static JavaScriptSerializer Serializer() { return new JavaScriptSerializer { MaxJsonLength=256000, RecursionLimit=10 }; }
    internal LocalState Load()
    {
        if (!File.Exists(path)) return new LocalState();
        if (new FileInfo(path).Length > 300000) throw new InvalidDataException();
        byte[] raw=ProtectedData.Unprotect(File.ReadAllBytes(path),Entropy,DataProtectionScope.CurrentUser);
        try {
            var state=Serializer().Deserialize<LocalState>(Encoding.UTF8.GetString(raw));
            if (state==null || state.token==null || (state.token!=""&&!Rules.ValidToken(state.token)) || state.day==null || (state.day!=""&&!Rules.ValidDay(state.day)) || state.sent==null || state.sent.Count>10080) throw new InvalidDataException();
            foreach(var key in state.sent) if(key==null || key.Length>80 || !key.StartsWith(state.day+"|",StringComparison.Ordinal)) throw new InvalidDataException();
            // Missing property in the earlier encrypted state is backwards compatible.
            if(state.snoozedUntilUtcTicks==null)state.snoozedUntilUtcTicks=new Dictionary<string,long>(StringComparer.Ordinal);
            if(state.snoozedUntilUtcTicks.Count>2000)throw new InvalidDataException();
            foreach(var pair in state.snoozedUntilUtcTicks)
                if(pair.Key.Length>80||!pair.Key.StartsWith(state.day+"|notice|",StringComparison.Ordinal)||pair.Value<1||pair.Value>DateTime.MaxValue.Ticks)throw new InvalidDataException();
            return state;
        } finally { Array.Clear(raw,0,raw.Length); }
    }
    internal void Save(LocalState state)
    {
        string dir=Path.GetDirectoryName(path);Directory.CreateDirectory(dir);
        string tmp=Path.Combine(dir,"state-"+Guid.NewGuid().ToString("N")+".tmp");
        byte[] raw=Encoding.UTF8.GetBytes(Serializer().Serialize(state));
        try {
            if(raw.Length>250000)throw new InvalidDataException();
            byte[] encrypted=ProtectedData.Protect(raw,Entropy,DataProtectionScope.CurrentUser);
            File.WriteAllBytes(tmp,encrypted);
            if(File.Exists(path))File.Replace(tmp,path,null); else File.Move(tmp,path);
        } finally {Array.Clear(raw,0,raw.Length);if(File.Exists(tmp))File.Delete(tmp);}
    }
}

internal sealed class ApiFailure : Exception
{
    internal readonly int Status;
    internal ApiFailure(int status) { Status=status; }
}
internal static class Api
{
    private const string BaseUrl="https://test.flore.brdabikes.pl/api/";
    private const string Origin="https://test.flore.brdabikes.pl";
    private static JavaScriptSerializer Serializer() {return new JavaScriptSerializer{MaxJsonLength=256000,RecursionLimit=12};}
    private static T Request<T>(string route,string method,string token,object body)
    {
        var req=(HttpWebRequest)WebRequest.Create(BaseUrl+route);
        req.Method=method;req.AllowAutoRedirect=false;req.Timeout=8000;req.ReadWriteTimeout=8000;
        req.Accept="application/json";req.UserAgent="CafeFlore-POS-TEST/1.1";req.CachePolicy=new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
        if(token!=null)req.Headers["X-Flore-Device"]=token;
        try {
            if(body!=null){req.ContentType="application/json";req.Headers["Origin"]=Origin;byte[] bytes=Encoding.UTF8.GetBytes(Serializer().Serialize(body));req.ContentLength=bytes.Length;using(Stream input=req.GetRequestStream())input.Write(bytes,0,bytes.Length);Array.Clear(bytes,0,bytes.Length);}
            using(var response=(HttpWebResponse)req.GetResponse()){
                if(response.StatusCode!=HttpStatusCode.OK || response.ContentType==null || !response.ContentType.StartsWith("application/json",StringComparison.OrdinalIgnoreCase))throw new ApiFailure((int)response.StatusCode);
                using(var data=response.GetResponseStream()) using(var buffer=new MemoryStream()) {
                    var chunk=new byte[4096];int read;
                    while((read=data.Read(chunk,0,chunk.Length))>0){if(buffer.Length+read>256000)throw new InvalidDataException();buffer.Write(chunk,0,read);}
                    return Serializer().Deserialize<T>(Encoding.UTF8.GetString(buffer.ToArray()));
                }
            }
        } catch(WebException ex){var response=ex.Response as HttpWebResponse;if(response!=null){int status=(int)response.StatusCode;response.Dispose();throw new ApiFailure(status);}throw new ApiFailure(0);}
    }
    internal static PairResult Pair(string code)
    {
        if(!Rules.ValidCode(code))throw new InvalidDataException();
        PairResult result=Request<PairResult>("pos-pair","POST",null,new {code=code});
        if(result==null||!Rules.ValidToken(result.token)||result.expiresAt<=0)throw new InvalidDataException();return result;
    }
    internal static Feed Poll(string token)
    {
        if(!Rules.ValidToken(token))throw new ApiFailure(401);
        Feed result=Request<Feed>("pos-feed","GET",token,null);Rules.ValidateFeed(result);return result;
    }
    internal static CommunicationsFeed PollCommunications(string token)
    {
        if(!Rules.ValidToken(token))throw new ApiFailure(401);
        var result=Request<CommunicationsFeed>("pos-communications","GET",token,null);Rules.ValidateCommunications(result);return result;
    }
    internal static AckResult Acknowledge(string token,Communication item)
    {
        if(!Rules.ValidToken(token))throw new ApiFailure(401);
        var result=Request<AckResult>("pos-communication-ack","POST",token,new {id=item.id,revision=item.revision,occurrence_day=item.occurrence_day});
        if(result==null||!result.ok)throw new InvalidDataException();
        return result;
    }

}

internal sealed class Notifier : ApplicationContext
{
    private readonly UiTimer timer=new UiTimer();
    private readonly UiTimer hide=new UiTimer();
    private readonly UiTimer hideTasks=new UiTimer();
    private readonly NotifyIcon tray;
    private readonly ToolStripMenuItem status;
    private readonly ToolStripMenuItem pair;
    private readonly ToolStripMenuItem refresh;
    private readonly StateStore store=StateStore.Default();
    private LocalState state=new LocalState();
    private bool polling,pairing,acknowledging,exiting,allowPoll=true;
    private bool firstTick=true;
    private readonly bool background;
    private Form banner,taskBanner;
    private Communication visibleNotice;
    private long ackGeneration;
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();

    internal Notifier(bool background)
    {
        this.background=background;
        status=new ToolStripMenuItem("Cafe Flore TEST — uruchamianie") { Enabled=false };
        pair=new ToolStripMenuItem("Sparuj urządzenie TEST",null,(s,e)=>Pair());
        refresh=new ToolStripMenuItem("Sprawdź teraz",null,(s,e)=>Poll());
        var menu=new ContextMenuStrip();menu.Items.Add(status);menu.Items.Add(new ToolStripSeparator());menu.Items.Add(pair);menu.Items.Add(refresh);
        menu.Items.Add(new ToolStripMenuItem("Pokaż aktualny komunikat",null,(s,e)=>Poll(true)));
        menu.Items.Add(new ToolStripMenuItem("Próba kliknięcia komunikatu",null,(s,e)=>DemoCommunication()));
        menu.Items.Add(new ToolStripMenuItem("Próba banera (15 sekund)",null,(s,e)=>ShowBanner("Kontrola porządku","Lokalna próba — bez połączenia z zadaniami.")));
        menu.Items.Add(new ToolStripSeparator());menu.Items.Add(new ToolStripMenuItem("Zakończ moduł",null,(s,e)=>ExitThread()));
        tray=new NotifyIcon{Icon=SystemIcons.Information,Visible=true,ContextMenuStrip=menu,Text="Cafe Flore TEST"};
        try{state=store.Load();}catch{allowPoll=false;SetStatus("Nie można odczytać ustawień. Sparuj ponownie.");}
        if(allowPoll)SetStatus(Rules.ValidToken(state.token)?"Czekam na dane…":"Nie sparowano urządzenia");
        timer.Interval=1000;timer.Tick+=(s,e)=>{timer.Interval=30000;if(firstTick){firstTick=false;if(!background&&!Rules.ValidToken(state.token)){Pair();return;}}Poll();};timer.Start();
        hide.Interval=2200;hide.Tick+=(s,e)=>{CloseBanner();Poll();};
        hideTasks.Interval=15000;hideTasks.Tick+=(s,e)=>{CloseTaskBanner();Poll();};
    }
    private void SetStatus(string value)
    {
        status.Text=value;
        string tip="Flore TEST: "+value;tray.Text=tip.Length>63?tip.Substring(0,63):tip;
    }
    private void Busy(bool busy)
    {
        pair.Enabled=!busy;refresh.Enabled=!busy;
    }
    private void Pair()
    {
        if(exiting||polling||pairing||acknowledging)return;
        CloseBanner();CloseTaskBanner();
        pairing=true;Busy(true);
        try{
            using(var dialog=new PairDialog()){
                if(dialog.ShowDialog()!=DialogResult.OK)return;
                var result=dialog.Result;
                var next=new LocalState{token=result.token,day=state.day,sent=new List<string>(state.sent),snoozedUntilUtcTicks=new Dictionary<string,long>(state.snoozedUntilUtcTicks,StringComparer.Ordinal)};
                try{store.Save(next);state=next;allowPoll=true;SetStatus("Sparowano. Odczyt zadań…");}
                catch{allowPoll=false;SetStatus("Błąd zapisu urządzenia. Sparuj ponownie.");MessageBox.Show("Klucza nie udało się bezpiecznie zapisać lokalnie. Sprawdź dostęp do profilu Windows, wygeneruj nowy kod i sparuj ponownie.","Café Flore TEST",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
            }
        }finally{pairing=false;Busy(false);}
        if(allowPoll)Poll();
    }
    private void Poll(bool replay=false)
    {
        if(exiting||polling||pairing||acknowledging||!allowPoll||!Rules.ValidToken(state.token))return;
        polling=true;Busy(true);string token=state.token;long generation=ackGeneration;
        var worker=new BackgroundWorker();worker.DoWork+=(s,e)=>{
            var result=new PollResult{Tasks=Api.Poll(token)};
            try{result.Communications=Api.PollCommunications(token);}
            catch(ApiFailure ex){result.CommunicationsStatus=ex.Status;}
            catch{result.CommunicationsStatus=0;}
            e.Result=result;
        };
        worker.RunWorkerCompleted+=(s,e)=>{
            polling=false;worker.Dispose();if(exiting)return;Busy(acknowledging);
            // Never reopen an occurrence from a response begun before confirmation.
            if(acknowledging)return;
            if(generation!=ackGeneration){Poll();return;}
            if(e.Error!=null){
                CloseBanner();CloseTaskBanner();
                var failure=e.Error as ApiFailure;
                if(failure!=null&&failure.Status==401){allowPoll=false;SetStatus("Dostęp wygasł lub cofnięty. Sparuj ponownie.");}
                else if(failure!=null&&failure.Status==403){allowPoll=false;SetStatus("Serwer odrzucił instalację TEST. Skontaktuj się z właścicielem.");}
                else{SetStatus("Brak świeżych danych. Ponowię próbę.");}
                return;
            }
            try{
                var result=(PollResult)e.Result;var feed=result.Tasks;
                var comm=result.Communications;
                if(comm!=null&&feed.day!=comm.day)comm=null; // midnight between requests
                if(visibleNotice!=null&&(comm==null||!comm.ready||!comm.items.Exists(item=>item.Key==visibleNotice.Key)))CloseBanner();
                if(result.CommunicationsStatus==401){allowPoll=false;CloseBanner();CloseTaskBanner();SetStatus("Dostęp wygasł. Sparuj ponownie.");return;}
                var pending=Rules.Pending(feed,state);
                // Keep required passive task reminders independent of a persistent notice.
                // They use a separate corner and never overlap the interactive banner.
                if(!replay&&pending.Count>0&&taskBanner==null){
                    int total=0;foreach(var group in pending)total+=group.count;
                    string title=pending.Count==1?Rules.Labels[pending[0].category]:"Masz obowiązki do wykonania";
                    string detail=pending.Count==1?pending[0].time+" · Do wykonania: "+total:"Do wykonania: "+total+" · "+pending.Count+" grup(y)";
                    var marked=Rules.Mark(feed,state,pending);
                    store.Save(marked);
                    if(!ShowBanner(title,detail)){try{store.Save(state);}catch{allowPoll=false;}SetStatus("Przypomnienia oczekują na wolne miejsce na ekranie.");}
                    else{state=marked;SetStatus("Wyświetlono przypomnienie · "+DateTime.Now.ToString("HH:mm"));}
                }
                // Do not replace an unconfirmed communication or open over a task banner.
                if(banner!=null||taskBanner!=null)return;
                if(comm!=null&&comm.ready){
                    var notices=Rules.PendingCommunications(comm,state,DateTime.UtcNow,replay);
                    if(notices.Count>0){
                        var item=notices[0];
                        if(!ShowCommunication(item,false)){SetStatus("Nie można pokazać komunikatu bez zmiany fokusu.");return;}
                        SetStatus("Komunikat POS · "+DateTime.Now.ToString("HH:mm"));return;
                    }
                }
                if(replay){
                    SetStatus(comm!=null&&comm.ready?"Brak aktualnych komunikatów":result.CommunicationsStatus==403?"Sparuj urządzenie kodem z komunikatami POS":"Komunikaty POS niedostępne.");
                    return;
                }
                SetStatus("Połączono · "+DateTime.Now.ToString("HH:mm"));
            }catch{SetStatus("Błąd zapisu lub danych — przypomnienie wstrzymane.");}
        };worker.RunWorkerAsync();
    }
    private void DemoCommunication()
    {
        if(polling||acknowledging||pairing||banner!=null||taskBanner!=null)return;
        ShowCommunication(new Communication{title="Próba lokalna",message="Dotknij przycisku, aby sprawdzić, czy baner pozwala kliknąć bez przełączania okna SOGA. To nie jest rzeczywisty komunikat.",show_until="--:--"},true);
    }
    private bool ShowCommunication(Communication item,bool demo)
    {
        if(banner!=null||taskBanner!=null)return false;
        IntPtr previous=GetForegroundWindow();
        try{
            var form=new CommunicationBanner(Screen.FromHandle(previous).WorkingArea,item,demo);
            banner=form;visibleNotice=demo?null:item;
            form.ConfirmClicked+=(s,e)=>{if(demo){form.Complete("Próba kliknięcia OK — bez zapisu.");hide.Stop();hide.Interval=2200;hide.Start();}else Acknowledge(item,form);};
            form.LaterClicked+=(s,e)=>{
                if(acknowledging)return;
                if(demo){CloseBanner();return;}
                try{
                    var next=Rules.Snooze(item,state,DateTime.UtcNow);
                    store.Save(next);state=next;CloseBanner();SetStatus("Odroczono komunikat o 15 min.");Poll();
                }catch{form.Retry("Nie zapisano odroczenia. Spróbuj ponownie.");}
            };
            form.Show();
            if(GetForegroundWindow()!=previous){CloseBanner();return false;}
            hide.Stop();return true; // Remain visible while the server reports this occurrence pending.
        }catch{CloseBanner();return false;}
    }
    private void Acknowledge(Communication item,CommunicationBanner form)
    {
        if(exiting||acknowledging||form!=banner)return;
        if(!Rules.ValidToken(state.token)){form.Complete("Brak parowania. Otwórz moduł TEST.");return;}
        acknowledging=true;hide.Stop();Busy(true);form.Working();
        string token=state.token;
        var worker=new BackgroundWorker();worker.DoWork+=(s,e)=>e.Result=Api.Acknowledge(token,item);
        worker.RunWorkerCompleted+=(s,e)=>{
            acknowledging=false;worker.Dispose();if(exiting)return;Busy(polling);
            if(form!=banner)return;
            if(e.Error==null){
                var result=(AckResult)e.Result;
                ackGeneration++;
                form.Complete(result.alreadyAcknowledged?"Komunikat już potwierdzony.":"Potwierdzono — stanowisko POS.");
                SetStatus("Komunikat potwierdzony.");hide.Interval=2200;hide.Start();return;
            }
            var fail=e.Error as ApiFailure;
            if(fail!=null&&(fail.Status==401||fail.Status==403||fail.Status==409||fail.Status==404)){
                ackGeneration++;form.Complete("Komunikat już niedostępny lub brak dostępu.");hide.Interval=4500;hide.Start();
                if(fail.Status==401)allowPoll=false;
                SetStatus("Nie zapisano nowego potwierdzenia.");return;
            }
            form.Retry("Nie potwierdzono zapisu. Spróbuj ponownie.");
        };worker.RunWorkerAsync();
    }
    private bool ShowBanner(string title,string detail)
    {
        if(taskBanner!=null)return false;IntPtr previous=GetForegroundWindow();
        try{
            var area=Screen.FromHandle(previous).WorkingArea;
            var form=new Banner(area,title,detail);
            if(banner!=null&&form.Bounds.IntersectsWith(banner.Bounds)){
                form.Location=new Point(area.Left+12,area.Top+12);
                if(form.Bounds.IntersectsWith(banner.Bounds)){form.Dispose();return false;}
            }
            taskBanner=form;taskBanner.Show();
            if(GetForegroundWindow()!=previous){CloseTaskBanner();return false;}
            hideTasks.Start();return true;
        }catch{CloseTaskBanner();return false;}
    }
    private void CloseBanner(){hide.Stop();visibleNotice=null;if(banner!=null){banner.Close();banner.Dispose();banner=null;}}
    private void CloseTaskBanner(){hideTasks.Stop();if(taskBanner!=null){taskBanner.Close();taskBanner.Dispose();taskBanner=null;}}
    protected override void ExitThreadCore(){exiting=true;timer.Stop();CloseBanner();CloseTaskBanner();tray.Visible=false;base.ExitThreadCore();}
    protected override void Dispose(bool disposing){if(disposing){timer.Dispose();hide.Dispose();hideTasks.Dispose();tray.ContextMenuStrip.Dispose();tray.Dispose();}base.Dispose(disposing);}
}

internal sealed class PairDialog : Form
{
    private readonly TextBox code=new TextBox();
    private readonly Button submit=new Button();
    private readonly Label info=new Label();
    private bool working;
    internal PairResult Result;
    internal PairDialog(){
        Text="Café Flore · parowanie TEST";StartPosition=FormStartPosition.CenterScreen;FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;MinimizeBox=false;ShowInTaskbar=true;ClientSize=new Size(410,206);
        var label=new Label{Text="Na laptopie: Ustawienia → Powiadomienia na POS · TEST → wybierz właściwy kod. Wpisz go tutaj.",Location=new Point(16,14),Size=new Size(378,52)};
        code.Location=new Point(16,72);code.Width=378;code.MaxLength=32;code.CharacterCasing=CharacterCasing.Upper;
        info.Location=new Point(16,102);info.Size=new Size(378,50);info.Text="Kod ważny 10 minut. Nie używaj PIN-u pracownika.";
        submit.Text="Sparuj TEST";submit.Location=new Point(274,159);submit.Size=new Size(120,33);submit.Click+=(s,e)=>StartPair();
        var cancel=new Button{Text="Anuluj",Location=new Point(158,159),Size=new Size(104,33),DialogResult=DialogResult.Cancel};
        Controls.AddRange(new Control[]{label,code,info,submit,cancel});AcceptButton=submit;CancelButton=cancel;
        FormClosing+=(s,e)=>{if(working)e.Cancel=true;};
    }
    private void StartPair(){
        if(working)return;string value=Rules.NormalizeCode(code.Text);if(!Rules.ValidCode(value)){info.Text="Wpisz 16 znaków kodu z panelu. Możesz pominąć myślniki.";return;}
        working=true;submit.Enabled=false;code.Enabled=false;info.Text="Łączenie wyłącznie z test.flore.brdabikes.pl…";
        var worker=new BackgroundWorker();worker.DoWork+=(s,e)=>e.Result=Api.Pair(value);
        worker.RunWorkerCompleted+=(s,e)=>{working=false;worker.Dispose();submit.Enabled=true;code.Enabled=true;
            if(e.Error!=null){var failure=e.Error as ApiFailure;info.Text=failure!=null&&failure.Status==401?"Kod nieprawidłowy lub wygasł. Wygeneruj nowy.":"Brak połączenia lub serwer TEST nie jest zaktualizowany.";return;}
            Result=(PairResult)e.Result;code.Clear();DialogResult=DialogResult.OK;Close();};worker.RunWorkerAsync();
    }
}

// Based on the actual POS-tested local probe. Passive overlay; no focus or mouse actions.
internal sealed class Banner : Form
{
    private const int WS_EX_NOACTIVATE=0x08000000, WS_EX_TOOLWINDOW=0x80, WS_EX_TRANSPARENT=0x20, WM_MOUSEACTIVATE=0x21, MA_NOACTIVATE=3;
    private readonly string title,detail;
    internal Banner(Rectangle area,string title,string detail){
        this.title=title;this.detail=detail;Text="Cafe Flore TEST";FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;StartPosition=FormStartPosition.Manual;AutoScaleMode=AutoScaleMode.None;BackColor=Color.FromArgb(43,74,58);Size=new Size(Math.Min(360,Math.Max(160,area.Width-24)),108);Location=new Point(Math.Max(area.Left,area.Right-Width-12),area.Top+12);Opacity=0.96;TopMost=true;DoubleBuffered=true;
    }
    protected override bool ShowWithoutActivation{get{return true;}}
    protected override CreateParams CreateParams{get{CreateParams cp=base.CreateParams;cp.ExStyle|=WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW|WS_EX_TRANSPARENT;return cp;}}
    protected override void WndProc(ref Message m){if(m.Msg==WM_MOUSEACTIVATE){m.Result=new IntPtr(MA_NOACTIVATE);return;}base.WndProc(ref m);}
    protected override void OnPaint(PaintEventArgs e){base.OnPaint(e);using(Font header=new Font("Segoe UI",11,FontStyle.Bold))using(Font body=new Font("Segoe UI",10,FontStyle.Regular))using(Brush white=new SolidBrush(Color.White))using(Brush accent=new SolidBrush(Color.FromArgb(208,229,188))){e.Graphics.FillRectangle(accent,0,0,5,Height);e.Graphics.DrawString("Café Flore · TEST",header,white,new RectangleF(16,10,Width-24,26));e.Graphics.DrawString(title,body,white,new RectangleF(16,40,Width-24,24));e.Graphics.DrawString(detail,body,accent,new RectangleF(16,69,Width-24,32));}}
}

// Interactive only within this small popup. No activation on appearance or mouse click.
internal sealed class CommunicationBanner : Form
{
    private const int WS_EX_NOACTIVATE=0x08000000, WS_EX_TOOLWINDOW=0x80, WM_MOUSEACTIVATE=0x21, MA_NOACTIVATE=3;
    private readonly Button confirm, later;
    private readonly Label info;
    private readonly UiTimer arm=new UiTimer();
    internal event EventHandler ConfirmClicked, LaterClicked;
    internal CommunicationBanner(Rectangle area,Communication item,bool demo)
    {
        Text="Café Flore · Komunikat TEST";FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;
        StartPosition=FormStartPosition.Manual;AutoScaleMode=AutoScaleMode.None;TopMost=true;
        BackColor=Color.FromArgb(43,74,58);ForeColor=Color.White;
        int w=Math.Min(420,Math.Max(240,area.Width-24));
        int maxH=Math.Min(330,Math.Max(190,area.Height-24));
        string copy=item.title+"\r\n\r\n"+item.message;
        int bodyHeight;
        using(var bodyFont=new Font("Segoe UI",11))
            bodyHeight=TextRenderer.MeasureText(copy,bodyFont,new Size(Math.Max(100,w-48),10000),TextFormatFlags.WordBreak|TextFormatFlags.TextBoxControl).Height+10;
        int h=Math.Min(maxH,Math.Max(190,bodyHeight+124));
        ClientSize=new Size(w,h);Location=new Point(Math.Max(area.Left,area.Right-w-12),area.Top+12);
        var heading=new Label{Text=demo?"Café Flore · PRÓBA":"Café Flore · KOMUNIKAT TEST",Location=new Point(14,9),Size=new Size(w-28,22),ForeColor=Color.FromArgb(208,229,188),Font=new Font("Segoe UI",10,FontStyle.Bold)};
        var message=new TextBox{Text=copy,Location=new Point(14,35),Size=new Size(w-28,h-119),Multiline=true,ReadOnly=true,ScrollBars=bodyHeight>h-119?ScrollBars.Vertical:ScrollBars.None,TabStop=false,BorderStyle=BorderStyle.None,BackColor=BackColor,ForeColor=ForeColor,Font=new Font("Segoe UI",11)};
        info=new Label{Text=demo?"Próba bez zapisu":"Ważne do "+item.show_until+" · potwierdza stanowisko POS",Location=new Point(14,h-79),Size=new Size(w-28,32),ForeColor=Color.FromArgb(208,229,188),Font=new Font("Segoe UI",9)};
        confirm=new Button{Text="Przyjęłam do wiadomości",Location=new Point(14,h-43),Size=new Size(w-146,34),FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(208,229,188),ForeColor=Color.FromArgb(29,55,43),Font=new Font("Segoe UI",10,FontStyle.Bold),TabStop=false,Enabled=false};
        later=new Button{Text="Później · 15 min",Location=new Point(w-124,h-43),Size=new Size(110,34),FlatStyle=FlatStyle.Flat,BackColor=BackColor,ForeColor=ForeColor,TabStop=false,Enabled=false};
        confirm.Click+=(s,e)=>{if(ConfirmClicked!=null)ConfirmClicked(this,EventArgs.Empty);};
        later.Click+=(s,e)=>{if(LaterClicked!=null)LaterClicked(this,EventArgs.Empty);};
        Controls.AddRange(new Control[]{heading,message,info,confirm,later});
        arm.Interval=1100;arm.Tick+=(s,e)=>{arm.Stop();confirm.Enabled=true;later.Enabled=true;};Shown+=(s,e)=>arm.Start();
    }
    internal void Working(){arm.Stop();confirm.Enabled=false;later.Enabled=false;info.Text="Zapisywanie na serwerze…";}
    internal void Retry(string text){info.Text=text;confirm.Enabled=true;later.Enabled=true;}
    internal void Complete(string text){info.Text=text;confirm.Enabled=false;later.Enabled=false;}
    protected override bool ShowWithoutActivation{get{return true;}}
    protected override CreateParams CreateParams{get{var cp=base.CreateParams;cp.ExStyle|=WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW;return cp;}}
    protected override void WndProc(ref Message m){if(m.Msg==WM_MOUSEACTIVATE){m.Result=new IntPtr(MA_NOACTIVATE);return;}base.WndProc(ref m);}
    protected override void Dispose(bool disposing){if(disposing)arm.Dispose();base.Dispose(disposing);}
}

internal static class SelfTest
{
    internal static int Run(){
        string dir=Path.Combine(Path.GetTempPath(),"FlorePosFixture_"+Guid.NewGuid().ToString("N"));
        try{
            var token=new string('a',64);var state=new LocalState{token=token};
            var group=new Group{category="tidy",time="11:00",count=1,key="2026-12-30|tidy|11:00"};
            var feed=new Feed{day="2026-12-30",expiresAt=1999999999,groups=new List<Group>{group}};
            Check(Rules.ValidCode(Rules.NormalizeCode("abcd-1234-EFAD-5678")));Check(Rules.Pending(feed,state).Count==1);
            var marked=Rules.Mark(feed,state,feed.groups);Check(Rules.Pending(feed,marked).Count==0);
            var future=new Feed{day="2026-12-31",expiresAt=1999999999,groups=new List<Group>{new Group{category="tidy",time="11:00",count=1,key="2026-12-31|tidy|11:00"}}};Check(Rules.Pending(future,marked).Count==1);
            var store=new StateStore(Path.Combine(dir,"state.bin"));
            Directory.CreateDirectory(dir);
            var originalJson=new JavaScriptSerializer().Serialize(new {token=token,day=feed.day,sent=new List<string>{group.key}});
            File.WriteAllBytes(Path.Combine(dir,"state.bin"),ProtectedData.Protect(Encoding.UTF8.GetBytes(originalJson),Encoding.UTF8.GetBytes("CafeFlore:POS:TEST:v1"),DataProtectionScope.CurrentUser));
            var original=store.Load();Check(original.token==token&&original.snoozedUntilUtcTicks.Count==0&&Rules.Pending(feed,original).Count==0);
            store.Save(state);Check(store.Load().token==token);store.Save(marked);Check(Rules.Pending(feed,store.Load()).Count==0);
            Check(!Encoding.UTF8.GetString(File.ReadAllBytes(Path.Combine(dir,"state.bin"))).Contains(token));
            var notice=new Communication{id="12345678-1234-1234-1234-123456789abc",title="Fixture",message="Synthetic instruction",occurrence_day=feed.day,revision=1,show_from="11:00",show_until="12:00"};
            var communications=new CommunicationsFeed{day=feed.day,version=1,ready=true,items=new List<Communication>{notice}};
            var now=new DateTime(2026,12,30,10,5,0,DateTimeKind.Utc);
            Check(Rules.PendingCommunications(communications,marked,now,false).Count==1);
            // A prior version marked delivery as sent; it is not an acknowledgement.
            marked.sent.Add(notice.Key);store.Save(marked);
            Check(Rules.PendingCommunications(communications,store.Load(),now,false).Count==1);
            var second=new Communication{id="12345678-1234-1234-1234-123456789abd",title="Second",message="Synthetic",occurrence_day=feed.day,revision=1,show_from="11:01",show_until="12:00"};
            communications.items.Insert(0,second);
            Check(Rules.PendingCommunications(communications,marked,now,false)[0].Key==notice.Key);
            var snoozed=Rules.Snooze(notice,marked,now);store.Save(snoozed);
            var restored=store.Load();
            Check(Rules.Pending(feed,restored).Count==0);
            Check(Rules.PendingCommunications(communications,restored,now.AddMinutes(14).AddSeconds(59),false).Count==1);
            Check(Rules.PendingCommunications(communications,restored,now,false)[0].Key==second.Key);
            Check(Rules.PendingCommunications(communications,restored,now.AddMinutes(15),false)[0].Key==notice.Key);
            var twice=Rules.Snooze(notice,restored,now.AddMinutes(15));Check(Rules.PendingCommunications(communications,twice,now.AddMinutes(29).AddSeconds(59),false).Count==1);
            Check(Rules.PendingCommunications(communications,twice,now.AddMinutes(30),false).Count==2);
            Check(Rules.PendingCommunications(communications,restored,now,true).Count==2);
            var afterTask=Rules.Mark(feed,restored,feed.groups);
            Check(Rules.PendingCommunications(communications,afterTask,now,false).Count==1);
            notice.revision=2;Check(Rules.PendingCommunications(communications,restored,now,false).Count==2);
            notice.revision=1;Check(Rules.Pending(future,restored).Count==1);
            var tomorrow=Rules.Mark(future,restored,future.groups);
            Check(tomorrow.snoozedUntilUtcTicks.Count==0);
            // Once the server removes the occurrence (acknowledged, expired, withdrawn),
            // local snooze cannot recreate it.
            communications.items.Remove(notice);
            Check(Rules.PendingCommunications(communications,restored,now.AddMinutes(15),false).Count==1);
            communications.items.Clear();communications.items.Add(notice);
            communications.items.Add(notice);
            bool invalid=false;try{Rules.ValidateCommunications(communications);}catch(InvalidDataException){invalid=true;}Check(invalid);
            communications.items.RemoveAt(1);communications.ready=false;
            invalid=false;try{Rules.ValidateCommunications(communications);}catch(InvalidDataException){invalid=true;}Check(invalid);
            feed.groups.Add(group);bool rejected=false;try{Rules.ValidateFeed(feed);}catch(InvalidDataException){rejected=true;}Check(rejected);
            return 0;
        }catch{return 1;}finally{if(Directory.Exists(dir))Directory.Delete(dir,true);}
    }
    private static void Check(bool value){if(!value)throw new Exception("Self test failure");}
}
