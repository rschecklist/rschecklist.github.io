import { activeProfileData, checklist } from "./state.js";
import { CYCLES } from "../data/defaults.js";
import { isComplete, isTaskSkipped } from "./tasks.js";
import { checkResets, protectedReset, vacationActive } from "./resets.js";

function continuesStreak(cycle, last, current, root) {
  if (!last || last > current) return false;
  let reset = current;
  while (reset > last) {
    const previous = CYCLES[cycle].prev(reset);
    if (previous === last) return true;
    if (!protectedReset(reset, root)) return false;
    reset = previous;
  }
  return reset === last;
}

function requiredTasks(cycle, profile = activeProfileData) {
  return profile.tasks[cycle].filter(
    (task) => !task.hidden && !isTaskSkipped(task, profile.cycle[cycle]),
  );
}

function syncStreak(cycle, profile, root) {
  const currentReset = profile.cycle[cycle];
  if (!currentReset) return false;
  const tasks = requiredTasks(cycle, profile);
  const done = profile.done[cycle];
  const streak = profile.streak[cycle];
  const recorded = streak?.last === currentReset;
  if (recorded && !streak.p) return false;

  const complete =
    tasks.length > 0 && tasks.every((task) => isComplete(done, task.id));
  const allSkipped =
    tasks.length === 0 && profile.tasks[cycle].some((task) => !task.hidden);
  const previous = (recorded ? streak.p : streak) ?? {
    n: 0,
    best: 0,
    last: 0,
  };
  const continuous = continuesStreak(cycle, previous.last, currentReset, root);
  if (complete || (allSkipped && continuous)) {
    const n = complete
      ? Math.min((continuous ? previous.n : 0) + 1, Number.MAX_SAFE_INTEGER)
      : previous.n;
    const best = Math.max(previous.best, n);
    if (recorded && streak.n === n && streak.best === best) return false;
    profile.streak[cycle] = {
      n,
      best,
      last: currentReset,
      p: { n: previous.n, best: previous.best, last: previous.last },
    };
    return true;
  }
  if (recorded) {
    profile.streak[cycle] = { ...previous, p: null };
    return true;
  }
  return false;
}

function reconcileStreaks(now, root = checklist) {
  if (vacationActive(now.getTime(), root)) return false;
  const profile = root.profiles[root.current].data;
  let changed = false;
  for (const cycle of Object.keys(CYCLES))
    if (syncStreak(cycle, profile, root)) changed = true;
  return changed;
}

function reconcileTracker(now = new Date(), root = checklist) {
  const resets = checkResets(now, root.profiles[root.current].data);
  const streakChanged = reconcileStreaks(now, root);
  return resets.length > 0 || streakChanged;
}

function curStreak(cycle) {
  const streak = activeProfileData.streak[cycle];
  return streak &&
    continuesStreak(cycle, streak.last, activeProfileData.cycle[cycle])
    ? streak.n
    : 0;
}

export { curStreak, reconcileStreaks, reconcileTracker, requiredTasks };
