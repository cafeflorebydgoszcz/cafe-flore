export type TimedTask = {
  day:string; category:string; time:string; status:string; checklist_meta:string|null
};
export type Reminder = {key:string;category:string;time:string;count:number};
export type ReminderState = Record<string,{until:number;sent:boolean}>;

export function warsawClock(now:Date) {
  const values=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{
    timeZone:"Europe/Warsaw",year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23"
  }).formatToParts(now).map(p=>[p.type,p.value]));
  return {day:values.year+"-"+values.month+"-"+values.day,time:values.hour+":"+values.minute};
}
function required(task:TimedTask) {
  try {return JSON.parse(task.checklist_meta||"null")?.required!==false;} catch {return true;}
}
// Each scheduled routine already has one unique occurrence per day. Group only actual pending tasks;
// optional tasks, problems already reported, future dates and unconfigured times are not alarms.
export function reminderPlan(tasks:readonly TimedTask[],now:Date) {
  const {day,time}=warsawClock(now);
  const groups=new Map<string,Reminder>();
  for (const t of tasks) {
    if(t.day!==day||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time)||!["todo","doing"].includes(t.status)||!required(t))continue;
    const key=day+"|"+t.category+"|"+t.time;
    const found=groups.get(key);
    if(found)found.count++;
    else groups.set(key,{key,category:t.category,time:t.time,count:1});
  }
  const sorted=[...groups.values()].sort((a,b)=>a.time.localeCompare(b.time)||a.category.localeCompare(b.category));
  return {day,due:sorted.filter(g=>g.time<=time),next:sorted.find(g=>g.time>time)};
}
export function readyReminders(due:readonly Reminder[],state:ReminderState,now:number) {
  return due.filter(g=>(state[g.key]?.until||0)<=now);
}
export function unsentReminders(due:readonly Reminder[],state:ReminderState,now:number) {
  return readyReminders(due,state,now).filter(g=>!state[g.key]?.sent);
}
export function changeReminderState(state:ReminderState,groups:readonly Reminder[],now:number,action:"snooze"|"sent"):ReminderState {
  const day=warsawClock(new Date(now)).day;
  const next=Object.fromEntries(Object.entries(state).filter(([key])=>key.startsWith(day+"|")));
  for(const g of groups)if(g.key.startsWith(day+"|"))next[g.key]=action==="snooze"?{until:now+10*60*1000,sent:false}:{until:0,sent:true};
  return next;
}
export function parseReminderState(raw:string|null):ReminderState {
  try {
    const value=JSON.parse(raw||"{}");
    if(!value||typeof value!=="object"||Array.isArray(value))return {};
    return Object.fromEntries(Object.entries(value).filter(([key,entry])=>{
      const v=entry as {until?:unknown;sent?:unknown}|null;
      return /^\d{4}-\d{2}-\d{2}\|[^|]+\|\d{2}:\d{2}$/.test(key)&&v&&typeof v.until==="number"&&Number.isFinite(v.until)&&typeof v.sent==="boolean";
    })) as ReminderState;
  }catch{return {};}
}

// Five independent, editable daily cycles avoid changing recurrence identity or database schema.
export const tidyTimes=["11:00","13:00","15:00","17:00","19:00"] as const;
export function tidyPreset(startsOn:string) {
  return tidyTimes.map((time,i)=>({
    title:"Kontrola porządku · "+time,
    description:"Sprawdź salę i stoliki, WC (czystość i wyposażenie), bar i stanowiska oraz widoczne zabrudzenia. Usuń drobne braki, które można szybko uzupełnić. Gdy problemu nie można rozwiązać, zgłoś go zamiast odhaczać kontrolę.",
    category:"tidy",time,priority:"normal",assigneeId:"",weekdays:127,startsOn,endsOn:"",
    checklist:{required:true,section:"Obchody",sortOrder:i+1,sourceId:"flore-tidy-v1-"+time.replace(":",""),requiresValue:false,requiresNoteOnFail:true}
  }));
}
export function tidyWindowOpen(task:TimedTask,now:Date) {
  if(task.category!=="tidy")return true;
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(task.time))return false;
  const local=warsawClock(now);
  if(task.day!==local.day)return task.day<local.day;
  const minute=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3,5));
  return minute(local.time)>=minute(task.time)-10;
}
