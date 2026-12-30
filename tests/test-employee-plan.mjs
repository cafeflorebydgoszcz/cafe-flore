import assert from "node:assert/strict";
import { stagePlan, progressOf, sectionPlan, sectionOverview, employeePreview } from "../frontend/src/lib/employee-plan.ts";
const day = "2026-12-30";
const task = (id, category, status = "todo", section = "", required = true, date = day) => ({
  id, category, status, day: date, checklist_meta: JSON.stringify({ section, required })
});
const tasks = [
  task("a", "opening", "done", "Bar"),
  task("b", "opening", "issue", "Bar"),
  task("c", "day", "todo", "", false),
  task("d", "handover", "doing"),
  task("e", "closing", "todo", "Kuchnia"),
  task("f", "weekly_cleaning", "done"),
  task("g", "future-category"),
  task("h", "opening", "todo", "", true, "2026-12-31"),
];
const stages = stagePlan(tasks, day);
assert.deepEqual(stages.map(s => s.id), ["opening","day","handover","closing","weekly_cleaning","other"]);
assert.deepEqual(stages.flatMap(s => s.tasks.map(t => t.id)).sort(), ["a","b","c","d","e","f","g"]);
assert.deepEqual(stagePlan([], day).map(s => s.id), ["opening","day","closing","weekly_cleaning"]);
assert.deepEqual(progressOf(stages.flatMap(s => s.tasks)), {total:7,done:2,remaining:5,issues:1,requiredRemaining:4,percent:29});
assert.deepEqual(progressOf([]), {total:0,done:0,remaining:0,issues:0,requiredRemaining:0,percent:0});
assert.deepEqual(sectionPlan(stages[0].tasks, true).map(g => [g.name,g.tasks.map(t => t.id)]), [["Bar",["b"]]]);
assert.deepEqual(sectionPlan([tasks[0],tasks[4],tasks[1]], false).map(g => [g.name,g.tasks.map(t => t.id)]), [["Bar",["a","b"]],["Kuchnia",["e"]]]);
assert.equal(progressOf([{...tasks[0],status:"todo",checklist_meta:"invalid"}]).requiredRemaining,1);
assert.equal(sectionPlan([{...tasks[0],checklist_meta:'{"section":5}'}],false)[0].name,"Pozostałe");
assert.deepEqual(stagePlan([task("p","production"),task("t","tidy")],day).map(s=>s.id), ["opening","production","day","tidy","closing","weekly_cleaning"]);
const closing = [
  task("c1","closing","done","Strefa A"),
  task("c2","closing","issue","Strefa A"),
  task("c3","closing","todo","Strefa A",false),
  task("c4","closing","todo","Strefa B"),
  task("c5","closing","done","Strefa C"),
  task("c6","closing","todo",""),
];
const allZones = sectionOverview(closing, closing, false);
assert.deepEqual(allZones.map(z=>z.name),["Strefa A","Strefa B","Strefa C","Pozostałe"]);
assert.deepEqual(allZones.flatMap(z=>z.tasks.map(t=>t.id)),closing.map(t=>t.id));
assert.deepEqual(allZones[0].progress,{total:3,done:1,remaining:2,issues:1,requiredRemaining:1,percent:33});
const hidden = sectionOverview(closing,closing,true);
assert.deepEqual(hidden.flatMap(z=>z.tasks.map(t=>t.id)),["c2","c3","c4","c6"]);
assert.deepEqual(hidden[0].progress,allZones[0].progress);
assert.deepEqual(sectionOverview(closing,[closing[2]],false).map(z=>[z.name,z.tasks.map(t=>t.id),z.progress.total]),[["Strefa A",["c3"],3]]);
assert.deepEqual(sectionOverview(closing,[],false),[]);
assert.deepEqual(sectionOverview(closing,[closing[4]],true),[]);
assert.equal(sectionOverview(closing,[closing[5]],false)[0].name,"Pozostałe");
const team = [{id:"person-a",role:"employee",active:1},{id:"person-b",role:"employee",active:1},{id:"disabled",role:"employee",active:0},{id:"owner",role:"admin",active:1}];
const assignments = [{id:"shared",assignee_id:null},{id:"a",assignee_id:"person-a"},{id:"b",assignee_id:"person-b"},{id:"inactive",assignee_id:"disabled"},{id:"manager",assignee_id:"owner"}];
const shared = employeePreview(assignments,team,"");
assert.deepEqual(shared.available.map(m=>m.id),["person-a","person-b"]);
assert.deepEqual(shared.tasks.map(t=>t.id),["shared"]);
assert.deepEqual(employeePreview(assignments,team,"person-a").tasks.map(t=>t.id),["shared","a"]);
assert.deepEqual(employeePreview(assignments,team,"person-b").tasks.map(t=>t.id),["shared","b"]);
for(const invalid of ["disabled","owner","unknown"]){
  const p = employeePreview(assignments,team,invalid);
  assert.equal(p.memberId,"");
  assert.deepEqual(p.tasks.map(t=>t.id),["shared"]);
}
assert.deepEqual(employeePreview([],[],"person-a").tasks,[]);
console.log("Employee plan and owner read-only preview: all tests passed.");

