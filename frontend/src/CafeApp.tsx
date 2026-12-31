
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, ArrowRightLeft, Bell, Brush, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, Circle, CircleCheck, Clock3, Coffee, Flower2, History, LayoutDashboard, Leaf, ListTodo, LoaderCircle, LogOut, Moon, MoreHorizontal, Plus, Repeat2, Search, Settings2, ShieldCheck, Sparkles, Sprout, Sun, Trash2, Users, X } from "lucide-react";

import { readChecklist, temperatureLabels, type ChecklistMeta } from "@/lib/checklist-types";
import OwnerOverview from "./OwnerOverview";
import { EmployeeAnnouncements, OwnerAnnouncements } from "./Announcements";
import { loginRedirect } from "@/lib/login-url";
import { stagePlan, progressOf, sectionPlan, sectionOverview, employeePreview } from "@/lib/employee-plan";
import { reminderPlan, readyReminders, unsentReminders, changeReminderState, parseReminderState, tidyTimes, tidyPreset, tidyWindowOpen, type Reminder, type ReminderState } from "@/lib/employee-reminders";

type User = { id:string; name:string; role:"admin"|"employee"; active:number };
type Task = {id:string;title:string;description:string;day:string;time:string;category:string;priority:string;assignee_id:string|null;assignee_name:string|null;status:string;completed_name:string|null;completed_at:string|null;completed_by:string|null;note:string;version:number;recurrence_id:string|null;checklist_meta:string|null;values_json:string|null};
type Routine = {id:string;title:string;description:string;time:string;category:string;priority:string;assignee_id:string|null;assignee_name:string|null;weekdays:number;starts_on:string;ends_on:string|null;active:number;version:number;checklist_meta:string|null};
type Event = {id:string;task_id:string|null;actor_id:string;actor_name:string;action:string;title:string;note:string;created_at:string};
type Data = {user:User;tasks:Task[];members:User[];events:Event[];routines:Routine[];cafeName:string;publicUrl?:string;serverNow?:string};
type Page = "today"|"tasks"|"team"|"history"|"settings"|"routines"|"announcements";
const categories = [{id:"opening",name:"Otwarcie kawiarni",small:"Otwarcie",icon:Sun,color:"peach"},{id:"production",name:"Produkcja i zapasy",small:"Produkcja",icon:Coffee,color:"sage"},{id:"day",name:"W trakcie dnia",small:"W ciągu dnia",icon:Coffee,color:"sage"},{id:"tidy",name:"Kontrola porządku",small:"Porządek",icon:Sparkles,color:"sage"},{id:"handover",name:"Przekazanie zmiany",small:"Przekazanie",icon:ArrowRightLeft,color:"sage"},{id:"closing",name:"Zamknięcie kawiarni",small:"Zamknięcie",icon:Moon,color:"lavender"},{id:"weekly_cleaning",name:"Porządki tygodniowe",small:"Tygodniowe",icon:Brush,color:"peach"}];
const weekdaysList=[{label:"Pon",bit:2},{label:"Wt",bit:4},{label:"Śr",bit:8},{label:"Czw",bit:16},{label:"Pt",bit:32},{label:"Sob",bit:64},{label:"Nd",bit:1}];
function scheduleLabel(mask:number){if(mask===127)return "Codziennie";if(mask===62)return "Pon.–pt.";if(mask===65)return "Sob.–nd.";return weekdaysList.filter(d=>mask&d.bit).map(d=>d.label).join(", ");}
const actionLabels:Record<string,string>={problem_reported:"Zgłoszono problem",created:"Dodano zadanie",completed:"Wykonano zadanie",started:"Rozpoczęto zadanie",reopened:"Cofnięto wykonanie",updated:"Zmieniono zadanie",deleted:"Usunięto zadanie",member_added:"Dodano pracownika",member_updated:"Zmieniono konto",member_disabled:"Dezaktywowano konto",member_enabled:"Aktywowano konto",settings_updated:"Zmieniono ustawienia",routine_created:"Dodano cykl",routine_updated:"Zmieniono cykl",routine_paused:"Wstrzymano cykl",routine_resumed:"Wznowiono cykl"};
function today() { return new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Warsaw",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()); }
function dateLabel(day:string,options:Intl.DateTimeFormatOptions={day:"numeric",month:"long"}) { return new Date(day+"T12:00:00").toLocaleDateString("pl-PL",options); }
function dateTime(date:string) { return new Date(date).toLocaleString("pl-PL",{timeZone:"Europe/Warsaw",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}); }
function shortTime(date:string) { return new Date(date).toLocaleTimeString("pl-PL",{timeZone:"Europe/Warsaw",hour:"2-digit",minute:"2-digit"}); }
function initials(name:string) { return name.trim().split(/\s+/).map(s=>s[0]).slice(0,2).join("").toUpperCase(); }
async function api(path:string,method="GET",data?:unknown) {
  const res=await fetch(new URL("api/"+path,document.baseURI),{method,cache:"no-store",headers:method!=="GET"?{"Content-Type":"application/json"}:{},...(data?{body:JSON.stringify(data)}:{})});
  const result=await res.json().catch(()=>({error:"Brak połączenia z serwerem."})) as Data & {error?:string;relogin?:boolean};
  if(!res.ok) throw Object.assign(new Error(result.error||"Nie udało się wykonać operacji."),{status:res.status}); return result;
}
function Brand({small=false}:{small?:boolean}) { return <div className={"brand "+(small?"brand-small":"")}><span className="brand-mark"><Sprout size={small?22:28} strokeWidth={1.5}/></span><div><span className="brand-name">cafe flore<span className="brand-dot">.</span></span></div></div>; }
function Avatar({name,large=false}:{name:string;large?:boolean}) { return <span className={"avatar "+(large?"avatar-lg":"")} style={{"--avatar-color":["#e8eddf","#f2e4d7","#e7e5ef","#dce8e5"][name.charCodeAt(0)%4]} as React.CSSProperties}>{initials(name)}</span>; }
function Empty({icon:Icon=ListTodo,title,children}:{icon?:typeof ListTodo;title:string;children:ReactNode}) { return <div className="empty"><span className="empty-icon"><Icon size={27} strokeWidth={1.4}/></span><h3>{title}</h3><p>{children}</p></div>; }
function Modal({title,subtitle,children,onClose}:{title:string;subtitle?:string;children:ReactNode;onClose:()=>void}) {
  const ref=useRef<HTMLDivElement>(null); const closeRef=useRef(onClose);closeRef.current=onClose;
  useEffect(()=>{const before=document.activeElement as HTMLElement; const old=document.body.style.overflow; document.body.style.overflow="hidden"; const el=ref.current;const firstFocus=el?.querySelector<HTMLElement>("[data-autofocus]")||el?.querySelector<HTMLElement>("input,button,select,textarea");firstFocus?.focus(); const key=(e:KeyboardEvent)=>{if(e.key==="Escape")closeRef.current();if(e.key==="Tab"&&el){const items=Array.from(el.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]'));const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}};document.addEventListener("keydown",key);return()=>{document.body.style.overflow=old;document.removeEventListener("keydown",key);before?.focus();};},[]);
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={ref}><header><div><h2 id="modal-title">{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><button className="icon-button" aria-label="Zamknij okno" onClick={onClose}><X size={20}/></button></header>{children}</div></div>;
}

export default function CafeApp() {
  const [user,setUser]=useState<User|null>(null); const [initial,setInitial]=useState(true); const [cafeName,setCafeName]=useState("Cafe Flore");
  const [pin,setPin]=useState(""); const [loginError,setLoginError]=useState(""); const [busy,setBusy]=useState(false); const [loading,setLoading]=useState(false);
  const [loadedDay,setLoadedDay]=useState("");
  const [freshAt,setFreshAt]=useState(0);
  const [dataFault,setDataFault]=useState(false);
  const [data,setData]=useState<Data|null>(null); const [page,setPage]=useState<Page>("today"); const [selectedDay,setSelectedDay]=useState(today); const [status,setStatus]=useState("all"); const [category,setCategory]=useState("all"); const [person,setPerson]=useState("all"); const [query,setQuery]=useState("");
  const [toast,setToast]=useState(""); const [error,setError]=useState(""); const [taskModal,setTaskModal]=useState<Task|"new"|null>(null); const [memberModal,setMemberModal]=useState<User|"new"|null>(null); const [temperatureTask,setTemperatureTask]=useState<Task|null>(null); const [deleteTask,setDeleteTask]=useState<Task|null>(null); const [historyFilter,setHistoryFilter]=useState("all"); const requestId=useRef(0);
  const [routineModal,setRoutineModal]=useState<Routine|"new"|null>(null);
  const [problemTask,setProblemTask]=useState<Task|null>(null);
  const [productionTask,setProductionTask]=useState<Task|null>(null);
  const [tidySetup,setTidySetup]=useState(false);
  const [routinePlanOpen,setRoutinePlanOpen]=useState(false);
  const [previewOpen,setPreviewOpen]=useState(false);
  const [previewSelection,setPreviewSelection]=useState("");
  const admin=user?.role==="admin";
  useEffect(()=>{setPreviewOpen(false);setPreviewSelection("");},[user?.id,user?.role]);
  useEffect(()=>{
    let redirecting=false;
    api("auth").then(r=>{
      const target=loginRedirect(r.publicUrl,window.location.href);
      if(target){window.location.replace(target);redirecting=true;return;}
      setUser(r.user);setCafeName(r.cafeName);
    }).catch(e=>setLoginError(e.message)).finally(()=>{if(!redirecting)setInitial(false);});
  },[]);
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(""),4000);return()=>clearTimeout(timer);},[toast]);
  const load=useCallback(async(quiet=false)=>{
    const id=++requestId.current;if(!quiet)setLoading(true);
    try {const r=await api("data?day="+selectedDay);if(id!==requestId.current)return;setData(r);setLoadedDay(selectedDay);setFreshAt(Date.now());setDataFault(false);setUser(r.user);setCafeName(r.cafeName);setError("");}
    catch(e){if(id!==requestId.current)return;const err=e as Error&{status?:number};if(err.status===401){setUser(null);setData(null);setLoadedDay("");setFreshAt(0);setTaskModal(null);setRoutineModal(null);setMemberModal(null);setTemperatureTask(null);setProblemTask(null);setProductionTask(null);setTidySetup(false);setRoutinePlanOpen(false);setDeleteTask(null);}else{setDataFault(true);setError(err.message);}}
    finally{if(id===requestId.current)setLoading(false);}
  },[selectedDay]);
  useEffect(()=>{if(!user?.id)return;load();const interval=setInterval(()=>{if(!document.hidden||user.role==="employee")load(true);},30000);const focus=()=>load(true);window.addEventListener("focus",focus);return()=>{requestId.current++;clearInterval(interval);window.removeEventListener("focus",focus);};},[user?.id,user?.role,load]);
  async function login(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setLoginError("");try{const r=await api("auth","POST",{pin});setData(null);setLoadedDay("");setFreshAt(0);setDataFault(false);setError("");setUser(r.user);setPin("");setSelectedDay(today());setPage("today");setToast("Zalogowano.");}catch(e){setLoginError((e as Error).message);}finally{setBusy(false);}}
  async function logout(){try{await api("auth","DELETE",{});requestId.current++;setUser(null);setData(null);setLoadedDay("");setFreshAt(0);setTaskModal(null);setRoutineModal(null);setMemberModal(null);setTemperatureTask(null);setProblemTask(null);setProductionTask(null);setTidySetup(false);setRoutinePlanOpen(false);setDeleteTask(null);setError("");setPin("");setPage("today");setStatus("all");setCategory("all");setPerson("all");setQuery("");}catch(e){setError((e as Error).message);}}
  async function mutate(path:string,method:string,body:unknown,message:string){if(busy)return false;setBusy(true);try{const r=await api(path,method,body);if(r.relogin){setUser(null);setData(null);setToast("Kod zmieniony. Zaloguj się nowym kodem.");}else{await load(true);setToast(message);}return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy(false);}}
  async function setTaskStatus(task:Task,next:string,note="",values?:number[]){const ok=await mutate("tasks","PATCH",{id:task.id,version:task.version,action:"status",status:next,note,values},next==="done"?"Zadanie wykonane.":next==="issue"?"Problem zgłoszony.":next==="doing"?"Zadanie rozpoczęte.":"Zadanie wróciło na listę.");if(ok){setTemperatureTask(null);setProblemTask(null);setProductionTask(null);setTaskModal(null);}return ok;}
  async function completeTask(task:Task){
    if(busy)return;
    if(!tidyWindowOpen(task,new Date())){setError("Ten obchód można potwierdzić najwcześniej 10 minut przed terminem.");return;}
    if(task.category==="production"){setTaskModal(null);setProductionTask(task);return;}
    if(readChecklist(task.checklist_meta)?.requiresValue){setTaskModal(null);setTemperatureTask(task);return;}
    await setTaskStatus(task,"done");
  }
  function reportProblem(task:Task){
    if(busy)return;
    if(task.status==="issue"){setTaskModal(task);return;}
    setTaskModal(null);setProblemTask(task);
  }
  function changeDay(delta:number){const d=new Date(selectedDay+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+delta);setSelectedDay(d.toISOString().slice(0,10));}
  const tasks=loadedDay===selectedDay?data?.tasks||[]:[],members=data?.members||[],events=data?.events||[],routines=data?.routines||[];
  async function createTidy(startsOn:string){
    if(!admin||busy)return false;
    setBusy(true);setError("");
    try{
      const latest=await api("data?day="+today());
      for(const entry of tidyPreset(startsOn)){
        const exists=latest.routines.some(r=>r.category==="tidy"&&r.time===entry.time);
        if(!exists)await api("routines","POST",entry);
      }
      await load(true);setToast("Sprawdzono harmonogram kontroli porządku. Brakujące cykle dodano.");setTidySetup(false);return true;
    }catch(e){setError((e as Error).message);await load(true);return false;}finally{setBusy(false);}
  }
  const remaining=tasks.filter(t=>t.status!=="done").length;
  function showTasks(group="all"){setCategory(group);setStatus("all");setPerson("all");setQuery("");setPage("tasks");}
  const searchedTasks=tasks.filter(t=>(person==="all"||t.assignee_id===person||(person==="shared"&&!t.assignee_id))&&(!query||[t.title,t.description,readChecklist(t.checklist_meta)?.section||"",t.assignee_name||""].join(" ").toLocaleLowerCase("pl").includes(query.toLocaleLowerCase("pl"))));
  const tasksInCategory=searchedTasks.filter(t=>category==="all"||t.category===category);
  const tasksInStatus=searchedTasks.filter(t=>status==="all"||t.status===status);
  const visibleTasks=tasksInCategory.filter(t=>status==="all"||t.status===status);
  const categoryFilters=[{id:"all",label:"Wszystkie",count:tasksInStatus.length},...categories.filter(c=>["opening","closing","weekly_cleaning"].includes(c.id)||c.id===category||tasks.some(t=>t.category===c.id)).map(c=>({id:c.id,label:c.name,count:tasksInStatus.filter(t=>t.category===c.id).length}))];
  const statusFilters=[{id:"all",label:"Wszystkie statusy"},{id:"todo",label:"Do zrobienia"},{id:"doing",label:"W trakcie"},{id:"done",label:"Wykonane"},{id:"issue",label:"Problemy"}].map(s=>({...s,count:tasksInCategory.filter(t=>s.id==="all"||t.status===s.id).length}));
  const nav=[{id:"today" as Page,label:"Przegląd dnia",icon:LayoutDashboard},{id:"tasks" as Page,label:admin?"Wszystkie zadania":"Moje zadania",icon:ListTodo},...(admin?[{id:"routines" as Page,label:"Cykliczne",icon:Repeat2},{id:"announcements" as Page,label:"Komunikaty",icon:Bell},{id:"team" as Page,label:"Zespół",icon:Users}]:[]),{id:"history" as Page,label:"Historia aktywności",icon:History}];
  const filteredEvents=events.filter(e=>(historyFilter==="all"||e.action===historyFilter)&&(person==="all"||e.actor_id===person)&&(!query||[e.title,e.actor_name,e.note].join(" ").toLowerCase().includes(query.toLowerCase())));
  function exportRoutineAudit(){
    if(!admin||!data)return;
    const records=routines.map(({id,title,description,time,category,priority,assignee_id,weekdays,starts_on,ends_on,active,version,checklist_meta})=>({id,title,description,time,category,priority,assignee_id,weekdays,starts_on,ends_on,active,version,checklist_meta}));
    const payload={format:"flore-routines-audit-v1",host:window.location.hostname,exportedAt:new Date().toISOString(),routines:records};
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json;charset=utf-8"}));
    a.download="cafe-flore-cykle-"+today()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);setToast("Eksport cykli gotowy.");
  }
  function exportHistory(){const rows=[["Data (Warszawa)","Pracownik","Czynność","Zadanie / konto","Notatka"],...filteredEvents.map(e=>[new Date(e.created_at).toLocaleString("pl-PL",{timeZone:"Europe/Warsaw"}),e.actor_name,actionLabels[e.action]||e.action,e.title,e.note])];const csv="\uFEFF"+rows.map(r=>r.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(";")).join("\r\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.download="cafe-flore-historia-"+today()+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);setToast("Historia została wyeksportowana.");}

  if(initial)return <main className="initial-loading"><Brand/><LoaderCircle className="spin" size={22}/></main>;
  if(!user)return <main className="login-layout login-simple"><section className="login-panel"><div className="login-card"><Brand/><h1>Logowanie</h1><form onSubmit={login}><label htmlFor="pin">Kod PIN</label><div className="pin-input-wrap"><input id="pin" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{3,8}" minLength={3} maxLength={8} required value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,""))} placeholder="· · ·" autoFocus aria-describedby={loginError?"login-error":undefined}/><ShieldCheck size={20}/></div>{loginError&&<div className="form-error" id="login-error" role="alert">{loginError}</div>}<button className="button primary login-submit" disabled={busy||pin.length<3}>{busy?<LoaderCircle className="spin" size={18}/>:<>Zaloguj się <ArrowRight size={18}/></>}</button></form><p className="login-help">Kod otrzymasz od właściciela kawiarni.</p></div></section>{toast&&<div className="toast" role="status"><Check size={17}/>{toast}</div>}</main>;

  const overlays=<>
    {toast&&<div className="toast" role="status"><Check size={17}/>{toast}</div>}
    {taskModal&&<TaskModal task={taskModal} selectedDay={selectedDay} members={members} admin={Boolean(admin)} busy={busy} user={user} events={events} onClose={()=>setTaskModal(null)} onSave={async payload=>{const existing=taskModal!=="new"&&taskModal.id;const fields=payload as Record<string,unknown>;const recurring=!existing&&fields.recurring;const ok=await mutate(recurring?"routines":"tasks",existing?"PATCH":"POST",recurring?{...fields,startsOn:fields.day}:fields,recurring?"Dodano zadanie cykliczne.":existing?"Zadanie zapisane.":"Zadanie dodane.");if(ok)setTaskModal(null);return ok;}} onStatus={setTaskStatus} onComplete={completeTask} onProblem={reportProblem} onDelete={t=>{setTaskModal(null);setDeleteTask(t);}}/>}
    {routinePlanOpen&&admin&&window.location.hostname==="test.flore.brdabikes.pl"&&<RoutinePlanModal onClose={()=>setRoutinePlanOpen(false)} onDone={async effective=>{await load(true);setToast("Plan zapisany. Obowiązuje od "+effective+".");setRoutinePlanOpen(false);}}/>}
    {tidySetup&&admin&&<TidySetupModal busy={busy} onClose={()=>setTidySetup(false)} onSave={createTidy}/>}
    {routineModal&&<RoutineModal routine={routineModal} members={members} busy={busy} onClose={()=>setRoutineModal(null)} onSave={async payload=>{const ok=await mutate("routines",routineModal==="new"?"POST":"PATCH",payload,routineModal==="new"?"Dodano cykl.":"Zapisano cykl. Zmiany obowiązują od jutra.");if(ok)setRoutineModal(null);return ok;}}/>}
    {memberModal&&<MemberModal member={memberModal} busy={busy} onClose={()=>setMemberModal(null)} onSave={async payload=>{const ok=await mutate("members",memberModal==="new"?"POST":"PATCH",payload,"Konto pracownika zapisane.");if(ok)setMemberModal(null);return ok;}}/>}
    {temperatureTask&&<TemperatureModal task={temperatureTask} busy={busy} onClose={()=>setTemperatureTask(null)} onSave={values=>setTaskStatus(temperatureTask,"done","",values)}/>}
    {productionTask&&<Modal title="Wynik kontroli zapasu" onClose={()=>setProductionTask(null)}><div className="completion-task-name">{productionTask.title}</div><p>{productionTask.description||"Potwierdź rzeczywisty wynik kontroli."}</p><div className="production-outcomes"><button className="button secondary" disabled={busy} onClick={()=>setTaskStatus(productionTask,"done","Sprawdzono — zapas wystarcza")}><CircleCheck size={19}/> Sprawdzono — zapas wystarcza</button><button className="button primary" disabled={busy} onClick={()=>setTaskStatus(productionTask,"done","Przygotowano / uzupełniono")}><Check size={19}/> Przygotowano / uzupełniono</button><button className="button secondary" disabled={busy} onClick={()=>{setProductionTask(null);reportProblem(productionTask);}}><AlertTriangle size={18}/> Nie można uzupełnić — zgłoś problem</button></div></Modal>}
    {problemTask&&<ProblemModal task={problemTask} busy={busy} onClose={()=>setProblemTask(null)} onSave={note=>setTaskStatus(problemTask,"issue",note)}/>}
    {deleteTask&&<Modal title="Usunąć to zadanie?" subtitle={deleteTask.recurrence_id?"Usuwasz tylko zadanie z tego dnia. Cykl i historia pozostaną zapisane.":"Historia wykonania i aktywności pozostanie dostępna."} onClose={()=>setDeleteTask(null)}><p className="delete-title">{deleteTask.title}</p><div className="modal-actions"><button className="button secondary" onClick={()=>setDeleteTask(null)}>Zostaw zadanie</button><button className="button danger" disabled={busy} onClick={async()=>{if(await mutate("tasks","DELETE",{id:deleteTask.id,version:deleteTask.version},"Zadanie usunięte."))setDeleteTask(null);}}><Trash2 size={16}/> Usuń zadanie</button></div></Modal>}
  </>;
  if(admin&&previewOpen){
    const preview=employeePreview(tasks,members,previewSelection);
    return <EmployeeWorkspace key={"preview:"+selectedDay} user={user} cafeName={cafeName} selectedDay={selectedDay} tasks={preview.tasks} loading={loadedDay!==selectedDay} freshAt={freshAt} busy={busy} error={error} onRetry={()=>load()} onLogout={()=>{setPreviewOpen(false);}} onDayChange={day=>{setError("");setSelectedDay(day);}} onShiftDay={delta=>{setError("");changeDay(delta);}} onOpenTask={()=>{}} onComplete={()=>{}} onReopen={()=>{}} onProblem={()=>{}} preview={{members:preview.available,memberId:preview.memberId,onSelect:setPreviewSelection}}/>;
  }
  if(!admin)return <>
    <EmployeeWorkspace key={user.id+":"+selectedDay} user={user} cafeName={cafeName} selectedDay={selectedDay} tasks={loadedDay===selectedDay?tasks:[]} loading={loadedDay!==selectedDay} freshAt={freshAt} busy={busy} error={error} onRetry={()=>load()} onLogout={logout} onDayChange={day=>{setError("");setSelectedDay(day);}} onShiftDay={delta=>{setError("");changeDay(delta);}} onOpenTask={setTaskModal} onComplete={completeTask} onReopen={t=>setTaskStatus(t,"todo")} onProblem={reportProblem}/>
    {overlays}
  </>;

  return <div className="app-shell"><aside className="sidebar"><Brand/><div className="workspace-switch"><span className="cafe-icon"><Coffee size={20}/></span><span><strong>{cafeName}</strong><small>Zadania pracowników</small></span><span className="online-dot" title="Zalogowano"/></div><span className="nav-caption">NAWIGACJA</span><nav>{nav.map(n=><button key={n.id} className={page===n.id?"nav-link active":"nav-link"} onClick={()=>{if(n.id==="tasks")showTasks();else{setPage(n.id);setQuery("");setPerson("all");}}}><n.icon size={19} strokeWidth={1.7}/><span>{n.label}</span>{n.id==="tasks"&&remaining>0&&<b>{remaining}</b>}</button>)}</nav><div className="sidebar-bottom">{admin&&<button className={page==="settings"?"nav-link active":"nav-link"} onClick={()=>setPage("settings")}><Settings2 size={18}/> Ustawienia</button>}<div className="sidebar-user"><Avatar name={user.name}/><span><strong>{user.name}</strong><small>{admin?"Właściciel kawiarni":"Pracownik kawiarni"}</small></span><button onClick={logout} className="icon-button" aria-label="Wyloguj się"><LogOut size={18}/></button></div></div></aside>
    <div className="main-shell"><header className="topbar"><div className="breadcrumb"><span>{cafeName}</span><ChevronRight size={13}/><strong>{page==="settings"?"Ustawienia":nav.find(n=>n.id===page)?.label}</strong></div><div className="topbar-right"><span className="role-tag"><ShieldCheck size={14}/>{admin?"Właściciel":"Pracownik"}</span><Avatar name={user.name}/><button className="mobile-logout icon-button" onClick={logout} aria-label="Wyloguj się"><LogOut size={18}/></button></div></header>
    <main className="main-content">{error&&<div className="error-banner" role="alert"><span>{error}</span><button className="text-button" onClick={()=>{setError("");load();}}>Odśwież</button><button className="icon-button" onClick={()=>setError("")} aria-label="Zamknij komunikat"><X size={16}/></button></div>}
    <div className="page-heading"><div><h1>{page==="today"?"Przegląd dnia":page==="tasks"?"Zadania":page==="routines"?"Zadania cykliczne":page==="team"?"Zespół":page==="history"?"Historia aktywności":page==="announcements"?"Komunikaty":"Ustawienia"}</h1>{page==="routines"&&<p>Oddzielne zadanie na każdy termin. Edycja i wstrzymanie cyklu obowiązują od następnego dnia.</p>}</div>{admin&&page!=="settings"&&page!=="announcements"&&<div className={page==="today"?"owner-heading-actions":"owner-heading-single"}>{page==="today"&&<button className="button secondary" disabled={busy} onClick={()=>{setPreviewSelection("");setPreviewOpen(true);}}><Users size={18}/> Podgląd pracownika</button>}<button className="button primary" onClick={()=>page==="team"?setMemberModal("new"):page==="routines"?setRoutineModal("new"):page==="history"?exportHistory():setTaskModal("new")}>{page==="team"?<><Plus size={18}/> Dodaj pracownika</>:page==="routines"?<><Plus size={18}/> Dodaj cykliczne</>:page==="history"?<><ArrowDownToLine size={17}/> Eksportuj historię</>:<><Plus size={18}/> Dodaj zadanie</>}</button></div>}</div>

    {(page==="today"||page==="tasks")&&<><div className="day-controls"><div className="date-switch"><button className="icon-button" onClick={()=>changeDay(-1)} aria-label="Poprzedni dzień"><ChevronLeft size={17}/></button><label className="date-picker"><span>{selectedDay===today()?"Dzisiaj, ":""}{dateLabel(selectedDay)}</span><ChevronDown size={14}/><input type="date" aria-label="Wybierz dzień" value={selectedDay} onChange={e=>{if(e.target.value)setSelectedDay(e.target.value);}}/></label><button className="icon-button" onClick={()=>changeDay(1)} aria-label="Następny dzień"><ChevronRight size={17}/></button></div><div className="day-week"><span>{dateLabel(selectedDay,{weekday:"long"})}</span>{selectedDay!==today()&&<button className="text-button" onClick={()=>setSelectedDay(today())}>Dzisiaj</button>}</div></div>
    {loadedDay!==selectedDay?<Empty icon={loading?LoaderCircle:ListTodo} title={dataFault&&!loading?"Nie udało się pobrać planu dnia":"Ładujemy plan dnia…"}>{dataFault&&!loading?<button className="button secondary" onClick={()=>load()}>Spróbuj ponownie</button>:"Jeszcze chwila."}</Empty>:page==="today"?<OwnerOverview key={selectedDay} tasks={tasks} selectedDay={selectedDay} serverNow={data?.serverNow} stale={dataFault} categories={categories} onOpenTask={setTaskModal} onShowTasks={showTasks} onRefresh={()=>load()}/>:<>
    <div className={"dashboard-grid "+(page==="tasks"?"wide":"")}><section className="tasks-panel"><div className="section-heading"><div><h2>{admin?"Zadania zespołu":"Twoja lista zadań"}<span className="count-tag">{tasks.length}</span></h2></div><label className="search-input"><Search size={17}/><input placeholder="Szukaj zadania…" aria-label="Szukaj zadania" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button aria-label="Wyczyść wyszukiwanie" onClick={()=>setQuery("")}><X size={13}/></button>}</label></div><div className="task-tabs task-category-tabs" aria-label="Grupy zadań">{categoryFilters.map(c=><button key={c.id} className={category===c.id?"selected":""} aria-pressed={category===c.id} onClick={()=>setCategory(c.id)}>{c.label}<span>{c.count}</span></button>)}</div><div className="list-filters"><label className="status-filter"><span>Status</span><select value={status} onChange={e=>setStatus(e.target.value)} aria-label="Filtr statusu zadania">{statusFilters.map(s=><option key={s.id} value={s.id}>{s.label} ({s.count})</option>)}</select></label>{admin&&<label><span>Osoba</span><select value={person} onChange={e=>setPerson(e.target.value)} aria-label="Filtr pracownika"><option value="all">Cały zespół</option><option value="shared">Zadania wspólne</option>{members.filter(m=>m.active).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}<span className="list-filter-count">{visibleTasks.length} na liście{loading&&<LoaderCircle size={13} className="spin"/>}</span></div>
    {loading&&!data?<Empty icon={LoaderCircle} title="Ładujemy plan dnia…">Jeszcze chwila.</Empty>:tasks.length===0?<div className="first-tasks"><div className="empty-illustration"><span className="illustration-paper"><i/><i/><i/><Check size={20}/></span><Sprout size={30}/><span className="illustration-spark">✧</span></div><h3>Brak zadań na ten dzień</h3><p>{admin?"Dodaj zadanie jednorazowe lub ustaw cykl.":"Nie masz przypisanych zadań."}</p>{admin&&<button className="button primary" onClick={()=>setTaskModal("new")}><Plus size={16}/> Dodaj pierwsze zadanie</button>}<div className="first-tasks-bottom"><Sun size={15}/><span>Otwarcie</span><i/><Coffee size={15}/><span>W ciągu dnia</span><i/><Moon size={15}/><span>Zamknięcie</span></div></div>:visibleTasks.length===0?<Empty icon={Search} title="Brak pasujących zadań">Zmień filtry, żeby zobaczyć pozostałe zadania.</Empty>:categories.filter(c=>visibleTasks.some(t=>t.category===c.id)).map(c=><div className="task-group" key={c.id}><div className="task-group-heading"><span className={"group-icon "+c.color}><c.icon size={16}/></span><h3>{c.name}</h3><span>{visibleTasks.filter(t=>t.category===c.id&&t.status==="done").length}/{visibleTasks.filter(t=>t.category===c.id).length}</span>{admin&&<button className="icon-button" aria-label={"Dodaj zadanie: "+c.small} onClick={()=>setTaskModal({...({} as Task),category:c.id,day:selectedDay})}><Plus size={16}/></button>}</div>{visibleTasks.filter(t=>t.category===c.id).map((t,index,group)=><Fragment key={t.id}>{readChecklist(t.checklist_meta)?.section&&readChecklist(t.checklist_meta)?.section!==readChecklist(group[index-1]?.checklist_meta)?.section&&<h4 className="task-subsection">{readChecklist(t.checklist_meta)?.section}</h4>}<div className={"task-row "+(t.status==="done"?"completed":"")} key={t.id}><button className={"task-check "+t.status} aria-label={t.status==="done"?"Cofnij wykonanie: "+t.title:"Oznacz jako wykonane: "+t.title} disabled={busy||(!admin&&t.status==="done"&&t.completed_by!==user.id)} role="checkbox" aria-checked={t.status==="done"} onClick={()=>t.status==="done"?setTaskStatus(t,"todo"):completeTask(t)}>{t.status==="done"?<Check size={15}/>:t.status==="issue"?<AlertTriangle size={12}/>:t.status==="doing"?<span/>:null}</button><button className="task-info" onClick={()=>setTaskModal(t)}><strong>{t.title}{readChecklist(t.checklist_meta)?.required===false&&<span className="optional-badge">Opcjonalne</span>}{t.recurrence_id&&<span className="recurring-badge" title="Zadanie cykliczne"><Repeat2 size={12}/><span>Cykliczne</span></span>}{t.priority==="high"&&t.status!=="done"&&<span className="priority-tag">Ważne</span>}</strong><span>{t.status==="done"?<><CheckCheck size={12}/>{t.completed_name} · {t.completed_at&&shortTime(t.completed_at)}</>:<>{t.time&&<><Clock3 size={12}/>{t.time}<i>·</i></>}{t.assignee_name||"Zadanie wspólne"}{t.status==="doing"&&<b className="doing-label">W trakcie</b>}</>}</span></button>{t.assignee_name&&<Avatar name={t.assignee_name}/>}<button className={"task-problem-button "+(t.status==="issue"?"has-problem":"")} disabled={busy||(!admin&&t.status==="done"&&t.completed_by!==user.id)} aria-label={(t.status==="issue"?"Pokaż problem: ":"Zgłoś problem: ")+t.title} onClick={()=>reportProblem(t)}><AlertTriangle size={13}/> Problem</button><button className="icon-button task-more" aria-label={"Szczegóły: "+t.title} onClick={()=>setTaskModal(t)}><MoreHorizontal size={18}/></button></div></Fragment>)}</div>)}<div className="panel-footer"><span><ShieldCheck size={13}/> Każde wykonanie zapisuje się w historii.</span></div></section>
    </div></>}</>}

    {page==="routines"&&admin&&<section className="routines-panel"><div className="tidy-setup-bar"><div><strong>Kontrola porządku</strong><p>Dodaj wspólne obchody co 2 godziny. Istniejące cykle pozostaną bez zmian.</p></div><div className="tidy-actions"><button className="button secondary" disabled={!data||busy} onClick={exportRoutineAudit}><ArrowDownToLine size={17}/> Eksport cykli</button><button className="button secondary" disabled={busy} onClick={()=>setTidySetup(true)}><Sparkles size={18}/> Ustaw obchody</button>{window.location.hostname==="test.flore.brdabikes.pl"&&<button className="button primary" disabled={busy} onClick={()=>setRoutinePlanOpen(true)}><ArrowDownToLine size={17}/> Wczytaj plan zmian</button>}</div></div><div className="history-toolbar"><label className="search-input"><Search size={17}/><input placeholder="Szukaj na checklistach…" aria-label="Szukaj zadania cyklicznego" value={query} onChange={e=>setQuery(e.target.value)}/></label><span>{routines.filter(r=>r.active&&(!r.ends_on||r.ends_on>=today())).length} aktywnych</span></div>{routines.length===0?<Empty icon={Repeat2} title="Brak zadań cyklicznych">Dodaj checklistę na otwarcie lub zamknięcie.</Empty>:<RoutineChecklists routines={routines} query={query} busy={busy} onEdit={setRoutineModal} onToggle={r=>mutate("routines","PATCH",{id:r.id,version:r.version,action:"toggle"},r.active?"Cykl wstrzymany od jutra.":"Cykl wznowiony od jutra.")}/>}</section>}

    {page==="team"&&admin&&<><div className="team-summary"><span className="team-summary-icon"><Users size={23}/></span><div><strong>{members.filter(m=>m.role==="employee"&&m.active).length} aktywnych pracowników</strong><span>Pracownik widzi swoje zadania oraz zadania wspólne. Ty widzisz cały zespół.</span></div><span className="role-tag"><ShieldCheck size={14}/> Kody PIN są prywatne</span></div><div className="team-grid">{members.map(m=><section className={"member-card "+(!m.active?"inactive":"")} key={m.id}><div className="member-card-top"><Avatar name={m.name} large/><span className={"member-state "+(!m.active?"off":"")}><i/>{m.active?"Aktywne konto":"Nieaktywne"}</span></div><h2>{m.name}</h2><p>{m.role==="admin"?"Właściciel kawiarni":"Pracownik kawiarni"}</p><div className="member-permissions"><ShieldCheck size={15}/>{m.role==="admin"?"Pełny dostęp do kawiarni":"Własny PIN · zadania i historia"}</div><div className="member-card-bottom"><button className="text-button" onClick={()=>setMemberModal(m)}>Edytuj konto <ArrowUpRight size={14}/></button>{m.role!=="admin"&&<button className="text-button muted" disabled={busy} onClick={()=>mutate("members","PATCH",{id:m.id,action:"toggle"},m.active?"Konto dezaktywowane.":"Konto aktywowane.")}>{m.active?"Dezaktywuj":"Aktywuj"}</button>}</div></section>)}<button className="add-member-card" onClick={()=>setMemberModal("new")}><span><Plus size={25}/></span><strong>Dodaj pracownika</strong></button></div></>}

    {page==="history"&&<section className="history-panel"><div className="history-toolbar"><label className="search-input"><Search size={17}/><input placeholder="Szukaj w historii…" aria-label="Szukaj w historii" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Filtr rodzaju aktywności" value={historyFilter} onChange={e=>setHistoryFilter(e.target.value)}><option value="all">Wszystkie działania</option><option value="completed">Wykonane zadania</option><option value="problem_reported">Zgłoszone problemy</option><option value="created">Nowe zadania</option><option value="started">Rozpoczęte zadania</option><option value="reopened">Cofnięte wykonania</option></select>{admin&&<select aria-label="Filtr autora aktywności" value={person} onChange={e=>setPerson(e.target.value)}><option value="all">Cały zespół</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>}<span>{filteredEvents.length} wpisów</span></div>{filteredEvents.length===0?<Empty icon={History} title="Brak wpisów">Wpisy pojawią się tu po pierwszych działaniach w aplikacji.</Empty>:<div className="history-table-wrap"><table className="history-table"><thead><tr><th>OSOBA</th><th>AKTYWNOŚĆ</th><th>ZADANIE / KONTO</th><th>KIEDY</th></tr></thead><tbody>{filteredEvents.map(e=><tr key={e.id}><td><span className="history-person"><Avatar name={e.actor_name}/><strong>{e.actor_name}</strong></span></td><td><span className={"history-action "+(e.action==="completed"?"done":"")} >{e.action==="completed"?<CheckCheck size={15}/>:<Circle size={12}/>} {actionLabels[e.action]||e.action}</span></td><td><strong>{e.title}</strong>{e.note&&<p className="history-note">{e.note}</p>}</td><td>{dateTime(e.created_at)}</td></tr>)}</tbody></table></div>}<div className="panel-footer"><span>Ostatnie 300 działań · czas lokalny Warszawy</span><span>Historia wykonania pozostaje po usunięciu zadania.</span></div></section>}

    {page==="announcements"&&admin&&<OwnerAnnouncements key={user.id}/>}
    {page==="settings"&&admin&&<div className="settings-grid"><section className="settings-card"><span className="settings-icon"><Coffee size={24}/></span><h2>Twoja kawiarnia</h2><p>Ta nazwa wyświetla się całemu zespołowi.</p><form onSubmit={async e=>{e.preventDefault();const form=new FormData(e.currentTarget);await mutate("settings","PATCH",{cafeName:form.get("cafeName")},"Nazwa kawiarni zapisana.");}}><label>Nazwa kawiarni<input name="cafeName" defaultValue={cafeName} key={cafeName} required maxLength={80}/></label><button className="button primary" disabled={busy}>Zapisz zmiany</button></form></section><section className="settings-card"><span className="settings-icon peach"><ShieldCheck size={24}/></span><h2>Konto właściciela</h2><p>Imię i kod do zarządzania zespołem. Kod właściciela ma co najmniej 6 cyfr.</p><div className="settings-account"><Avatar name={user.name} large/><div><strong>{user.name}</strong><span>Właściciel kawiarni</span></div></div><button className="button secondary" onClick={()=>setMemberModal(user)}>Zmień nazwę lub kod PIN <ArrowUpRight size={16}/></button></section>{window.location.origin==="https://test.flore.brdabikes.pl"&&<PosDeviceCard/>}<section className="settings-info"><Sprout size={25}/><div><h3>Kody i sesje</h3><p>Kody pracowników ustawisz w zakładce Zespół. Zmiana kodu lub dezaktywacja konta wylogowuje tę osobę na wszystkich urządzeniach. Sesja wygasa po 12 godzinach.</p></div></section></div>}
    </main></div>
    <nav className="mobile-nav">{nav.map(n=><button className={page===n.id?"active":""} key={n.id} onClick={()=>{if(n.id==="tasks")showTasks();else{setPage(n.id);setQuery("");setPerson("all");}}}><n.icon size={19}/><span>{n.id==="today"?"Dzisiaj":n.id==="history"?"Historia":n.id==="team"?"Zespół":n.id==="routines"?"Cykliczne":n.id==="announcements"?"Komunikaty":"Zadania"}</span></button>)}{admin&&<button className={page==="settings"?"active":""} onClick={()=>setPage("settings")}><Settings2 size={19}/><span>Ustawienia</span></button>}</nav>
    {overlays}
  </div>;
}

type EmployeeWorkspaceProps = {
  user: User;
  cafeName: string;
  selectedDay: string;
  tasks: Task[];
  loading: boolean;
  freshAt: number;
  busy: boolean;
  error: string;
  onRetry: () => void;
  onLogout: () => void;
  onDayChange: (day: string) => void;
  onShiftDay: (delta: number) => void;
  onOpenTask: (task: Task) => void;
  onComplete: (task: Task) => void;
  onReopen: (task: Task) => void;
  onProblem: (task: Task) => void;
  preview?: { members: User[]; memberId: string; onSelect: (id:string)=>void };
};

function EmployeeWorkspace({user,cafeName,selectedDay,tasks,loading,freshAt,busy,error,onRetry,onLogout,onDayChange,onShiftDay,onOpenTask,onComplete,onReopen,onProblem,preview}:EmployeeWorkspaceProps) {
  const [stage,setStage]=useState<string|null>(null);
  const [hideDone,setHideDone]=useState(false);
  const [query,setQuery]=useState("");
  const [expandedSections,setExpandedSections]=useState<Set<string>>(()=>new Set());
  const plan=stagePlan(tasks,selectedDay);
  const total=progressOf(plan.flatMap(group=>group.tasks));
  const activeStage=plan.find(group=>group.id===stage);
  const stageInfo=(id:string)=>categories.find(c=>c.id===id)??{id:"other",name:"Inne obowiązki",small:"Inne obowiązki",icon:ListTodo,color:"sage"};
  const stageProgress=progressOf(activeStage?.tasks??[]);
  const matching=(activeStage?.tasks??[]).filter(t=>[t.title,t.description,readChecklist(t.checklist_meta)?.section||""].join(" ").toLocaleLowerCase("pl").includes(query.trim().toLocaleLowerCase("pl")));
  const showZones=activeStage?.id==="closing"&&sectionPlan(activeStage.tasks,false).length>1;
  const sections=showZones?sectionOverview(activeStage?.tasks??[],matching,hideDone):sectionPlan(matching,hideDone).map(section=>({...section,progress:progressOf(section.tasks)}));
  const searching=query.trim().length>0;
  const allZonesExpanded=sections.length>0&&sections.every(section=>expandedSections.has(section.name));
  function toggleZone(name:string){setExpandedSections(previous=>{const next=new Set(previous);if(next.has(name))next.delete(name);else next.add(name);return next;});}
  function toggleAllZones(){setExpandedSections(previous=>{const next=new Set(previous);for(const section of sections){if(allZonesExpanded)next.delete(section.name);else next.add(section.name);}return next;});}
  const headingRef=useRef<HTMLHeadingElement>(null);
  function openStage(id:string|null){setStage(id);setHideDone(false);setQuery("");setExpandedSections(new Set());window.scrollTo({top:0,behavior:"instant"});}
  useEffect(()=>{headingRef.current?.focus({preventScroll:true});},[stage]);

  const TaskInfo=preview?"div":"button";
  return <div className="employee-shell">
    <header className="employee-header">
      <Brand small/>
      <div className="employee-account">
        {preview?<button className="employee-logout owner-preview-exit" onClick={onLogout}><ArrowLeft size={18}/><span>Wróć do panelu</span></button>:<>
          <Avatar name={user.name}/>
          <span className="employee-account-name">{user.name}</span>
          <button className="employee-logout" disabled={busy} onClick={onLogout}><LogOut size={18}/><span>Zmień użytkownika</span></button>
        </>}
      </div>
    </header>
    <main className="employee-main">
      {preview&&<section className="employee-preview-notice" aria-label="Podgląd pracownika">
        <div><strong><ShieldCheck size={19}/> Podgląd pracownika · tylko do odczytu</strong><p>Nie zmieniasz konta. Odhaczanie, zgłaszanie problemów i powiadomienia są tutaj wyłączone.</p></div>
        <label>Lista zadań<select aria-label="Podgląd listy pracownika" value={preview.memberId} onChange={e=>preview.onSelect(e.target.value)}><option value="">Zadania wspólne</option>{preview.members.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
      </section>}
      <div className="employee-daybar">
        <div><p className="employee-cafe">{cafeName}</p><h1 ref={headingRef} tabIndex={-1}>{activeStage?stageInfo(activeStage.id).name:"Plan zmiany"}</h1></div>
        <div className="employee-date-controls">
          <button disabled={busy} aria-label="Poprzedni dzień" onClick={()=>onShiftDay(-1)}><ChevronLeft size={23}/></button>
          <label className="employee-date"><span>{dateLabel(selectedDay,{weekday:"long",day:"numeric",month:"long"})}</span><input aria-label="Wybierz dzień" type="date" disabled={busy} value={selectedDay} onClick={e=>{try{e.currentTarget.showPicker?.();}catch{}}} onChange={e=>{if(e.target.value)onDayChange(e.target.value);}}/></label>
          <button disabled={busy} aria-label="Następny dzień" onClick={()=>onShiftDay(1)}><ChevronRight size={23}/></button>
          {selectedDay!==today()&&<button className="employee-today" disabled={busy} onClick={()=>onDayChange(today())}>Dzisiaj</button>}
        </div>
      </div>
      {error&&<div className="employee-error" role="alert"><AlertTriangle size={20}/><span>{error}</span><button disabled={busy} onClick={onRetry}>Odśwież</button></div>}
      {!preview&&<EmployeeAnnouncements key={user.id}/>}
      {!preview&&!loading&&<EmployeeReminders tasks={tasks} selectedDay={selectedDay} freshAt={freshAt} error={error} onOpenStage={openStage}/>}
      {loading?<div className="employee-empty" role="status">{error?<><AlertTriangle size={28}/><h2>Nie udało się pobrać planu</h2></>:<><LoaderCircle className="spin" size={28}/><h2>Ładujemy plan dnia…</h2></>}</div>:!activeStage?<>
        <section className="employee-progress" aria-label="Postęp dnia">
          <div className="employee-progress-copy"><span>Postęp dnia</span><strong>{total.done}<small> / {total.total}</small></strong><span>wykonanych obowiązków</span></div>
          <div className="employee-progress-detail">
            <div className="employee-progress-caption"><span>{total.requiredRemaining?total.requiredRemaining+" wymaganych do wykonania":total.total?"Brak wymaganych do wykonania":"Brak zadań na ten dzień"}</span><strong>{total.percent}%</strong></div>
            <progress value={total.done} max={total.total||1} aria-label="Wykonane obowiązki"/>
            {total.issues>0&&<div className="employee-issue-summary"><AlertTriangle size={17}/> Zgłoszone problemy: {total.issues}</div>}
          </div>
        </section>
        <div className="employee-shift-heading"><h2 className="employee-section-title">Obowiązki na zmianie</h2><span><Users size={16}/> Wspólna lista zespołu</span></div>
        <div className="employee-stage-grid">
          {plan.map(group=>{
            const info=stageInfo(group.id);
            const p=progressOf(group.tasks);
            const Icon=info.icon;
            const complete=p.total>0&&p.remaining===0;
            const times=[...new Set(group.tasks.filter(t=>t.status!=="done"&&t.time).map(t=>t.time))].sort();
            return <button className={"employee-stage-card stage-"+group.id+(complete?" stage-completed":"")} key={group.id} onClick={()=>openStage(group.id)}>
              <div className="employee-stage-top"><span className="employee-stage-icon"><Icon size={28} strokeWidth={1.7}/></span><ChevronRight size={22} className="employee-stage-arrow"/></div>
              <h3>{info.name}</h3>
              {times.length>0&&<span className="employee-stage-time"><Clock3 size={15}/>{group.id==="tidy"?"Następna kontrola: "+times[0]:times.length===1?"Do "+times[0]:"Najbliższy termin: "+times[0]}</span>}
              <div className="employee-stage-status">{complete?<><CircleCheck size={18}/> Wszystko wykonane</>:p.total? <>{p.remaining} do wykonania</>:"Brak zadań"}</div>
              <div className="employee-stage-bottom"><progress value={p.done} max={p.total||1} aria-label={info.name+": wykonane"}/><strong>{p.done}/{p.total}</strong></div>
              {p.issues>0&&<span className="employee-card-issue"><AlertTriangle size={15}/> Problemy: {p.issues}</span>}
            </button>;
          })}
        </div>
      </>:<>
        <button className="employee-back" onClick={()=>openStage(null)}><ArrowLeft size={21}/> Wszystkie etapy</button>
        <section className="employee-list-summary">
          <div><strong>{stageProgress.done} z {stageProgress.total}</strong> wykonanych{stageProgress.requiredRemaining>0&&<span> · Wymagane do wykonania: {stageProgress.requiredRemaining}</span>}</div>
          <progress value={stageProgress.done} max={stageProgress.total||1} aria-label="Postęp etapu"/>
        </section>
        <div className="employee-list-tools">
          <label className="employee-search"><Search size={20}/><input aria-label="Szukaj w etapie" placeholder="Szukaj obowiązku…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
          <button className={"employee-filter "+(hideDone?"selected":"")} aria-pressed={hideDone} onClick={()=>setHideDone(v=>!v)}><CheckCheck size={18}/>{hideDone?"Pokaż wszystkie":"Ukryj wykonane"}</button>
        </div>
        {showZones&&!searching&&sections.length>0&&<div className="employee-zones-tools"><span>Strefy zamknięcia</span><button className="employee-filter" onClick={toggleAllZones}>{allZonesExpanded?"Zwiń wszystkie":"Rozwiń wszystkie"}</button></div>}
        {!sections.length?<div className="employee-empty"><CircleCheck size={32}/><h2>{query?"Brak pasujących obowiązków":stageProgress.total?"Nie ma więcej zadań na tej liście":"Brak zadań w tym etapie"}</h2>{hideDone&&stageProgress.done>0&&<button className="employee-filter" onClick={()=>setHideDone(false)}>Pokaż wykonane</button>}</div>:sections.map(section=>{
          const expanded=!showZones||searching||expandedSections.has(section.name);
          const p=section.progress;
          const summary=<><span className="employee-zone-name">{section.name}</span><span className="employee-zone-status">{p.issues>0&&<span className="employee-zone-issue"><AlertTriangle size={17}/>Problemy: {p.issues}</span>}<span className={"employee-zone-count"+(p.done===p.total?" complete":"")} aria-label={p.done+" z "+p.total+" wykonanych"}>{p.done}/{p.total}</span></span></>;
          return <section className={"employee-checklist"+(showZones?" employee-zone":"")} key={section.name}>
          {showZones?<h2 className="employee-zone-heading">{searching?<span className="employee-zone-header">{summary}</span>:<button className="employee-zone-header" aria-expanded={expanded} onClick={()=>toggleZone(section.name)}>{summary}<ChevronDown size={22} className={"employee-zone-chevron"+(expanded?" expanded":"")}/></button>}</h2>:<h2>{section.name}</h2>}
          {expanded&&section.tasks.map(task=>{
            const meta=readChecklist(task.checklist_meta);
            const isDone=task.status==="done",isIssue=task.status==="issue";
            const locked=isDone&&task.completed_by!==user.id;
            const early=!isDone&&!tidyWindowOpen(task,new Date());
            return <article className={"employee-task task-"+task.status} key={task.id}>
              <button className="employee-task-check" role="checkbox" aria-checked={isDone} aria-label={(preview?(isDone?"Wykonane: ":"Stan zadania: "):isDone?locked?"Wykonane: ":"Cofnij wykonanie: ":"Oznacz jako wykonane: ")+task.title} disabled={Boolean(preview)||busy||locked||early} onClick={preview?undefined:()=>isDone?onReopen(task):onComplete(task)}>{isDone?<Check size={24}/>:isIssue?<AlertTriangle size={21}/>:task.status==="doing"?<Clock3 size={21}/>:null}</button>
              <TaskInfo className="employee-task-info" onClick={preview?undefined:()=>onOpenTask(task)}>
                <strong>{task.title}</strong>
                {task.description&&<span className="employee-task-description">{task.description}</span>}
                <span className="employee-task-meta">{meta?.required===false&&<span>Opcjonalne</span>}{meta?.requiresValue&&<span>Pomiar temperatur</span>}{task.priority==="high"&&!isDone&&<span className="employee-important">Ważne</span>}{task.time&&<span><Clock3 size={14}/>{task.time}</span>}{early&&<span>Dostępne od 10 min przed terminem</span>}{task.assignee_name&&<span>{task.assignee_name}</span>}{task.status==="doing"&&<span>W trakcie</span>}{isDone&&<span>Wykonane: {task.completed_name||"—"}{task.completed_at?" · "+shortTime(task.completed_at):""}</span>}{isIssue&&<span className="employee-important">Zgłoszony problem</span>}</span>
                {task.note&&(isDone||isIssue)&&<span className="employee-task-note">{task.note}</span>}
              </TaskInfo>
              {!isDone&&<button className={"employee-problem "+(isIssue?"reported":"")} disabled={Boolean(preview)||busy} aria-label={(isIssue?"Pokaż problem: ":"Zgłoś problem: ")+task.title} onClick={preview?undefined:()=>onProblem(task)}><AlertTriangle size={20}/><span>Problem</span></button>}
              <button className="employee-task-detail" aria-label={"Szczegóły: "+task.title} disabled={Boolean(preview)} onClick={preview?undefined:()=>onOpenTask(task)}><ChevronRight size={20}/></button>
            </article>;
          })}
        </section>;})}
      </>}
    </main>
  </div>;
}

type PosDeviceStatus={paired:boolean;deviceExpiresAt:number|null;pairPending:boolean;communicationsEnabled?:boolean;pairCommunications?:boolean;code?:string;pairExpiresAt?:number};
function PosDeviceCard(){
  const [status,setStatus]=useState<PosDeviceStatus|null>(null);
  const [code,setCode]=useState<{value:string;expires:number}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [now,setNow]=useState(Date.now);
  async function load(){setBusy(true);setError("");try{
    const result=await api("pos-device") as unknown as PosDeviceStatus;setStatus(result);
    if(!result.pairPending)setCode(null);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  useEffect(()=>{void load();const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  async function action(kind:"generate"|"generate-communications"|"revoke"){
    if(busy)return;
    if(kind==="revoke"&&!window.confirm("Unieważnić dostęp urządzenia POS i każdy oczekujący kod parowania?"))return;
    setBusy(true);setError("");setCode(null);
    try{const result=await api("pos-device","POST",{action:kind}) as unknown as PosDeviceStatus;setStatus(result);
      if(result.code&&result.pairExpiresAt)setCode({value:result.code,expires:result.pairExpiresAt});
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const valid=code&&code.expires*1000>now;
  return <section className="settings-card pos-device-card"><span className="settings-icon"><Bell size={24}/></span><h2>Powiadomienia na POS · TEST</h2>
    <p>Jedno urządzenie. Odczyt grup wspólnych obowiązków; opcjonalnie komunikaty jawnie oznaczone do wyświetlenia na POS i ich wspólne potwierdzenie bez nazwiska. Bez PIN-u i dostępu do raportów.</p>
    <p role="status">{status?(status.paired?"Urządzenie sparowane"+(status.deviceExpiresAt?" · dostęp do "+dateTime(new Date(status.deviceExpiresAt*1000).toISOString()):""):"Brak aktywnego urządzenia"):"Sprawdzanie stanu..."}</p>
    {status?.paired&&<p>{status.communicationsEnabled?"Uprawnienia: obowiązki i komunikaty POS":"Uprawnienia: tylko obowiązki"}</p>}
    {code&&valid&&<div className="pos-device-code"><label>Kod jednorazowy (ważny jeszcze {Math.ceil((code.expires*1000-now)/60000)} min)</label><strong>{code.value}</strong><p>{status?.pairCommunications?"Kod pozwoli wyświetlać i potwierdzać komunikaty POS.":"Kod tylko do obowiązków."}</p><p>Wpisz kod w module Windows. Udane parowanie zastąpi poprzednie urządzenie. Nie wysyłaj kodu osobom trzecim.</p></div>}
    {error&&<p role="alert" className="pos-device-error">{error}</p>}
    <div className="pos-device-actions"><button className="button primary" disabled={busy} onClick={()=>action("generate")}>Kod tylko do obowiązków</button><button className="button primary" disabled={busy} onClick={()=>action("generate-communications")}>Kod z komunikatami POS</button><button className="button secondary" disabled={busy} onClick={load}>Odśwież stan</button><button className="button secondary" disabled={busy||!status||(status.paired===false&&!status.pairPending)} onClick={()=>action("revoke")}>Unieważnij dostęp</button></div>
  </section>;
}

const reminderStorageKey="flore-reminder-state-v1";
const notificationStorageKey="flore-notification-enabled-v1";
function getLocal(key:string) {try{return window.localStorage.getItem(key);}catch{return null;}}
function putLocal(key:string,value:string) {try{window.localStorage.setItem(key,value);return true;}catch{return false;}}

function EmployeeReminders({tasks,selectedDay,freshAt,error,onOpenStage}:{tasks:Task[];selectedDay:string;freshAt:number;error:string;onOpenStage:(stage:string)=>void}) {
  const [now,setNow]=useState(Date.now);
  const [enabled,setEnabled]=useState(()=>getLocal(notificationStorageKey)==="yes");
  const [notice,setNotice]=useState("");
  const [state,setState]=useState<ReminderState>(()=>parseReminderState(getLocal(reminderStorageKey)));
  const stateRef=useRef(state);
  const supported=typeof Notification!=="undefined"&&window.isSecureContext;
  useEffect(()=>{
    const tick=()=>setNow(Date.now());
    const interval=setInterval(tick,15000);
    const sync=(event:StorageEvent)=>{if(event.key===reminderStorageKey){const next=parseReminderState(event.newValue);stateRef.current=next;setState(next);}if(event.key===notificationStorageKey)setEnabled(event.newValue==="yes");};
    window.addEventListener("focus",tick);document.addEventListener("visibilitychange",tick);window.addEventListener("storage",sync);
    return()=>{clearInterval(interval);window.removeEventListener("focus",tick);document.removeEventListener("visibilitychange",tick);window.removeEventListener("storage",sync);};
  },[]);
  const plan=reminderPlan(tasks,new Date(now));
  const isToday=selectedDay===plan.day;
  const eligible=isToday&&!error&&freshAt>0&&now-freshAt<=120000;
  const ready=eligible?readyReminders(plan.due,state,now):[];
  function updateReminders(groups:Reminder[],action:"snooze"|"sent"){
    const current=getLocal(reminderStorageKey);
    const next=changeReminderState(current===null?stateRef.current:parseReminderState(current),groups,Date.now(),action);
    stateRef.current=next;setState(next);
    if(!putLocal(reminderStorageKey,JSON.stringify(next))&&enabled){setEnabled(false);setNotice("Nie można zapisać ustawień urządzenia. Pozostają przypomnienia w aplikacji.");}
  }
  useEffect(()=>{
    // No OS alert with stale data or an expired session; an open background window refreshes its plan.
    if(!enabled||!supported||Notification.permission!=="granted"||!isToday||error||!freshAt||Date.now()-freshAt>120000||(!document.hidden&&document.hasFocus()))return;
    const current=getLocal(reminderStorageKey);
    const saved=current===null?stateRef.current:parseReminderState(current);
    const pending=unsentReminders(plan.due,saved,Date.now());
    if(!pending.length)return;
    const next=changeReminderState(saved,pending,Date.now(),"sent");
    // Reserve delivery in local storage before notifying, so a new login and refresh do not repeat it.
    if(!putLocal(reminderStorageKey,JSON.stringify(next))){setEnabled(false);setNotice("Nie można zapisać ustawień urządzenia. Pozostają przypomnienia w aplikacji.");return;}
    stateRef.current=next;setState(next);
    try {
      const n=new Notification("Café Flore — czas na obowiązki",{
        body:pending.length===1?"Zaplanowany etap: "+(categories.find(c=>c.id===pending[0].category)?.name??"Obowiązki")+". Otwórz plan zmiany.":"Masz "+pending.length+" zaplanowane grupy do sprawdzenia. Otwórz plan zmiany.",
        tag:"flore-shift-reminder",silent:true
      });
      n.onclick=()=>{window.focus();n.close();};
    }catch{setNotice("Windows nie wyświetlił powiadomienia. Sprawdź ustawienia przeglądarki; komunikat pozostaje w planie.");}
  },[now,freshAt,enabled,error,isToday,supported,selectedDay,tasks]);
  async function toggleNotifications(){
    if(enabled&&supported&&Notification.permission==="granted"){putLocal(notificationStorageKey,"no");setEnabled(false);setNotice("");return;}
    if(!supported){setNotice("Ta przeglądarka nie obsługuje powiadomień Windows.");return;}
    try{
      const permission=await Notification.requestPermission();
      if(permission!=="granted"){setNotice("Brak zgody na powiadomienia. Komunikaty nadal są widoczne w aplikacji.");return;}
      if(!putLocal(notificationStorageKey,"yes")){setNotice("Nie można zapisać ustawień na tym urządzeniu.");return;}
      setEnabled(true);setNotice("Powiadomienia Windows włączone dla tej przeglądarki.");
    }catch{setNotice("Nie udało się włączyć powiadomień Windows.");}
  }
  if(!isToday)return null;
  return <section className="employee-reminders" aria-label="Przypomnienia">
    {ready.length>0?<div className="employee-reminder-due" role="status">
      <Clock3 size={23}/><div><strong>{ready.reduce((sum,g)=>sum+g.count,0)} obowiązków z terminem do wykonania</strong>
      <span>{ready.map(g=>g.time+" · "+(categories.find(c=>c.id===g.category)?.small??"Inne")).join(" / ")}</span></div>
      <button onClick={()=>onOpenStage(categories.some(c=>c.id===ready[0].category)?ready[0].category:"other")}>Otwórz listę</button>
      <button className="employee-snooze" onClick={()=>updateReminders(ready,"snooze")}>Odłóż 10 min</button>
    </div>:eligible&&plan.due.length>0?<p className="employee-next-reminder"><Clock3 size={17}/> Przypomnienia odłożone. Zadania pozostają na liście.</p>:eligible&&plan.next?<p className="employee-next-reminder"><Clock3 size={17}/> Najbliższy termin: {plan.next.time} · {categories.find(c=>c.id===plan.next?.category)?.name??"Obowiązki"}</p>:null}
    <div className="employee-notification-setting">
      <button onClick={toggleNotifications}><Bell size={17}/>{enabled&&supported&&Notification.permission==="granted"?"Wyłącz powiadomienia Windows":"Włącz powiadomienia Windows"}</button>
      {notice&&<p role="status">{notice}</p>}
    </div>
  </section>;
}

type PlanRow={title:string;description:string;time:string;category:string;weekdays:number;active:number};
type PlanPreview={token:string;effectiveFrom:string;changes:{id:string;before:PlanRow|null;after:PlanRow}[];restorePlan:unknown;skippedChecks:string[];edited:number;added:number};

function RoutinePlanModal({onClose,onDone}:{onClose:()=>void;onDone:(effective:string)=>Promise<void>}){
  const [plan,setPlan]=useState<unknown>(null);
  const [preview,setPreview]=useState<PlanPreview|null>(null);
  const [working,setWorking]=useState(false);
  const [backup,setBackup]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const [failure,setFailure]=useState("");
  const [fileName,setFileName]=useState("");
  function label(r:PlanRow){return (r.active?"":"Wstrzymany · ")+(categories.find(c=>c.id===r.category)?.name||r.category)+" · "+scheduleLabel(r.weekdays)+(r.time?" · "+r.time:"");}
  async function openFile(file:File|undefined){
    setPlan(null);setPreview(null);setBackup(false);setConfirmed(false);setFailure("");setFileName(file?.name||"");
    if(!file)return;
    if(file.size>110000){setFailure("Plik jest zbyt duży.");return;}
    setWorking(true);
    try{
      const payload:unknown=JSON.parse(await file.text());
      const result=await api("routine-plan","POST",{action:"preview",plan:payload}) as unknown as PlanPreview;
      if(!result.token||!Array.isArray(result.changes))throw new Error("Nie udało się uzyskać podglądu.");
      setPlan(payload);setPreview(result);
    }catch(e){setFailure((e as Error).message||"Nieprawidłowy plik.");}finally{setWorking(false);}
  }
  function saveBackup(){
    if(!preview)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(preview.restorePlan,null,2)],{type:"application/json;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="cafe-flore-cofnij-plan-"+today()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);setBackup(true);
  }
  async function apply(){
    if(!preview||!plan||!backup||!confirmed||working)return;
    setWorking(true);setFailure("");
    try{
      const result=await api("routine-plan","POST",{action:"apply",plan,token:preview.token}) as unknown as {ok:boolean;effectiveFrom:string};
      if(!result.ok)throw new Error("Nie udało się zapisać planu.");
      await onDone(result.effectiveFrom);
    }catch(e){setFailure((e as Error).message);setConfirmed(false);}finally{setWorking(false);}
  }
  return <Modal title="Wczytaj plan zmian · TEST" subtitle="Sprawdzimy wersje cykli. Zapis jednym pakietem, bez kasowania historii." onClose={()=>{if(!working)onClose();}}>
    <div className="modal-form">
      <label>Plik planu (JSON)<input type="file" accept=".json,application/json" disabled={working} onChange={e=>{void openFile(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/></label>
      {fileName&&<p className="optional">{fileName}</p>}
      {working&&<p role="status"><LoaderCircle size={16} className="spin"/> Sprawdzanie / zapisywanie…</p>}
      {failure&&<p className="form-error" role="alert">{failure}</p>}
      {preview&&<>
        <div className="plan-preview-summary"><strong>{preview.edited} istniejących cykli · {preview.added} nowych</strong><span>Obowiązuje od {dateLabel(preview.effectiveFrom,{day:"numeric",month:"long",year:"numeric"})}. Wcześniejsze wykonania bez zmian.</span></div>
        {preview.skippedChecks.length>0&&<p className="optional">Istniejące kontrole pozostają bez zmian: {preview.skippedChecks.join(", ")}.</p>}
        <div className="plan-preview-list" aria-label="Podgląd zmian">
          {preview.changes.map(row=><details key={row.id}><summary><strong>{row.after.title}</strong><span>{label(row.after)}</span></summary>
            {row.before&&<p><b>Przed:</b> {row.before.title} · {label(row.before)}{row.before.description&&<><br/>{row.before.description}</>}</p>}
            <p><b>Po:</b> {row.after.title} · {label(row.after)}{row.after.description&&<><br/>{row.after.description}</>}</p>
          </details>)}
        </div>
        <button type="button" className="button secondary" disabled={working} onClick={saveBackup}><ArrowDownToLine size={17}/> {backup?"Pobierz ponownie plik cofnięcia":"Pobierz plik cofnięcia zmian"}</button>
        <p className="optional">Zachowaj ten plik prywatnie. W razie potrzeby można go wczytać tutaj, aby przywrócić poprzednie harmonogramy od kolejnego dnia. Nie usuwa wykonań ani historii.</p>
        <label className="plan-confirm"><input type="checkbox" checked={confirmed} disabled={!backup||working} onChange={e=>setConfirmed(e.target.checked)}/> Zapisałem plik cofnięcia i zatwierdzam podgląd.</label>
      </>}
      <div className="modal-actions"><button className="button secondary" type="button" disabled={working} onClick={onClose}>Anuluj</button>{preview&&<button className="button primary" type="button" disabled={!backup||!confirmed||working} onClick={()=>void apply()}>Zastosuj plan TEST</button>}</div>
    </div>
  </Modal>;
}

function TidySetupModal({busy,onClose,onSave}:{busy:boolean;onClose:()=>void;onSave:(startsOn:string)=>Promise<boolean>}){
  const [startsOn,setStartsOn]=useState(today);
  const [failed,setFailed]=useState(false);
  return <Modal title="Ustaw codzienne kontrole porządku" onClose={()=>{if(!busy)onClose();}}>
    <form className="modal-form" onSubmit={async e=>{e.preventDefault();setFailed(false);if(!await onSave(startsOn))setFailed(true);}}>
      <p>Dodamy maksymalnie pięć wspólnych cykli. Każdy obchód ma osobne potwierdzenie i termin.</p>
      <div className="tidy-times">{tidyTimes.map(time=><span key={time}>{time}</span>)}</div>
      <label>Od kiedy?<input type="date" min={today()} value={startsOn} required disabled={busy} onChange={e=>setStartsOn(e.target.value)}/></label>
      <p className="optional">Istniejące kontrole porządku o tych godzinach, również wstrzymane, nie zostaną zmienione. Jeśli połączenie zostanie przerwane, można bezpiecznie ponowić próbę.</p>
      {failed&&<p className="form-error" role="alert">Nie udało się dokończyć ustawiania. Sprawdź listę cykli i spróbuj ponownie; istniejących nie powielimy.</p>}
      <div className="modal-actions"><button className="button secondary" type="button" disabled={busy} onClick={onClose}>Anuluj</button><button className="button primary" disabled={busy||!startsOn||startsOn<today()}> {busy?"Zapisywanie…":"Dodaj brakujące obchody"}</button></div>
    </form>
  </Modal>;
}

function TaskModal({task,selectedDay,members,admin,busy,user,events,onClose,onSave,onStatus,onComplete,onProblem,onDelete}:{task:Task|"new";selectedDay:string;members:User[];admin:boolean;busy:boolean;user:User;events:Event[];onClose:()=>void;onSave:(data:unknown)=>Promise<boolean>;onStatus:(task:Task,status:string)=>Promise<boolean>;onComplete:(task:Task)=>void;onProblem:(task:Task)=>void;onDelete:(task:Task)=>void}) {
  const existing=task!=="new"&&Boolean(task.id),t=task==="new"?null:task;
  const [localError,setLocalError]=useState(""); const [repeat,setRepeat]=useState("once"); const [weekdays,setWeekdays]=useState(127);
  async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setLocalError("");const f=new FormData(e.currentTarget);if(!existing&&repeat!=="once"&&!weekdays){setLocalError("Wybierz przynajmniej jeden dzień tygodnia.");return;}const isTemperature=f.get("temperature")==="on";const checklist={...readChecklist(t?.checklist_meta),required:f.get("isRequired")==="on",section:String(f.get("section")||"").trim(),requiresValue:isTemperature,valueType:isTemperature?"temperature":null};const ok=await onSave({...Object.fromEntries(f),checklist,...(existing?{id:t!.id,version:t!.version}:{recurring:repeat!=="once",weekdays:repeat==="daily"?127:weekdays})});if(!ok)setLocalError("Nie udało się zapisać. Sprawdź komunikat na stronie i spróbuj ponownie.");}
  return <Modal title={existing?admin?"Szczegóły zadania":"Twoje zadanie":"Nowe zadanie"} subtitle={admin&&t?.recurrence_id?"Zmiany dotyczą tylko tego dnia. Harmonogram zmienisz w zakładce Cykliczne.":undefined} onClose={onClose}>{admin?<form onSubmit={save} className="modal-form"><label>Co jest do zrobienia?<input name="title" defaultValue={t?.title||""} placeholder="np. Uzupełnić witrynę z ciastami" required maxLength={150}/></label><label>Dodatkowe wskazówki <span className="optional">opcjonalnie</span><textarea name="description" defaultValue={t?.description||""} placeholder="Co warto wiedzieć przed rozpoczęciem?" maxLength={1500} rows={3}/></label><div className="form-row"><label>{!existing&&repeat!=="once"?"Od kiedy?":"Data"}<input name="day" type="date" defaultValue={t?.day||selectedDay} min={!existing&&repeat!=="once"?today():undefined} readOnly={Boolean(t?.recurrence_id)} required/></label><label>Do której godziny?<input name="time" type="time" defaultValue={t?.time||""}/></label></div><div className="form-row"><label>Etap dnia<select name="category" defaultValue={t?.category||"opening"}>{categories.map(c=><option value={c.id} key={c.id}>{c.small}</option>)}</select></label><label>Priorytet<select name="priority" defaultValue={t?.priority||"normal"}><option value="normal">Zwykły</option><option value="high">Ważne</option></select></label></div>{!existing&&<><label>Powtarzanie<select value={repeat} onChange={e=>setRepeat(e.target.value)}><option value="once">Jednorazowo</option><option value="daily">Codziennie</option><option value="custom">Wybrane dni tygodnia</option></select></label>{repeat==="custom"&&<Weekdays value={weekdays} onChange={setWeekdays}/>}{repeat!=="once"&&<label>Do kiedy? <span className="optional">opcjonalnie</span><input name="endsOn" type="date"/></label>}</>}<label>Kto się tym zajmie?<select name="assigneeId" defaultValue={t?.assignee_id||""}><option value="">Zadanie wspólne · dowolna osoba</option>{members.filter(m=>m.active||m.id===t?.assignee_id).map(m=><option value={m.id} key={m.id} disabled={!m.active}>{m.name}{!m.active?" (nieaktywne konto)":""}</option>)}</select></label><ChecklistOptions meta={readChecklist(t?.checklist_meta)}/>{localError&&<p className="form-error" role="alert">{localError}</p>}<div className="modal-actions">{existing&&<button className="icon-button danger-text" type="button" aria-label="Usuń zadanie" onClick={()=>onDelete(t!)}><Trash2 size={18}/></button>}<button className="button secondary" type="button" onClick={onClose}>Anuluj</button><button className="button primary" disabled={busy}>{busy?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>} {existing?"Zapisz zmiany":"Dodaj zadanie"}</button></div></form>:<div className="task-detail"><h3>{t?.title}</h3><p>{t?.description||"Brak dodatkowych wskazówek."}</p><div className="detail-meta"><span><Clock3 size={15}/>{t?.time||"Bez godziny"}</span><span><Users size={15}/>{t?.assignee_name||"Zadanie wspólne"}</span></div></div>}{existing&&<div className="detail-status"><div><span className={"status-badge "+t!.status}>{t!.status==="done"?<><CheckCheck size={14}/> Wykonane</>:t!.status==="issue"?<><AlertTriangle size={14}/> Zgłoszony problem</>:t!.status==="doing"?<><Clock3 size={14}/> W trakcie</>:<><Circle size={13}/> Do zrobienia</>}</span>{t?.completed_at&&<small>{t.completed_name} · {dateTime(t.completed_at)}</small>}{t?.note&&<p className="detail-note">„{t.note}”</p>}</div>{t!.status!=="done"?<div className="detail-status-actions">{t!.status==="todo"&&<button className="button secondary" disabled={busy} onClick={()=>onStatus(t!,"doing")}>Rozpocznij</button>}{t!.status!=="issue"&&<button className="button secondary problem-detail-button" disabled={busy} onClick={()=>onProblem(t!)}><AlertTriangle size={15}/> Problem</button>}<button className="button primary" disabled={busy} onClick={()=>onComplete(t!)}><Check size={16}/> Wykonane</button></div>:(admin||t!.completed_by===user.id)&&<button className="text-button" disabled={busy} onClick={()=>onStatus(t!,"todo")}>Cofnij wykonanie</button>}</div>}{admin&&existing&&events.some(e=>e.task_id===t!.id)&&<div className="task-event-history"><h4>Historia zadania</h4>{events.filter(e=>e.task_id===t!.id).slice(0,8).map(e=><p key={e.id}><span>{actionLabels[e.action]} · {e.actor_name}</span><small>{dateTime(e.created_at)}</small></p>)}</div>}</Modal>;
}
function MemberModal({member,busy,onClose,onSave}:{member:User|"new";busy:boolean;onClose:()=>void;onSave:(data:unknown)=>Promise<boolean>}) {
  const [error,setError]=useState("");const existing=member!=="new";const owner=existing&&member.role==="admin";
  async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setError("");const f=new FormData(e.currentTarget);const ok=await onSave({...Object.fromEntries(f),...(existing?{id:member.id}:{})});if(!ok)setError("Nie udało się zapisać. Kod może być już zajęty — wybierz inny i spróbuj ponownie.");}
  return <Modal title={existing?"Edytuj konto":"Nowy pracownik"} onClose={onClose}><form className="modal-form" onSubmit={save}><label>Imię i nazwisko<input name="name" defaultValue={existing?member.name:""} required maxLength={80} placeholder="np. Anna Kowalska"/></label><label>{existing?"Nowy kod PIN":"Kod PIN"}{existing&&<span className="optional">zostaw puste, aby zachować obecny</span>}<input name="pin" type="password" inputMode="numeric" autoComplete="new-password" pattern={owner?"[0-9]{6,8}":"[0-9]{3,8}"} minLength={owner?6:3} maxLength={8} required={!existing} placeholder={owner?"6–8 cyfr":"3–8 cyfr, np. 971"}/></label><div className="form-hint"><ShieldCheck size={19}/><p>{owner?"Zmiana kodu wyloguje Cię na wszystkich urządzeniach.":"Przekaż kod tej osobie bezpośrednio. Nie pokazujemy zapisanych kodów — w razie potrzeby ustawisz nowy."}</p></div>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button className="button secondary" type="button" onClick={onClose}>Anuluj</button><button className="button primary" disabled={busy}>{busy?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>} {existing?"Zapisz konto":"Dodaj do zespołu"}</button></div></form></Modal>;
}
function TemperatureModal({task,busy,onClose,onSave}:{task:Task;busy:boolean;onClose:()=>void;onSave:(values:number[])=>Promise<boolean>}){
  const [values,setValues]=useState(["","",""]),[error,setError]=useState("");
  async function save(e:FormEvent){e.preventDefault();setError("");if(values.some(value=>!value.trim()||!Number.isFinite(Number(value.replace(",","."))))){setError("Wpisz trzy temperatury.");return;}if(!await onSave(values.map(value=>Number(value.replace(",",".")))))setError("Nie udało się zapisać odczytów. Spróbuj ponownie.");}
  return <Modal title="Odczyty temperatury" onClose={onClose}><form className="modal-form" onSubmit={save}><p className="completion-task-name">{task.title}</p><fieldset className="temperature-fields"><legend>Temperatury w °C</legend>{temperatureLabels.map((label,index)=><label key={label}>{label}<div className="temperature-input"><input data-autofocus={index===0?true:undefined} type="number" inputMode="decimal" step="any" min={-100} max={100} required value={values[index]} onChange={e=>setValues(previous=>previous.map((value,i)=>i===index?e.target.value:value))}/><span>°C</span></div></label>)}</fieldset>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Anuluj</button><button className="button primary" disabled={busy}>{busy?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>} Zapisz odczyty</button></div></form></Modal>;
}
function ProblemModal({task,busy,onClose,onSave}:{task:Task;busy:boolean;onClose:()=>void;onSave:(note:string)=>Promise<boolean>}){
  const [note,setNote]=useState(""),[error,setError]=useState("");
  async function save(e:FormEvent){e.preventDefault();setError("");if(!note.trim()){setError("Opisz problem.");return;}if(!await onSave(note.trim()))setError("Nie udało się zapisać zgłoszenia. Spróbuj ponownie.");}
  const section=readChecklist(task.checklist_meta)?.section;
  return <Modal title="Zgłoś problem" onClose={onClose}><form className="modal-form" onSubmit={save}><p className="completion-task-name">{section?section+" · ":""}{task.title}</p><label>Co jest nie tak?<textarea data-autofocus required maxLength={1500} rows={4} value={note} onChange={e=>setNote(e.target.value)} placeholder="Opisz, co się stało i czego potrzeba."/></label>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Anuluj</button><button className="button danger" disabled={busy}>{busy?<LoaderCircle size={16} className="spin"/>:<AlertTriangle size={16}/>} Zapisz zgłoszenie</button></div></form></Modal>;
}
function ChecklistOptions({meta}:{meta:ChecklistMeta|null}){return <div className="checklist-options"><label><input type="checkbox" name="isRequired" defaultChecked={meta?.required!==false}/> Zadanie wymagane</label><label><input type="checkbox" name="temperature" defaultChecked={Boolean(meta?.requiresValue)}/> Zapis trzech temperatur</label><label className="checklist-section">Podgrupa <span className="optional">opcjonalnie, np. Bar lub WC</span><input name="section" defaultValue={meta?.section||""} maxLength={80}/></label></div>;}

function Weekdays({value,onChange}:{value:number;onChange:(value:number)=>void}){
  return <fieldset className="weekdays-field"><legend>Dni tygodnia</legend><div className="weekday-presets"><button type="button" className="text-button" onClick={()=>onChange(127)}>Codziennie</button><button type="button" className="text-button" onClick={()=>onChange(62)}>Pon.–pt.</button><button type="button" className="text-button" onClick={()=>onChange(65)}>Weekend</button></div><div className="weekday-buttons">{weekdaysList.map(d=><button key={d.bit} type="button" aria-pressed={Boolean(value&d.bit)} className={value&d.bit?"chosen":""} onClick={()=>onChange(value^d.bit)}>{d.label}</button>)}</div></fieldset>;
}
function RoutineModal({routine,members,busy,onClose,onSave}:{routine:Routine|"new";members:User[];busy:boolean;onClose:()=>void;onSave:(data:unknown)=>Promise<boolean>}){
  const r=routine==="new"?null:routine;
  const [weekdays,setWeekdays]=useState(r?.weekdays??127),[error,setError]=useState("");
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError("");if(!weekdays){setError("Wybierz przynajmniej jeden dzień tygodnia.");return;}
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    if(fields.endsOn&&String(fields.endsOn)<String(fields.startsOn)){setError("Data końcowa nie może być wcześniejsza od początkowej.");return;}
    if(!r&&String(fields.startsOn)<today()){setError("Nowy cykl może zaczynać się najwcześniej dzisiaj.");return;}
    const isTemperature=fields.temperature==="on";const checklist={...readChecklist(r?.checklist_meta),required:fields.isRequired==="on",section:String(fields.section||"").trim(),requiresValue:isTemperature,valueType:isTemperature?"temperature":null};if(!await onSave({...fields,checklist,weekdays,...(r?{id:r.id,version:r.version}:{})}))setError("Nie udało się zapisać cyklu. Odśwież listę i spróbuj ponownie.");
  }
  return <Modal title={r?"Edytuj zadanie cykliczne":"Nowe zadanie cykliczne"} subtitle={r?"Zmiany obowiązują od następnego dnia. Dotychczasowe wykonania zostają w historii.":"Każdy termin ma osobny status wykonania."} onClose={onClose}><form className="modal-form" onSubmit={save}><label>Nazwa zadania<input name="title" defaultValue={r?.title||""} required maxLength={150} placeholder="np. Uruchomić ekspres"/></label><label>Opis <span className="optional">opcjonalnie</span><textarea name="description" defaultValue={r?.description||""} rows={2} maxLength={1500}/></label><Weekdays value={weekdays} onChange={setWeekdays}/><div className="form-row"><label>Od kiedy?<input name="startsOn" type="date" defaultValue={r?.starts_on||today()} min={r?undefined:today()} required/></label><label>Do kiedy? <span className="optional">opcjonalnie</span><input name="endsOn" type="date" defaultValue={r?.ends_on||""}/></label></div><div className="form-row"><label>Etap dnia<select name="category" defaultValue={r?.category||"opening"}>{categories.map(c=><option key={c.id} value={c.id}>{c.small}</option>)}</select></label><label>Godzina <span className="optional">opcjonalnie</span><input name="time" type="time" defaultValue={r?.time||""}/></label></div><div className="form-row"><label>Przypisanie<select name="assigneeId" defaultValue={r?.assignee_id||""}><option value="">Zadanie wspólne</option>{members.filter(m=>m.active||m.id===r?.assignee_id).map(m=><option value={m.id} key={m.id} disabled={!m.active}>{m.name}{!m.active?" (nieaktywne konto)":""}</option>)}</select></label><label>Priorytet<select name="priority" defaultValue={r?.priority||"normal"}><option value="normal">Zwykły</option><option value="high">Ważne</option></select></label></div><ChecklistOptions meta={readChecklist(r?.checklist_meta)}/>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Anuluj</button><button className="button primary" disabled={busy}>{busy?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>} {r?"Zapisz zmiany":"Dodaj cykl"}</button></div></form></Modal>;
}

function RoutineChecklists({routines,query,busy,onEdit,onToggle}:{routines:Routine[];query:string;busy:boolean;onEdit:(routine:Routine)=>void;onToggle:(routine:Routine)=>Promise<boolean>}){
  const [collapsed,setCollapsed]=useState<Record<string,boolean>>({closing:true,weekly_cleaning:true});
  const filtered=routines.filter(r=>!query||[r.title,r.description,readChecklist(r.checklist_meta)?.section||""].join(" ").toLocaleLowerCase("pl").includes(query.toLocaleLowerCase("pl")));
  if(!filtered.length)return <Empty icon={Search} title="Brak pasujących zadań">Zmień wyszukiwanie.</Empty>;
  return <div className="routine-checklists">{categories.map(c=>{
    const group=filtered.filter(r=>r.category===c.id).sort((a,b)=>(readChecklist(a.checklist_meta)?.sortOrder||0)-(readChecklist(b.checklist_meta)?.sortOrder||0));
    if(!group.length)return null;const hidden=!query&&collapsed[c.id];
    return <section className="routine-category" key={c.id}><button className="routine-category-heading" aria-expanded={!hidden} aria-controls={"routine-group-"+c.id} onClick={()=>setCollapsed(previous=>({...previous,[c.id]:!previous[c.id]}))}><span className={"group-icon "+c.color}><c.icon size={18}/></span><h2>{c.name}</h2><span className="count-tag">{group.length}</span><ChevronDown size={17} className={hidden?"collapsed":""}/></button>{!hidden&&<div className="routine-list" id={"routine-group-"+c.id}>{group.map((r,index)=>{const section=readChecklist(r.checklist_meta)?.section;return <Fragment key={r.id}>{section&&section!==readChecklist(group[index-1]?.checklist_meta)?.section&&<h3 className="routine-subsection">{section}</h3>}<article className={"routine-row "+(!r.active?"paused":"")}><div className="routine-content"><div className="routine-title"><h2>{r.title}</h2>{readChecklist(r.checklist_meta)?.required===false&&<span className="optional-badge">Opcjonalne</span>}<span className={"routine-state "+(r.active?"enabled":"")}>{r.ends_on&&r.ends_on<today()?"Zakończone":r.active?"Aktywne":"Wstrzymane"}</span></div><p><span>{scheduleLabel(r.weekdays)}</span>{r.time&&<><i>·</i><span>{r.time}</span></>}<i>·</i><span>{r.assignee_name||"Zadanie wspólne"}</span></p>{r.ends_on&&<small>Do {dateLabel(r.ends_on,{day:"numeric",month:"short",year:"numeric"})}</small>}</div><div className="routine-actions"><button className="button secondary" onClick={()=>onEdit(r)}>Edytuj</button><button className="text-button" disabled={busy} onClick={()=>onToggle(r)}>{r.active?"Wstrzymaj":"Wznów"}</button></div></article></Fragment>;})}</div>}</section>;
  })}</div>;
}


