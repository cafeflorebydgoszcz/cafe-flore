import { useState } from "react";
import { AlertTriangle, ArrowRight, CheckCheck, ChevronRight, Clock3, ListTodo, Sparkles } from "lucide-react";
import { ownerOverview, type OverviewTask } from "@/lib/owner-overview";

type Category = {id: string; name: string};
type Props<T extends OverviewTask> = {
  tasks: T[];
  selectedDay: string;
  serverNow?: string;
  stale: boolean;
  categories: Category[];
  onOpenTask: (task: T) => void;
  onShowTasks: (category: string) => void;
  onRefresh: () => void;
};
type Filter = "all" | "issues" | "overdue";

export default function OwnerOverview<T extends OverviewTask>({tasks,selectedDay,serverNow,stale,categories,onOpenTask,onShowTasks,onRefresh}:Props<T>) {
  const data = ownerOverview(tasks,selectedDay,serverNow,categories.map(c=>c.id));
  const [filter,setFilter] = useState<Filter>("all");
  const [expanded,setExpanded] = useState(false);
  const attention = data.attention.filter(item => filter === "all" || (filter === "issues" ? item.issue : item.overdue));
  const shown = expanded ? attention : attention.slice(0,6);
  const selectFilter = (value:Filter) => {setFilter(value);setExpanded(false);};
  const categoryName = (id:string) => categories.find(c=>c.id===id)?.name ?? "Inne obowiązki";
  const progressBar = (value:number) => <div className="owner-progress-track" aria-hidden="true"><div style={{width: value+"%"}}/></div>;
  const emptyLabel = filter==="issues" ? "Brak zgłoszonych problemów" : filter==="overdue" ? "Brak zaległych obowiązków" : "Nic nie wymaga teraz Twojej uwagi";
  return <div className="owner-overview">
    <div className={"owner-freshness "+(stale?"stale":"")}>
      <span>{stale?"Dane mogą być nieaktualne. ":""}{data.clock?`Stan na ${data.clock.day===selectedDay?data.clock.time:data.clock.day+" · "+data.clock.time}`:"Nie można ustalić czasu serwera. Ocena terminów niedostępna."}{data.clock?" · czas Warszawy":""}</span>
      <button className="text-button owner-refresh" onClick={onRefresh}>Odśwież</button>
    </div>
    <section className="owner-metrics" aria-label="Podsumowanie dnia">
      <div className="owner-metric owner-metric-primary">
        <div className="owner-metric-label"><CheckCheck size={19}/> Wykonane zadania</div>
        <div className="owner-metric-number">{data.done}<small> / {data.total}</small></div>
        {progressBar(data.percent)}
        <p>{data.total?data.percent+"% wykonanych":"Brak zadań na ten dzień"}</p>
      </div>
      <button className={"owner-metric owner-metric-button "+(filter==="overdue"?"chosen":"")} aria-pressed={filter==="overdue"} onClick={()=>selectFilter(filter==="overdue"?"all":"overdue")}>
        <div className="owner-metric-label"><Clock3 size={19}/> Po terminie</div>
        <div className={"owner-metric-number "+(data.overdue?"owner-warning":"")}>{data.clock?data.overdue:"—"}</div>
        <p>Obowiązkowe, niewykonane</p>
      </button>
      <button className={"owner-metric owner-metric-button "+(filter==="issues"?"chosen":"")} aria-pressed={filter==="issues"} onClick={()=>selectFilter(filter==="issues"?"all":"issues")}>
        <div className="owner-metric-label"><AlertTriangle size={19}/> Zgłoszone problemy</div>
        <div className={"owner-metric-number "+(data.issues?"owner-warning":"")}>{data.issues}</div>
        <p>Otwarte zgłoszenia z wybranego dnia</p>
      </button>
      <button className="owner-metric owner-metric-button" onClick={()=>onShowTasks("tidy")}>
        <div className="owner-metric-label"><Sparkles size={19}/> Kontrola porządku</div>
        <div className="owner-metric-number">{data.tidy.done}<small> / {data.tidy.total}</small></div>
        {progressBar(data.tidy.percent)}
        <p>{data.tidy.total?"Zobacz obchody":"Nie zaplanowano obchodów"}</p>
      </button>
    </section>
    <div className="owner-dashboard-grid">
      <section className="owner-panel" aria-label="Sprawy wymagające uwagi">
        <div className="owner-panel-heading">
          <div><h2>Wymaga Twojej uwagi</h2><p>{data.attention.length? `Pozostało ${data.attention.length} spraw do sprawdzenia` : "Problemy i zaległe obowiązki"}</p></div>
          <span className="owner-count">{attention.length}</span>
        </div>
        <div className="owner-filter-row" aria-label="Filtr spraw">{([["all","Wszystkie"],["issues","Problemy"],["overdue","Po terminie"]] as const).map(([id,label])=><button key={id} className={filter===id?"selected":""} aria-pressed={filter===id} onClick={()=>selectFilter(id)}>{label}</button>)}</div>
        {!shown.length?<div className="owner-empty"><CheckCheck size={25}/><strong>{!data.clock&&filter!=="issues"?"Nie można ocenić terminów":emptyLabel}</strong><p>{!data.clock&&filter!=="issues"?"Odśwież dane, aby pobrać czas serwera.":"Nowe zgłoszenia i zaległości pojawią się tutaj."}</p></div>:<div className="owner-attention-list">
          {shown.map(({task,issue,overdue})=><button key={task.id} className="owner-attention-row" onClick={()=>onOpenTask(task)}>
            <span className="owner-attention-icon">{issue?<AlertTriangle size={18}/>:<Clock3 size={18}/>}</span>
            <span className="owner-attention-copy">
              <span className="owner-attention-tags">{issue&&<span className="owner-pill issue">Problem</span>}{overdue&&<span className="owner-pill late">Po terminie</span>}<span>{categoryName(task.category)}</span>{task.time&&<span>· {task.time}</span>}</span>
              <strong>{task.title}</strong>
              {issue&&task.note&&<span className="owner-note">{task.note}</span>}
              <small>{issue&&task.completed_name?`Zgłosił(a): ${task.completed_name}`:task.assignee_name||"Zadanie wspólne"}</small>
            </span>
            <ChevronRight className="owner-row-arrow" size={18}/>
          </button>)}
        </div>}
        {attention.length>6&&<button className="owner-panel-link" onClick={()=>setExpanded(!expanded)}>{expanded?"Pokaż mniej":`Pokaż wszystkie (${attention.length})`} <ArrowRight size={16}/></button>}
      </section>
      <section className="owner-panel owner-stages" aria-label="Postęp według etapów">
        <div className="owner-panel-heading"><div><h2>Stan kawiarni</h2><p>{data.requiredRemaining} obowiązkowych do wykonania</p></div><ListTodo size={20}/></div>
        {data.groups.length?<div>
          {data.groups.map(group=><button key={group.id} className="owner-stage" onClick={()=>onShowTasks(categories.some(c=>c.id===group.id)?group.id:"all")}>
            <span className="owner-stage-copy">
              <strong>{categoryName(group.id)}</strong>
              {progressBar(group.percent)}
              <span className="owner-stage-meta">{group.overdue>0&&<span className="owner-warning">{group.overdue} po terminie</span>}{group.issues>0&&<span className="owner-warning">{group.issues} problem{group.issues===1?"":group.issues<5?"y":"ów"}</span>}{group.done===group.total&&<span>Ukończone</span>}</span>
            </span>
            <span className="owner-stage-count">{group.done}/{group.total}<ChevronRight size={15}/></span>
          </button>)}
        </div>:<div className="owner-empty"><ListTodo size={25}/><strong>Brak etapów na ten dzień</strong></div>}
        <button className="owner-panel-link" onClick={()=>onShowTasks("all")}>Zobacz wszystkie zadania <ArrowRight size={16}/></button>
      </section>
    </div>
    {data.unscheduled>0&&<div className="owner-footnote"><Clock3 size={16}/> <span>{data.unscheduled} niewykonanych obowiązkowych zadań nie ma przypisanej godziny. W bieżącym dniu nie liczymy ich jako zaległych.</span></div>}
  </div>;
}
