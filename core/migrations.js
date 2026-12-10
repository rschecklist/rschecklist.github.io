import {
  allocateId,
  autoWiki,
  defaultTask,
  catalogueSnapshot,
  builtinDefinitions,
  getPresetDefinitions,
  isChecklistPreset,
  subs,
} from "./tasks.js";
import {
  clearSavedExpansion,
  normalizeProfileCollections,
  repairCollectionIds,
  validateCatalogueData,
} from "./validation.js";
import {
  CYCLES,
  DEFAULTS,
  INITIAL_BUILTIN_IDS,
  INITIAL_DEFAULTS,
  INITIAL_DEFAULT_SUBS,
} from "../data/defaults.js";

function migrateUnversionedProfile(profile) {
  clearSavedExpansion(profile);
  normalizeProfileCollections(profile);
  repairCollectionIds([...profile.oneTime, ...profile.oneTimeRecent]);
  profile.cycle ||= {};
  profile.done ||= {};
  for (const cycle of Object.keys(CYCLES)) {
    profile.tasks[cycle] ||= [];
    profile.done[cycle] ||= {};
    for (const task of profile.tasks[cycle]) {
      task.wiki ??= autoWiki(task.name);
      task.subs ??= [];
    }
  }
}

// Each entry upgrades the schema version at its array index to the next one.
const profileMigrations = [migrateUnversionedProfile, syncDefaultTasks];
const PROFILE_SCHEMA_VERSION = profileMigrations.length;

class UnsupportedProfileVersion extends Error {}

function checkProfileVersion(profile) {
  if (profile.schemaVersion > PROFILE_SCHEMA_VERSION)
    throw new UnsupportedProfileVersion(
      "This checklist was saved by a newer version.",
    );
}

function checkChecklistVersion(checklist) {
  for (const profile of Object.values(checklist?.profiles ?? {})) {
    if (profile?.data) checkProfileVersion(profile.data);
  }
}

const initialDefinitions = new Map(
  Object.values(INITIAL_DEFAULTS)
    .flat()
    .map((definition) => [definition.builtinId, definition]),
);

function syncCatalogueTask(task, done, reserved) {
  const definition = builtinDefinitions.get(task.builtinId);
  if (!definition) return false;
  const before = JSON.stringify(task);
  const latest = catalogueSnapshot(defaultTask(definition, () => ""));
  let baseline = task.catalogueBaseline;
  if (
    !baseline ||
    !Array.isArray(baseline.subs) ||
    !baseline.subs.every(
      (child) =>
        child &&
        typeof child.catalogueId === "string" &&
        typeof child.name === "string" &&
        typeof child.note === "string",
    )
  ) {
    const initial = initialDefinitions.get(task.builtinId);
    if (!initial) {
      task.catalogueBaseline = latest;
      return true;
    }
    baseline = {
      name: initial.name,
      url: initial.url || "",
      note: initial.note || "",
      wiki: initial.wiki ?? autoWiki(initial.name),
      subs: (INITIAL_DEFAULT_SUBS[task.builtinId] || []).map(
        ([catalogueId, name, note]) => ({
          catalogueId,
          name,
          note: note || "",
        }),
      ),
    };
    const children = subs(task);
    if (
      children.length === baseline.subs.length &&
      children.every(
        (child, index) =>
          child.name === baseline.subs[index].name &&
          child.note === baseline.subs[index].note,
      )
    ) {
      children.forEach((child, index) => {
        child.catalogueId = baseline.subs[index].catalogueId;
      });
    }
  }
  for (const field of ["name", "url", "note", "wiki"]) {
    if ((task[field] || "") === baseline[field]) task[field] = latest[field];
  }
  const children = subs(task);
  const sameStructure =
    children.length === baseline.subs.length &&
    children.every(
      (child, index) => child.catalogueId === baseline.subs[index].catalogueId,
    );
  const oldById = new Map(
    baseline.subs.map((child) => [child.catalogueId, child]),
  );
  const newById = new Map(
    latest.subs.map((child) => [child.catalogueId, child]),
  );
  const existing = new Map(children.map((child) => [child.catalogueId, child]));
  for (const child of children) {
    const old = oldById.get(child.catalogueId);
    const next = newById.get(child.catalogueId);
    if (!old || !next) continue;
    for (const field of ["name", "note"]) {
      if (child[field] === old[field]) child[field] = next[field];
    }
  }
  if (
    sameStructure &&
    JSON.stringify(baseline.subs) !== JSON.stringify(latest.subs)
  ) {
    const wasDone = done[task.id] === true;
    const next = latest.subs.map(
      (child) =>
        existing.get(child.catalogueId) || {
          ...child,
          id: allocateId(reserved, `catalogue:${task.id}:${child.catalogueId}`),
        },
    );
    for (const child of children) {
      if (newById.has(child.catalogueId)) continue;
      const old = oldById.get(child.catalogueId);
      if (child.name !== old.name || child.note !== old.note) {
        delete child.catalogueId;
        next.push(child);
      } else delete done[child.id];
    }
    task.subs = next;
    if (!children.length && wasDone)
      for (const child of next) done[child.id] = true;
    if (next.length) {
      if (next.every((child) => done[child.id] === true)) done[task.id] = true;
      else delete done[task.id];
    }
  }
  task.catalogueBaseline = latest;
  return JSON.stringify(task) !== before;
}

function syncDefaultTasks(profile) {
  const hasSeenDefaults = Array.isArray(profile.seenBuiltinIds);
  // Profiles from before this field was added already saw the original catalog.
  const seen = new Set(
    hasSeenDefaults
      ? profile.seenBuiltinIds.filter(
          (id) => typeof id === "string" && id.trim(),
        )
      : INITIAL_BUILTIN_IDS,
  );
  const reserved = new Set([
    ...Object.keys(CYCLES).flatMap((cycle) =>
      Object.keys(profile.done[cycle] || {}),
    ),
    ...[...(profile.oneTime || []), ...(profile.oneTimeRecent || [])].map(
      (entry) => entry.id,
    ),
  ]);
  for (const tasks of Object.values(profile.tasks)) {
    for (const task of tasks) {
      if (task.builtinId) seen.add(task.builtinId);
      reserved.add(task.id);
      for (const subtask of subs(task)) reserved.add(subtask.id);
    }
  }
  let catalogueChanged = false;
  for (const [cycle, tasks] of Object.entries(profile.tasks)) {
    for (const task of tasks) {
      if (syncCatalogueTask(task, profile.done[cycle], reserved))
        catalogueChanged = true;
    }
  }
  const preset = profile.preset;
  const usesPreset = isChecklistPreset(preset);
  const eligible = usesPreset ? getPresetDefinitions(preset) : DEFAULTS;
  const previousEvaluation = profile.evaluatedBuiltinIds;
  // Seed older preset profiles from the original catalogue and their saved IDs.
  // Evaluation records an exclusion without marking the activity as deleted.
  const evaluated = new Set(
    usesPreset && Array.isArray(previousEvaluation)
      ? previousEvaluation.filter((id) => typeof id === "string" && id.trim())
      : INITIAL_BUILTIN_IDS,
  );
  if (usesPreset) for (const id of seen) evaluated.add(id);
  for (const [cycle, definitions] of Object.entries(DEFAULTS)) {
    for (const definition of definitions) {
      const { builtinId } = definition;
      if (seen.has(builtinId) || (usesPreset && evaluated.has(builtinId)))
        continue;
      if (usesPreset) evaluated.add(builtinId);
      if (!eligible[cycle].includes(definition)) continue;
      // The same catalogue update must produce the same IDs on each device.
      let index = 0;
      profile.tasks[cycle].push(
        defaultTask(definition, () =>
          allocateId(reserved, `catalogue:${builtinId}:${index++}`),
        ),
      );
      seen.add(builtinId);
    }
  }
  const seenIds = [...seen];
  const seenChanged =
    !hasSeenDefaults ||
    seenIds.length !== profile.seenBuiltinIds.length ||
    profile.seenBuiltinIds.some((id, index) => id !== seenIds[index]);
  if (seenChanged) profile.seenBuiltinIds = seenIds;
  if (!usesPreset) return seenChanged || catalogueChanged;
  const evaluatedIds = [...evaluated];
  const evaluationChanged =
    !Array.isArray(previousEvaluation) ||
    evaluatedIds.length !== previousEvaluation.length ||
    previousEvaluation.some((id, index) => id !== evaluatedIds[index]);
  if (evaluationChanged) profile.evaluatedBuiltinIds = evaluatedIds;
  return seenChanged || evaluationChanged || catalogueChanged;
}

function migrateProfileData(profile) {
  checkProfileVersion(profile);
  validateCatalogueData(profile);
  const storedVersion = profile.schemaVersion;
  let version =
    Number.isInteger(storedVersion) && storedVersion >= 0 ? storedVersion : 0;
  while (version < PROFILE_SCHEMA_VERSION) {
    profileMigrations[version](profile);
    profile.schemaVersion = ++version;
  }
  const defaultsChanged = syncDefaultTasks(profile);
  return version !== storedVersion || defaultsChanged;
}

export {
  PROFILE_SCHEMA_VERSION,
  UnsupportedProfileVersion,
  checkChecklistVersion,
  checkProfileVersion,
  migrateProfileData,
};
