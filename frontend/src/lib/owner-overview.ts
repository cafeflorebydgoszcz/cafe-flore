// Display-only projection of the selected day's tasks. The server remains the source of truth.
export type OverviewTask = {
  id: string;
  day: string;
  category: string;
  status: string;
  time: string;
  checklist_meta: string | null;
  title: string;
  note: string;
  completed_name: string | null;
  completed_at: string | null;
  assignee_name: string | null;
};

export function warsawClock(serverNow: string | undefined) {
  if (!serverNow) return null;
  const date = new Date(serverNow);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? "";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

function required(task: OverviewTask) {
  try {
    return JSON.parse(task.checklist_meta || "null")?.required !== false;
  } catch {
    return true;
  }
}
function hasTime(task: OverviewTask) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(task.time);
}
export function ownerOverview<T extends OverviewTask>(
  input: readonly T[], day: string, serverNow: string | undefined, categoryOrder: readonly string[]
) {
  const clock = warsawClock(serverNow);
  const tasks = input.filter(task => task.day === day);
  const overdue = (task: T) => !!clock && task.status !== "done" && required(task)
    && (task.day < clock.day || (task.day === clock.day && hasTime(task) && task.time < clock.time));
  const stats = (items: readonly T[]) => {
    const done = items.filter(task => task.status === "done").length;
    return {
      total: items.length, done, percent: items.length ? Math.round(done / items.length * 100) : 0,
      remaining: items.length - done,
      requiredRemaining: items.filter(task => task.status !== "done" && required(task)).length,
      overdue: items.filter(overdue).length,
      issues: items.filter(task => task.status === "issue").length
    };
  };
  const sortByTime = (a: T, b: T) => (hasTime(a) ? a.time : "99:99").localeCompare(hasTime(b) ? b.time : "99:99") || a.title.localeCompare(b.title, "pl");
  const attention = tasks.filter(task => task.status === "issue" || overdue(task))
    .sort((a, b) => Number(b.status === "issue") - Number(a.status === "issue") || sortByTime(a, b))
    .map(task => ({task, overdue: overdue(task), issue: task.status === "issue"}));
  const groupIds = [...new Set([...categoryOrder, ...tasks.map(task => task.category)])];
  const groups = groupIds.map(id => ({ id, ...stats(tasks.filter(task => task.category === id)) })).filter(group => group.total > 0);
  const tidy = stats(tasks.filter(task => task.category === "tidy"));
  const unscheduled = tasks.filter(task => required(task) && task.status !== "done" && !hasTime(task)).length;
  return {clock, ...stats(tasks), tidy, unscheduled, groups, attention};
}
