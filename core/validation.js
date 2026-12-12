import {
  allocateId,
  normalizePriority,
  normalizeAvailableDays,
  fixUrl,
  isChecklistPreset,
  isComplete,
  subs,
} from "./tasks.js";
import { CYCLES } from "../data/defaults.js";
import { checkProfileVersion } from "./migrations.js";
import { safeURL } from "./urls.js";

const isRecord = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);
const isValidTimestamp = (value) =>
  Number.isFinite(value) && Math.abs(value) <= 8.63e15;

class InvalidCompletionData extends Error {}
class InvalidCatalogueData extends Error {}

function validateCompletionRecords(done) {
  if (
    !isRecord(done) ||
    Object.values(done).some(
      (record) =>
        !isRecord(record) ||
        Object.values(record).some((value) => typeof value !== "boolean"),
    )
  )
    throw new InvalidCompletionData(
      "Checklist completion records must contain only true or false values.",
    );
}

function reconcileParentCompletion(profile) {
  for (const [cycle, tasks] of Object.entries(profile.tasks)) {
    const done = profile.done[cycle];
    for (const task of tasks) {
      const children = subs(task);
      if (!children.length) continue;
      const complete = children.every(({ id }) => isComplete(done, id));
      if (Object.hasOwn(done, task.id) && done[task.id] !== complete)
        throw new InvalidCompletionData(
          "A task’s saved completion conflicts with its subtasks.",
        );
      // Older or hand-edited saves may omit the parent’s derived flag.
      if (complete) done[task.id] = true;
    }
  }
}

function clearSavedExpansion(data) {
  for (const key of ["collapsed", "autoCol", "oneTimeOpen"]) delete data[key];
  for (const tasks of Object.values(data.tasks || {})) {
    if (!Array.isArray(tasks)) continue;
    for (const task of tasks) {
      if (task && Object.hasOwn(task, "subOpen")) delete task.subOpen;
    }
  }
}

const validId = (id) => typeof id === "string" && !!id.trim();

function validateCatalogueData(profile) {
  if (Object.hasOwn(profile, "preset") && !isChecklistPreset(profile.preset))
    throw new InvalidCatalogueData(
      "The saved character has an unknown starting checklist.",
    );
  if (
    Object.hasOwn(profile, "evaluatedBuiltinIds") &&
    (!Array.isArray(profile.evaluatedBuiltinIds) ||
      !profile.evaluatedBuiltinIds.every(validId))
  )
    throw new InvalidCatalogueData(
      "The saved character has an invalid catalogue history.",
    );
}

function validOneTime(entry) {
  return (
    isRecord(entry) && typeof entry.name === "string" && !!entry.name.trim()
  );
}

function repairCollectionIds(entries, taken = new Set()) {
  const reserved = new Set(taken);
  for (const { id } of entries) if (validId(id)) reserved.add(id);
  let changed = false;
  for (const entry of entries) {
    if (!validId(entry.id) || taken.has(entry.id)) {
      entry.id = allocateId(reserved);
      changed = true;
    }
    taken.add(entry.id);
  }
  return changed;
}

function normalizeProfileCollections(profile) {
  profile.showHidden ||= {};
  profile.streak ||= {};
  profile.oneTime = Array.isArray(profile.oneTime)
    ? profile.oneTime.map((entry) =>
        typeof entry === "string" ? { name: entry } : entry,
      )
    : [];
  profile.oneTimeRecent ??= [];
}

const validStreakCount = (value) => Number.isSafeInteger(value) && value >= 0;
const validStreakDate = (value) => isValidTimestamp(value) && value >= 0;

function cleanStreakSnapshot(value) {
  if (!isRecord(value)) return null;
  const count = (n) => (validStreakCount(n) ? n : 0);
  return {
    n: count(value.n),
    best: Math.max(count(value.n), count(value.best)),
    last: validStreakDate(value.last) ? value.last : 0,
  };
}

function cleanStreak(streak) {
  const result = {};
  for (const cycle of Object.keys(CYCLES)) {
    const value = Object.hasOwn(streak, cycle) ? streak[cycle] : null;
    const snapshot = cleanStreakSnapshot(value);
    if (!snapshot) continue;
    const previous = value.p;
    result[cycle] = {
      ...snapshot,
      p:
        isRecord(previous) &&
        validStreakCount(previous.n) &&
        validStreakCount(previous.best) &&
        validStreakDate(previous.last) &&
        previous.last < snapshot.last
          ? cleanStreakSnapshot(previous)
          : null,
    };
  }
  return result;
}

function cleanTaskIds(profile) {
  const entries = Object.entries(profile.tasks).map(([cycle, tasks]) => [
    profile.done[cycle],
    tasks.flatMap((task) => [task, ...subs(task)]),
  ]);
  const taken = new Set();
  const reserved = new Set();
  for (const [done, items] of entries) {
    const cycleIds = new Set();
    for (const id of Object.keys(done)) reserved.add(id);
    for (const entry of items) {
      const id = Number.isSafeInteger(entry.id) ? String(entry.id) : entry.id;
      if (!validId(id)) continue;
      if (cycleIds.has(id))
        throw new Error("Ambiguous saved task or subtask ID");
      entry.id = id;
      cycleIds.add(id);
      reserved.add(id);
    }
  }
  for (const [done, items] of entries) {
    for (const entry of items) {
      const { id } = entry;
      if (
        !validId(id) ||
        taken.has(id) ||
        Object.hasOwn(Object.prototype, id)
      ) {
        entry.id = allocateId(reserved);
        if (id !== undefined && Object.hasOwn(done, String(id))) {
          if (!validId(id)) throw new Error("Ambiguous saved completion ID");
          done[entry.id] = done[id];
          delete done[id];
        }
      }
      taken.add(entry.id);
    }
  }
  repairCollectionIds([...profile.oneTime, ...profile.oneTimeRecent], taken);
}

// Checks imported lists and fills in anything a hand-edited file left out
function cleanData(profile) {
  if (isRecord(profile)) checkProfileVersion(profile);
  if (
    !isRecord(profile) ||
    !isRecord(profile.tasks) ||
    Object.keys(profile.tasks).some((cycle) => !Object.hasOwn(CYCLES, cycle))
  )
    throw new Error("Invalid saved task lists");
  validateCatalogueData(profile);
  if (
    profile.vaultNotes !== undefined &&
    (!Array.isArray(profile.vaultNotes) ||
      !profile.vaultNotes.every(
        (note) =>
          isRecord(note) &&
          (note.title === undefined || typeof note.title === "string") &&
          (note.html === undefined || typeof note.html === "string"),
      ))
  )
    throw new Error("Invalid saved note");
  if (
    profile.oneTime !== undefined &&
    (!Array.isArray(profile.oneTime) ||
      !profile.oneTime.every((entry) =>
        typeof entry === "string" ? !!entry.trim() : validOneTime(entry),
      ))
  )
    throw new Error("Invalid saved to-do list");
  if (
    profile.oneTimeRecent !== undefined &&
    (!Array.isArray(profile.oneTimeRecent) ||
      !profile.oneTimeRecent.every(validOneTime))
  )
    throw new Error("Invalid recently completed to-dos");
  normalizeProfileCollections(profile);
  profile.showHidden = isRecord(profile.showHidden) ? profile.showHidden : {};
  profile.streak = cleanStreak(isRecord(profile.streak) ? profile.streak : {});
  if (profile.done !== undefined) validateCompletionRecords(profile.done);
  profile.done ??= {};
  profile.cycle = isRecord(profile.cycle) ? profile.cycle : {};
  for (const cycle of Object.keys(CYCLES)) {
    if (!isValidTimestamp(profile.cycle[cycle])) delete profile.cycle[cycle];
    const tasks =
      profile.tasks[cycle] === undefined ? [] : profile.tasks[cycle];
    if (!Array.isArray(tasks)) throw new Error("Invalid saved task list");
    profile.tasks[cycle] = tasks.map((task) => {
      if (!isRecord(task) || typeof task.name !== "string" || !task.name.trim())
        throw new Error("Invalid saved task");
      if (
        !isValidTimestamp(task.skippedAt) ||
        task.skippedAt !== profile.cycle[cycle]
      )
        delete task.skippedAt;
      if (typeof task.builtinId !== "string" || !task.builtinId.trim())
        delete task.builtinId;
      const days = normalizeAvailableDays(task.availableDays);
      if (cycle !== "weekly" || task.builtinId || !days.length)
        delete task.availableDays;
      else task.availableDays = days;
      if (normalizePriority(task.priority) === "none") delete task.priority;
      task.url = fixUrl(String(task.url || ""));
      task.note = String(task.note || "");
      if (task.wiki != null) task.wiki = fixUrl(String(task.wiki));
      if (task.subs !== undefined) {
        if (!Array.isArray(task.subs))
          throw new Error("Invalid saved subtasks");
        task.subs = task.subs.map((subtask) => {
          if (
            !isRecord(subtask) ||
            typeof subtask.name !== "string" ||
            !subtask.name.trim()
          )
            throw new Error("Invalid saved subtask");
          return {
            ...subtask,
            note: String(subtask.note || ""),
          };
        });
      }
      return task;
    });
    profile.done[cycle] ??= {};
  }
  cleanTaskIds(profile);
  reconcileParentCompletion(profile);
  if (profile.vaultNotes) repairCollectionIds(profile.vaultNotes);
  clearSavedExpansion(profile);
  return profile;
}

function cleanChecklist(value) {
  if (
    !isRecord(value) ||
    !isRecord(value.profiles) ||
    typeof value.current !== "string" ||
    !Object.hasOwn(value.profiles, value.current)
  )
    throw new Error("Invalid saved checklist");
  delete value._cloudSync;
  for (const profile of Object.values(value.profiles)) {
    if (!isRecord(profile)) throw new Error("Invalid saved character");
    cleanData(profile.data);
    profile.name = String(profile.name || "Character");
  }
  if (Array.isArray(value.vacations)) {
    value.vacations = value.vacations.filter(
      (period) =>
        isValidTimestamp(period?.start) &&
        isValidTimestamp(period.end) &&
        period.end > period.start,
    );
  }
  return value;
}

function normalizeQuickLinks(root) {
  if (!Array.isArray(root.quickLinks)) {
    root.quickLinks = [
      {
        id: "default-1",
        name: "Grand Exchange Prices",
        url: "https://prices.runescape.wiki/rs",
      },
      { id: "default-4", name: "PvM Encyclopedia", url: "https://pvme.io/" },
    ];
    return;
  }
  root.quickLinks = root.quickLinks.filter(
    (link) =>
      typeof link?.name === "string" &&
      link.name.trim() &&
      typeof link.url === "string" &&
      safeURL(link.url),
  );
  repairCollectionIds(root.quickLinks);
}

export {
  InvalidCatalogueData,
  InvalidCompletionData,
  cleanChecklist,
  cleanData,
  clearSavedExpansion,
  normalizeProfileCollections,
  normalizeQuickLinks,
  repairCollectionIds,
  validateCatalogueData,
};
