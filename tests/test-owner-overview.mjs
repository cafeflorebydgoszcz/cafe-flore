import assert from "node:assert/strict";
import { ownerOverview, warsawClock } from "../frontend/src/lib/owner-overview.ts";
const day="2026-12-30", now="2026-12-30T12:00:00.000Z";
const task=(id,fields={})=>({id,day,status:"todo",category:"opening",time:"09:00",checklist_meta:null,title:id,note:"",completed_name:null,completed_at:null,assignee_name:null,...fields});
const list=[
 task("late"),task("optional",{checklist_meta:'{"required":false}'}),task("done",{status:"done"}),
 task("issue-late",{status:"issue"}),task("issue-optional",{status:"issue",checklist_meta:'{"required":false}',time:"14:00"}),
 task("exact",{time:"13:00"}),task("future",{time:"17:00",category:"closing"}),
 task("untimed",{time:"",category:"day"}),task("in-progress",{status:"doing",category:"production"}),
 task("tidy-completed",{category:"tidy",time:"11:00",status:"done"}),
 task("tidy-future",{category:"tidy",time:"15:00"}),task("other-day",{day:"2026-12-31"}),
 task("unknown-category",{category:"other",time:""}),task("invalid-time",{time:"24:90"})
];
const read=()=>ownerOverview(list,day,now,["opening","production","day","tidy","closing"]);
const d=read();
assert.deepEqual(d.clock,{day,time:"13:00"});
assert.equal(d.total,13);
assert.equal(d.done,2);
assert.equal(d.requiredRemaining,9);
assert.equal(d.overdue,3);
assert.equal(d.issues,2);
assert.equal(d.unscheduled,3);
assert.deepEqual(d.attention.map(x=>x.task.id),["issue-late","issue-optional","in-progress","late"]);
assert.equal(d.attention.filter(x=>x.overdue).length,3);
assert.equal(d.tidy.done,1);
assert.equal(d.tidy.total,2);
assert.deepEqual(d.groups.map(g=>g.id),["opening","production","day","tidy","closing","other"]);
assert.equal(read().attention.length,4); // no mutation or duplication
assert.equal(ownerOverview(list,day,undefined,[]).overdue,0);
assert.equal(ownerOverview(list,day,undefined,[]).attention.length,2);
assert.equal(ownerOverview(list,day,"invalid",[]).clock,null);
assert.equal(ownerOverview(list,day,"2026-12-31T00:00:00Z",[]).overdue,9);
assert.equal(ownerOverview(list,day,"2026-12-29T23:59:00Z",[]).overdue,0);
assert.deepEqual(warsawClock("2026-07-01T22:00:00Z"),{day:"2026-07-02",time:"00:00"});
assert.equal(ownerOverview([],day,now,[]).total,0);
assert.equal(ownerOverview([task("malformed",{checklist_meta:"BAD"})],day,now,[]).overdue,1);
console.log("Owner overview: selected day, server time, DST, attention deduplication, optional and unscheduled tasks, progress and empty states passed.");
