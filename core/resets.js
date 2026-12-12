import { checklist, activeProfileData } from "./state.js";
import { CYCLES } from "../data/defaults.js";

function checkResets(now = new Date(), profile = activeProfileData) {
  const resetSections = [];
  for (const [cycle, schedule] of Object.entries(CYCLES)) {
    const lastReset = schedule.last(now);
    if ((profile.cycle[cycle] || 0) < lastReset) {
      profile.done[cycle] = {};
      for (const task of profile.tasks[cycle]) delete task.skippedAt;
      profile.cycle[cycle] = lastReset;
      resetSections.push(schedule.title);
    }
  }
  return resetSections;
}

const UTC_DAY = 864e5;

function vacationPeriods(root = checklist) {
  return Array.isArray(root.vacations) ? root.vacations : [];
}

function vacationActive(now = Date.now(), root = checklist) {
  return vacationPeriods(root).some(
    (period) => period && period.start <= now && now < period.end,
  );
}

function protectedReset(reset, root = checklist) {
  // A reset closes the preceding period. The first vacation day starts at its reset.
  return vacationPeriods(root).some(
    (period) => period && period.start < reset && reset <= period.end,
  );
}

export {
  UTC_DAY,
  checkResets,
  protectedReset,
  vacationActive,
  vacationPeriods,
};
