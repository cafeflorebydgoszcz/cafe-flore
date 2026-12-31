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
    public LocalState() { token = ""; day = ""; sent = new List<string>(); }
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
    internal static List<Communication> PendingCommunications(CommunicationsFeed feed,LocalState state,bool replay)
    {
        ValidateCommunications(feed);
        var sent=state.day==feed.day?new HashSet<string>(state.sent,StringComparer.Ordinal):new HashSet<string>(StringComparer.Ordinal);
        return feed.items.FindAll(item=>replay||!sent.Contains(item.Key));
    }
    internal static LocalState MarkCommunication(Communication item,LocalState state)
    {
        var sent=state.day==item.occurrence_day?new HashSet<string>(state.sent,StringComparer.Ordinal):new HashSet<string>(StringComparer.Ordinal);
        sent.Add(item.Key);
        return new LocalState{token=state.token,day=item.occurrence_day,sent=new List<string>(sent)};
    }
    internal static LocalState Mark(Feed feed, LocalState state, List<Group> groups)
    {
        var keys = state.day == feed.day ? new HashSet<string>(state.sent,StringComparer.Ordinal) : new HashSet<string>(StringComparer.Ordinal);
        foreach (Group group in groups) keys.Add(group.key);
        return new LocalState { token=state.token,day=feed.day,sent=new List<string>(keys) };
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
            return state;
        } finally { Array.Clear(raw,0,raw.Length); }
    }
    internal void Save(LocalState state)
    {
        string dir=Path.GetDirectoryName(path);Directory.CreateDirectory(dir);
        string tmp=Path.Combine(dir,"state-"+Guid.NewGuid().ToString("N")+".tmp");
        byte[] raw=Encoding.UTF8.GetBytes(Serializer().Serialize(state));
        try {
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
    private readonly NotifyIcon tray;
    private readonly ToolStripMenuItem status;
    private readonly ToolStripMenuItem pair;
    private readonly ToolStripMenuItem refresh;
    private readonly StateStore store=StateStore.Default();
    private LocalState state=new LocalState();
    private bool polling,pairing,acknowledging,exiting,allowPoll=true;
    private bool firstTick=true;
    private readonly bool background;
    private Form banner;
    private Communication visibleNotice;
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
        hide.Interval=15000;hide.Tick+=(s,e)=>CloseBanner();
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
        CloseBanner();
        pairing=true;Busy(true);
        try{
            using(var dialog=new PairDialog()){
                if(dialog.ShowDialog()!=DialogResult.OK)return;
                var result=dialog.Result;
                var next=new LocalState{token=result.token,day=state.day,sent=new List<string>(state.sent)};
                try{store.Save(next);state=next;allowPoll=true;SetStatus("Sparowano. Odczyt zadań…");}
                catch{allowPoll=false;SetStatus("Błąd zapisu urządzenia. Sparuj ponownie.");MessageBox.Show("Klucza nie udało się bezpiecznie zapisać lokalnie. Sprawdź dostęp do profilu Windows, wygeneruj nowy kod i sparuj ponownie.","Café Flore TEST",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
            }
        }finally{pairing=false;Busy(false);}
        if(allowPoll)Poll();
    }
    private void Poll(bool replay=false)
    {
        if(exiting||polling||pairing||acknowledging||!allowPoll||!Rules.ValidToken(state.token))return;
        polling=true;Busy(true);string token=state.token;
        var worker=new BackgroundWorker();worker.DoWork+=(s,e)=>{
            var result=new PollResult{Tasks=Api.Poll(token)};
            try{result.Communications=Api.PollCommunications(token);}
            catch(ApiFailure ex){result.CommunicationsStatus=ex.Status;}
            catch{result.CommunicationsStatus=0;}
            e.Result=result;
        };
        worker.RunWorkerCompleted+=(s,e)=>{
            polling=false;worker.Dispose();if(exiting)return;Busy(acknowledging);
            if(e.Error!=null){
                if(!acknowledging)CloseBanner();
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
                if(visibleNotice!=null&&!acknowledging&&(comm==null||!comm.ready||!comm.items.Exists(item=>item.Key==visibleNotice.Key)))CloseBanner();
                // Do not replace a currently visible banner or interrupt an acknowledgement.
                if(banner!=null||acknowledging)return;
                if(result.CommunicationsStatus==401){allowPoll=false;SetStatus("Dostęp wygasł. Sparuj ponownie.");return;}
                var pending=Rules.Pending(feed,state);
                // Required task reminders have priority over automatic communications.
                if(!replay&&pending.Count>0){
                    int total=0;foreach(var group in pending)total+=group.count;
                    string title=pending.Count==1?Rules.Labels[pending[0].category]:"Masz obowiązki do wykonania";
                    string detail=pending.Count==1?pending[0].time+" · Do wykonania: "+total:"Do wykonania: "+total+" · "+pending.Count+" grup(y)";
                    var marked=Rules.Mark(feed,state,pending);
                    store.Save(marked);
                    if(!ShowBanner(title,detail)){try{store.Save(state);}catch{allowPoll=false;}SetStatus("Nie można wyświetlić banera bez zmiany fokusu.");return;}
                    state=marked;SetStatus("Wyświetlono przypomnienie · "+DateTime.Now.ToString("HH:mm"));return;
                }
                if(comm!=null&&comm.ready){
                    var notices=Rules.PendingCommunications(comm,state,replay);
                    if(notices.Count>0){
                        var item=notices[0];var next=Rules.MarkCommunication(item,state);
                        store.Save(next);
                        if(!ShowCommunication(item,false)){try{store.Save(state);}catch{allowPoll=false;}SetStatus("Nie można pokazać komunikatu bez zmiany fokusu.");return;}
                        state=next;SetStatus("Komunikat POS · "+DateTime.Now.ToString("HH:mm"));return;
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
        if(polling||acknowledging||pairing||banner!=null)return;
        ShowCommunication(new Communication{title="Próba lokalna",message="Dotknij przycisku, aby sprawdzić, czy baner pozwala kliknąć bez przełączania okna SOGA. To nie jest rzeczywisty komunikat.",show_until="--:--"},true);
    }
    private bool ShowCommunication(Communication item,bool demo)
    {
        if(banner!=null)return false;
        IntPtr previous=GetForegroundWindow();
        try{
            var form=new CommunicationBanner(Screen.FromHandle(previous).WorkingArea,item,demo);
            banner=form;visibleNotice=demo?null:item;
            form.ConfirmClicked+=(s,e)=>{if(demo){form.Complete("Próba kliknięcia OK — bez zapisu.");hide.Stop();hide.Interval=2200;hide.Start();}else Acknowledge(item,form);};
            form.LaterClicked+=(s,e)=>{if(!acknowledging)CloseBanner();};
            form.Show();
            if(GetForegroundWindow()!=previous){CloseBanner();return false;}
            hide.Interval=45000;hide.Start();return true;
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
                form.Complete(result.alreadyAcknowledged?"Komunikat już potwierdzony.":"Potwierdzono — stanowisko POS.");
                SetStatus("Komunikat potwierdzony.");hide.Interval=2200;hide.Start();return;
            }
            var fail=e.Error as ApiFailure;
            if(fail!=null&&(fail.Status==401||fail.Status==403||fail.Status==409||fail.Status==404)){
                form.Complete("Komunikat już niedostępny lub brak dostępu.");hide.Interval=4500;hide.Start();
                if(fail.Status==401)allowPoll=false;
                SetStatus("Nie zapisano nowego potwierdzenia.");return;
            }
            form.Retry("Nie potwierdzono zapisu. Spróbuj ponownie.");hide.Interval=45000;hide.Start();
        };worker.RunWorkerAsync();
    }
    private bool ShowBanner(string title,string detail)
    {
        if(banner!=null)return false;IntPtr previous=GetForegroundWindow();
        try{
            banner=new Banner(Screen.FromHandle(previous).WorkingArea,title,detail);banner.Show();
            if(GetForegroundWindow()!=previous){CloseBanner();return false;}
            hide.Interval=15000;hide.Start();return true;
        }catch{CloseBanner();return false;}
    }
    private void CloseBanner(){hide.Stop();visibleNotice=null;if(banner!=null){banner.Close();banner.Dispose();banner=null;}}
    protected override void ExitThreadCore(){exiting=true;timer.Stop();CloseBanner();tray.Visible=false;base.ExitThreadCore();}
    protected override void Dispose(bool disposing){if(disposing){timer.Dispose();hide.Dispose();tray.ContextMenuStrip.Dispose();tray.Dispose();}base.Dispose(disposing);}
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
        int w=Math.Min(420,Math.Max(240,area.Width-24)),h=Math.Min(330,Math.Max(230,area.Height-24));
        ClientSize=new Size(w,h);Location=new Point(Math.Max(area.Left,area.Right-w-12),area.Top+12);
        var heading=new Label{Text=demo?"Café Flore · PRÓBA":"Café Flore · KOMUNIKAT TEST",Location=new Point(14,9),Size=new Size(w-28,22),ForeColor=Color.FromArgb(208,229,188),Font=new Font("Segoe UI",10,FontStyle.Bold)};
        var message=new TextBox{Text=item.title+"\r\n\r\n"+item.message,Location=new Point(14,35),Size=new Size(w-28,h-119),Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Vertical,TabStop=false,BorderStyle=BorderStyle.None,BackColor=BackColor,ForeColor=ForeColor,Font=new Font("Segoe UI",11)};
        info=new Label{Text=demo?"Próba bez zapisu":"Ważne do "+item.show_until+" · potwierdza stanowisko POS",Location=new Point(14,h-79),Size=new Size(w-28,32),ForeColor=Color.FromArgb(208,229,188),Font=new Font("Segoe UI",9)};
        confirm=new Button{Text="Przyjęłam do wiadomości",Location=new Point(14,h-43),Size=new Size(w-130,34),FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(208,229,188),ForeColor=Color.FromArgb(29,55,43),Font=new Font("Segoe UI",10,FontStyle.Bold),TabStop=false,Enabled=false};
        later=new Button{Text="Później",Location=new Point(w-108,h-43),Size=new Size(94,34),FlatStyle=FlatStyle.Flat,BackColor=BackColor,ForeColor=ForeColor,TabStop=false,Enabled=false};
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
            var store=new StateStore(Path.Combine(dir,"state.bin"));store.Save(state);Check(store.Load().token==token);store.Save(marked);Check(Rules.Pending(feed,store.Load()).Count==0);
            Check(!Encoding.UTF8.GetString(File.ReadAllBytes(Path.Combine(dir,"state.bin"))).Contains(token));
            var notice=new Communication{id="12345678-1234-1234-1234-123456789abc",title="Fixture",message="Synthetic instruction",occurrence_day=feed.day,revision=1,show_from="11:00",show_until="12:00"};
            var communications=new CommunicationsFeed{day=feed.day,version=1,ready=true,items=new List<Communication>{notice}};
            Check(Rules.PendingCommunications(communications,marked,false).Count==1);
            var withNotice=Rules.MarkCommunication(notice,marked);store.Save(withNotice);
            var restored=store.Load();
            Check(Rules.Pending(feed,restored).Count==0);
            Check(Rules.PendingCommunications(communications,restored,false).Count==0);
            Check(Rules.PendingCommunications(communications,restored,true).Count==1);
            notice.revision=2;Check(Rules.PendingCommunications(communications,restored,false).Count==1);
            notice.revision=1;Check(Rules.Pending(future,restored).Count==1);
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
