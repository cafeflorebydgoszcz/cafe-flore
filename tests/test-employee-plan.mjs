import assert from "node:assert/strict";
import { stagePlan, progressOf, sectionPlan } from "../frontend/src/lib/employee-plan.ts";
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
console.log("Employee plan: all tests passed.");

