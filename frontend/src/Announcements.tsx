import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Bell, Check, Plus, RefreshCw } from "lucide-react";

type Notice = {
  id:string; title:string; message:string; weekdays:number; starts_on:string; ends_on:string|null;
  show_from:string; show_until:string; active:number; version:number; revision:number;
  pos_visible?:number; schedule_mode?:"fixed"|"sunset"; sunset_offset?:number|null; sunset_duration?:number|null;
  today_window?:{from:string;until:string}|null;
};
type CurrentNotice = Pick<Notice,"id"|"title"|"message"|"revision"|"show_until"> & { occurrence_day:string };
type Acknowledgement = {
  announcement_id:string; revision:number; occurrence_day:string; acknowledged_at:string;
  acknowledged_name:string|null; acknowledged_source?:"employee"|"pos"; title_snapshot:string; message_snapshot:string;
};
type Feed<T> = { ready:boolean; today:string; items:T[]; acks?:Acknowledgement[]; posReady?:boolean; sunsetReady?:boolean; sunsetToday?:string|null };
type Editor = Omit<Notice,"id"|"version"|"revision"|"active"|"schedule_mode"|"sunset_offset"|"sunset_duration"|"today_window"|"pos_visible"> & {
  pos_visible:boolean; active:boolean; id?:string; version?:number; once:boolean; schedule_mode:"fixed"|"sunset"; sunset_offset:number; sunset_duration:number;
};
const days = [{label:"Pon.",bit:2},{label:"Wt.",bit:4},{label:"Śr.",bit:8},{label:"Czw.",bit:16},{label:"Pt.",bit:32},{label:"Sob.",bit:64},{label:"Niedz.",bit:1}];
function labelDate(value:string){return new Date(value+"T12:00:00").toLocaleDateString("pl-PL",{day:"numeric",month:"short",year:"numeric"});}
function labelTime(value:string){return new Date(value).toLocaleString("pl-PL",{timeZone:"Europe/Warsaw",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});}

async function request<T>(path:string,method="GET",body?:unknown):Promise<T>{
  const r=await fetch(new URL("api/"+path,document.baseURI),{cache:"no-store",method,headers:body?{"Content-Type":"application/json"}:{},...(body?{body:JSON.stringify(body)}:{})});
  const result=await r.json().catch(()=>({error:"Nie udało się odczytać odpowiedzi serwera."}));
  if(!r.ok)throw new Error(result.error||"Nie udało się wykonać operacji.");
  return result as T;
}

function useAnnouncementFeed<T>(poll:boolean){
  const [data,setData]=useState<Feed<T>|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const seq=useRef(0);const mounted=useRef(false);
  const refresh=useCallback(async()=>{
    const key=++seq.current;
    try{const response=await request<Feed<T>>("announcements");if(mounted.current&&key===seq.current){setData(response);setError("");}}
    catch(e){if(mounted.current&&key===seq.current){setError((e as Error).message);}}
    finally{if(mounted.current&&key===seq.current)setLoading(false);}
  },[]);
  useEffect(()=>{
    mounted.current=true;refresh();
    if(!poll)return()=>{mounted.current=false;seq.current++;};
    const interval=window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return()=>{mounted.current=false;seq.current++;window.clearInterval(interval);window.removeEventListener("focus",refresh);};
  },[poll,refresh]);
  return {data,error,loading,refresh};
}

export function EmployeeAnnouncements(){
  const {data,error,refresh}=useAnnouncementFeed<CurrentNotice>(true);
  const [busy,setBusy]=useState(false);
  const [actionError,setActionError]=useState("");
  const locked=useRef(false);
  async function acknowledge(item:CurrentNotice){
    if(locked.current||error)return;
    locked.current=true;setBusy(true);setActionError("");
    try{await request("announcement-ack","POST",{id:item.id,revision:item.revision,occurrence_day:item.occurrence_day});}
    catch(e){setActionError((e as Error).message);}
    finally{await refresh();locked.current=false;setBusy(false);}
  }
  if(!data?.ready&&!error)return null;
  if(!data?.items.length&&!error&&!actionError)return null;
  return <section className="employee-announcements" aria-label="Komunikaty na teraz">
    <h2><Bell size={20}/> Komunikaty na teraz</h2>
    {(error||actionError)&&<div className="announcement-error" role="alert"><AlertTriangle size={18}/><span>{actionError||"Komunikaty: "+error}</span><button className="employee-filter" onClick={()=>{setActionError("");refresh();}}>Odśwież</button></div>}
    {(data?.items??[]).map(item=><article className="employee-announcement" key={item.id+":"+item.revision+":"+item.occurrence_day}>
      <div><h3>{item.title}</h3><p>{item.message}</p><small>Ważne do {item.show_until} · nie jest to zadanie</small></div>
      <button className="button primary" disabled={busy||!!error} onClick={()=>acknowledge(item)}><Check size={18}/> Przyjęłam do wiadomości</button>
    </article>)}
  </section>;
}

function emptyEditor(today:string):Editor{return {title:"",message:"",weekdays:127,starts_on:today,ends_on:null,show_from:"11:00",show_until:"12:00",active:false,pos_visible:false,once:false,schedule_mode:"fixed",sunset_offset:-30,sunset_duration:30};}
function sunsetPreset(editor:Editor,after:boolean):Editor{
  return {...editor,schedule_mode:"sunset",sunset_offset:after?30:-30,sunset_duration:30,show_from:"09:00",show_until:"20:00",
    title:after?"Atmosfera na sali":"Świeczki i oświetlenie",
    message:after?"Zerknij na stoliki i sprawdź, czy w sali jest przyjemne oświetlenie.":"Zbliża się zachód słońca. Przygotuj oświetlenie sali i zapal świeczki tam, gdzie jest to bezpieczne.",
    active:false};
}
function offsetLabel(offset:number){return offset===0?"O zachodzie słońca":Math.abs(offset)+" min "+(offset<0?"przed":"po")+" zachodzie";}
function scheduleLabel(item:Notice){
  return item.schedule_mode==="sunset"?offsetLabel(Number(item.sunset_offset))+" · ważność "+item.sunset_duration+" min · tylko "+item.show_from+"–"+item.show_until:item.show_from+"–"+item.show_until;
}
function editNotice(item:Notice):Editor{return {id:item.id,version:Number(item.version),title:item.title,message:item.message,weekdays:Number(item.weekdays),starts_on:item.starts_on,ends_on:item.ends_on,show_from:item.show_from,show_until:item.show_until,active:Number(item.active)===1,pos_visible:Number(item.pos_visible??0)===1,once:item.starts_on===item.ends_on,schedule_mode:item.schedule_mode??"fixed",sunset_offset:Number(item.sunset_offset??-30),sunset_duration:Number(item.sunset_duration??30)};}

export function OwnerAnnouncements(){
  const {data,error,loading,refresh}=useAnnouncementFeed<Notice>(true);
  const [editor,setEditor]=useState<Editor|null>(null);
  const [busy,setBusy]=useState(false);
  const locked=useRef(false);
  const [actionError,setActionError]=useState("");
  const [success,setSuccess]=useState("");
  function patch<K extends keyof Editor>(key:K,value:Editor[K]){setEditor(old=>old?{...old,[key]:value}:old);}
  async function save(e:FormEvent){
    e.preventDefault();if(!editor||locked.current)return;locked.current=true;setBusy(true);setActionError("");setSuccess("");
    try{
      const payload={id:editor.id,version:editor.version,title:editor.title,message:editor.message,weekdays:editor.once?127:editor.weekdays,starts_on:editor.starts_on,ends_on:editor.once?editor.starts_on:editor.ends_on||null,show_from:editor.show_from,show_until:editor.show_until,active:editor.active,pos_visible:editor.pos_visible,schedule_mode:editor.schedule_mode,sunset_offset:editor.sunset_offset,sunset_duration:editor.sunset_duration};
      await request("announcements",editor.id?"PATCH":"POST",payload);
      setEditor(null);setSuccess("Zapisano komunikat.");await refresh();
    }catch(e){setActionError((e as Error).message);}finally{locked.current=false;setBusy(false);}
  }
  async function toggle(item:Notice){
    if(locked.current)return;locked.current=true;setBusy(true);setActionError("");setSuccess("");
    try{await request("announcements","PATCH",{id:item.id,version:Number(item.version),action:"toggle",active:Number(item.active)!==1});setSuccess(Number(item.active)===1?"Wstrzymano publikację.":"Włączono publikację.");await refresh();}
    catch(e){setActionError((e as Error).message);}finally{locked.current=false;setBusy(false);}
  }
  return <div className="owner-announcements">
    <div className="announcement-toolbar">
      <p>Przypomnienia i standardy pracy. Potwierdzenie nie oznacza wykonania obowiązku i nie wpływa na postęp dnia.</p>
      <div><button className="button secondary" onClick={refresh} disabled={busy}><RefreshCw size={17}/> Odśwież</button>{data?.ready&&<button className="button primary" disabled={busy} onClick={()=>{setEditor(emptyEditor(data.today));setActionError("");setSuccess("");}}><Plus size={18}/> Nowy komunikat</button>}</div>
    </div>
    {(error||actionError)&&<div className="announcement-error" role="alert"><AlertTriangle size={18}/> {actionError||error}</div>}
    {success&&<p className="announcement-success" role="status"><Check size={18}/> {success}</p>}
    {loading?<p>Ładujemy komunikaty…</p>:!data?.ready?<div className="announcement-empty"><Bell size={24}/>{error||!data?<><strong>Nie udało się sprawdzić stanu modułu</strong><p>Odśwież lub zgłoś problem z połączeniem.</p></>:<><strong>Moduł nie jest jeszcze uruchomiony</strong><p>Przed publikacją potrzebna jest zatwierdzona aktualizacja bazy danych.</p></>}</div>:<>
      {editor&&<form className="announcement-editor" onSubmit={save}>
        <h2>{editor.id?"Edytuj komunikat":"Nowy komunikat"}</h2>
        {!editor.id&&data.sunsetReady&&!editor.title&&!editor.message&&<div className="announcement-form-actions"><button type="button" className="button secondary" onClick={()=>setEditor(sunsetPreset(editor,false))}>Szablon: świeczki przed zachodem</button><button type="button" className="button secondary" onClick={()=>setEditor(sunsetPreset(editor,true))}>Szablon: atmosfera po zachodzie</button></div>}
        <label>Tytuł<input required maxLength={120} value={editor.title} onChange={e=>patch("title",e.target.value)} placeholder="np. Atmosfera sali"/></label>
        <label>Treść<textarea required maxLength={1000} rows={3} value={editor.message} onChange={e=>patch("message",e.target.value)} placeholder="Krótka wskazówka dla zespołu"/></label>
        <label>Powtarzanie<select value={editor.once?"once":"repeat"} onChange={e=>patch("once",e.target.value==="once")}><option value="repeat">Cyklicznie w wybrane dni</option><option value="once">Jednorazowo</option></select></label>
        {!editor.once&&<fieldset><legend>Dni tygodnia</legend><div className="announcement-weekdays">{days.map(day=><label key={day.bit}><input type="checkbox" checked={!!(editor.weekdays&day.bit)} onChange={e=>patch("weekdays",e.target.checked?editor.weekdays|day.bit:editor.weekdays&~day.bit)}/>{day.label}</label>)}</div></fieldset>}
        {data.sunsetReady&&<label>Harmonogram<select value={editor.schedule_mode} onChange={e=>setEditor(old=>old?{...old,schedule_mode:e.target.value==="sunset"?"sunset":"fixed",show_from:e.target.value==="sunset"?"09:00":"11:00",show_until:e.target.value==="sunset"?"20:00":"12:00"}:old)}><option value="fixed">Stała godzina</option><option value="sunset">Względem zachodu słońca</option></select></label>}
        {editor.schedule_mode==="sunset"&&<>
          <p className="announcement-help">Zachód w Bydgoszczy{data.sunsetToday?" dzisiaj: "+data.sunsetToday:" — godzina obliczana przez serwer"}. Komunikat pojawi się tylko w wybranych godzinach pracy i wygaśnie najpóźniej o ich końcu.</p>
          <div className="announcement-fields"><label>Minuty względem zachodu (minus = przed)<input type="number" min={-180} max={180} step={1} required value={Number.isFinite(editor.sunset_offset)?editor.sunset_offset:""} onChange={e=>patch("sunset_offset",e.target.valueAsNumber)}/></label><label>Ważność (min)<input type="number" min={5} max={120} step={1} required value={Number.isFinite(editor.sunset_duration)?editor.sunset_duration:""} onChange={e=>patch("sunset_duration",e.target.valueAsNumber)}/></label></div>
        </>}
        <div className="announcement-fields"><label>{editor.once?"Data":"Od dnia"}<input type="date" required value={editor.starts_on} onChange={e=>patch("starts_on",e.target.value)}/></label>{!editor.once&&<label>Do dnia (opcjonalnie)<input type="date" min={editor.starts_on} value={editor.ends_on||""} onChange={e=>patch("ends_on",e.target.value||null)}/></label>}<label>{editor.schedule_mode==="sunset"?"Godziny pracy od":"Pokaż o"}<input type="time" required value={editor.show_from} onChange={e=>patch("show_from",e.target.value)}/></label><label>{editor.schedule_mode==="sunset"?"Godziny pracy do":"Wygaś o"}<input type="time" required value={editor.show_until} onChange={e=>patch("show_until",e.target.value)}/></label></div>
        <label className="announcement-active"><input type="checkbox" checked={editor.active} onChange={e=>patch("active",e.target.checked)}/> Opublikuj według harmonogramu</label>
        {data.posReady&&<><label className="announcement-active"><input type="checkbox" checked={editor.pos_visible} onChange={e=>patch("pos_visible",e.target.checked)}/> Pokaż i pozwól potwierdzić na POS</label><p className="announcement-help">Treść będzie widoczna nad SOGA, także dla osób stojących przy kasie. Nie umieszczaj tutaj danych prywatnych. Kliknięcie zapisuje stanowisko POS, bez nazwiska.</p></>}
        {editor.id&&<p className="announcement-help">Zmiana treści lub harmonogramu tworzy nową wersję. Wcześniejsze potwierdzenia pozostają w historii.</p>}
        <div className="announcement-form-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>{setEditor(null);setActionError("");}}>Anuluj</button><button className="button primary" disabled={busy||(!editor.once&&!editor.weekdays)||editor.show_until<=editor.show_from}>Zapisz komunikat</button></div>
      </form>}
      <section className="announcement-list" aria-label="Harmonogram komunikatów">
        <h2>Komunikaty</h2>
        {!data.posReady&&<p className="announcement-help">Opcja komunikatów na POS wymaga aktualizacji bazy.</p>}
        {!data.sunsetReady&&<p className="announcement-help">Harmonogram zachodu słońca będzie dostępny po aktualizacji bazy. Komunikaty o stałych godzinach działają bez zmian.</p>}
        {!data.items.length?<div className="announcement-empty"><strong>Nie ma jeszcze komunikatów</strong><p>Dodaj pierwszy komunikat, a potem wybierz godzinę i dni.</p></div>:data.items.map(item=><article key={item.id} className="announcement-row">
          <div className="announcement-row-copy"><div><strong>{item.title}</strong><span className={"announcement-status "+(Number(item.active)===1?"active":"")}>{Number(item.active)===1?"Włączony":"Wstrzymany"}</span>{Number(item.pos_visible)===1&&<span className="announcement-status">POS</span>}</div><p>{item.message}</p><small>{item.starts_on===item.ends_on?labelDate(item.starts_on):days.filter(day=>item.weekdays&day.bit).map(day=>day.label).join(" ")} · {scheduleLabel(item)}{item.starts_on!==item.ends_on?" · od "+labelDate(item.starts_on)+(item.ends_on?" do "+labelDate(item.ends_on):""):""}</small>{item.schedule_mode==="sunset"&&<small>Dzisiejsze okno: {item.today_window?item.today_window.from+"–"+item.today_window.until:"poza harmonogramem"}{Number(item.active)!==1?" (wstrzymany)":""}</small>}</div>
          <div className="announcement-row-actions"><button className="button secondary" disabled={busy} onClick={()=>{setEditor(editNotice(item));setActionError("");setSuccess("");window.scrollTo({top:0,behavior:"instant"});}}>Edytuj</button><button className="button secondary" disabled={busy} onClick={()=>toggle(item)}>{Number(item.active)===1?"Wstrzymaj":"Włącz"}</button></div>
        </article>)}
      </section>
      <section className="announcement-list" aria-label="Historia potwierdzeń">
        <h2>Potwierdzenia <small>ostatnie 100 wpisów</small></h2>
        {!data.acks?.length?<div className="announcement-empty">Brak potwierdzeń.</div>:data.acks.map(a=><article className="announcement-row" key={a.announcement_id+":"+a.revision+":"+a.occurrence_day}><div className="announcement-row-copy"><strong>{a.title_snapshot}</strong><p>{a.message_snapshot}</p><small>{a.acknowledged_source==="pos"?"Stanowisko POS (bez nazwiska)":a.acknowledged_name||"Konto niedostępne"} · {labelTime(a.acknowledged_at)} · wystąpienie {labelDate(a.occurrence_day)}</small></div><span className="announcement-status active"><Check size={15}/> Przyjęto</span></article>)}
      </section>
    </>}
  </div>;
}
