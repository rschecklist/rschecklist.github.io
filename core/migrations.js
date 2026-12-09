import {
  allocateId,
  autoWiki,
  defaultTask,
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
import { CYCLES, DEFAULTS, INITIAL_BUILTIN_IDS } from "../data/defaults.js";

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
const profileMigrations = [migrateUnversionedProfile];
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
  if (!usesPreset) return seenChanged;
  const evaluatedIds = [...evaluated];
  const evaluationChanged =
    !Array.isArray(previousEvaluation) ||
    evaluatedIds.length !== previousEvaluation.length ||
    previousEvaluation.some((id, index) => id !== evaluatedIds[index]);
  if (evaluationChanged) profile.evaluatedBuiltinIds = evaluatedIds;
  return seenChanged || evaluationChanged;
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
