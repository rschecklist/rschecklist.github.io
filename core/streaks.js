import { activeProfileData, checklist } from "./state.js";
import { CYCLES } from "../data/defaults.js";
import { isComplete } from "./tasks.js";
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

function visibleStreakTasks(cycle, profile = activeProfileData) {
  return profile.tasks[cycle].filter((task) => !task.hidden);
}

function syncStreak(cycle, profile, root) {
  const currentReset = profile.cycle[cycle];
  if (!currentReset) return false;
  const visibleTasks = visibleStreakTasks(cycle, profile);
  const done = profile.done[cycle];
  const streak = profile.streak[cycle];
  const complete =
    visibleTasks.length > 0 &&
    visibleTasks.every((task) => isComplete(done, task.id));
  if (complete && streak?.last !== currentReset) {
    const previous = streak ?? { n: 0, best: 0, last: 0 };
    const n = continuesStreak(cycle, previous.last, currentReset, root)
      ? Math.min(previous.n + 1, Number.MAX_SAFE_INTEGER)
      : 1;
    profile.streak[cycle] = {
      n,
      best: Math.max(previous.best, n),
      last: currentReset,
      p: { n: previous.n, best: previous.best, last: previous.last },
    };
    return true;
  }
  if (!complete && streak?.last === currentReset && streak.p) {
    streak.n = streak.p.n;
    streak.best = streak.p.best;
    streak.last = streak.p.last;
    streak.p = null;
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

export { curStreak, reconcileStreaks, reconcileTracker, visibleStreakTasks };
