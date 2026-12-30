// Display-only helpers. The API remains responsible for task dates, access and recurrence.
export type PlanTask = {
  id: string;
  day: string;
  category: string;
  status: string;
  checklist_meta: string | null;
};

const stageIds = ["opening", "production", "day", "tidy", "handover", "closing", "weekly_cleaning"] as const;

export function stagePlan<T extends PlanTask>(tasks: readonly T[], day: string) {
  const relevant = tasks.filter(task => task.day === day);
  // Keep the five known categories in their existing order, including empty main stages.
  const stages = stageIds
    .filter(id => !["handover","production","tidy"].includes(id) || relevant.some(task => task.category === id))
    .map(id => ({ id: String(id), tasks: relevant.filter(task => task.category === id) }));
  // Do not lose a task if a new category appears in the database.
  const other = relevant.filter(task => !stageIds.some(id => task.category === id));
  if (other.length) stages.push({ id: "other", tasks: other });
  return stages;
}

function meta(task: PlanTask): { required?: boolean; section?: string } {
  try {
    const value = JSON.parse(task.checklist_meta || "null");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

export function progressOf(tasks: readonly PlanTask[]) {
  const done = tasks.filter(task => task.status === "done").length;
  const required = tasks.filter(task => meta(task).required !== false);
  return {
    total: tasks.length,
    done,
    remaining: tasks.length - done,
    issues: tasks.filter(task => task.status === "issue").length,
    requiredRemaining: required.filter(task => task.status !== "done").length,
    percent: tasks.length ? Math.round(done / tasks.length * 100) : 0,
  };
}

export function sectionPlan<T extends PlanTask>(tasks: readonly T[], hideDone: boolean) {
  const groups = new Map<string, T[]>();
  for (const task of tasks) {
    if (hideDone && task.status === "done") continue;
    const value = meta(task).section;
    const name = typeof value === "string" && value.trim() ? value.trim() : "Pozostałe";
    const group = groups.get(name);
    if (group) group.push(task);
    else groups.set(name, [task]);
  }
  return Array.from(groups, ([name, tasks]) => ({ name, tasks }));
}


// The counters refer to the full section, not just the current search or hide-done filter.
export function sectionOverview<T extends PlanTask>(tasks: readonly T[], matching: readonly T[], hideDone: boolean) {
  const matchingIds = new Set(matching.map(task => task.id));
  return sectionPlan(tasks, false).flatMap(section => {
    const visible = section.tasks.filter(task => matchingIds.has(task.id) && (!hideDone || task.status !== "done"));
    return visible.length ? [{ name: section.name, tasks: visible, progress: progressOf(section.tasks) }] : [];
  });
}

// Owner preview only: use precisely the same assignment rule as the employee data API.
// The empty selection is the shared list; it is not an employee login.
export function employeePreview<T extends { assignee_id: string | null }, M extends { id: string; role: string; active: number }>(tasks: readonly T[], members: readonly M[], selection: string) {
  const available = members.filter(member => member.role === "employee" && Number(member.active) === 1);
  const memberId = available.some(member => member.id === selection) ? selection : "";
  return { available, memberId, tasks: tasks.filter(task => task.assignee_id === null || (memberId !== "" && task.assignee_id === memberId)) };
}
