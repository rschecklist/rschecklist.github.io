import { PROFILE_SCHEMA_VERSION, migrateProfileData } from "./migrations.js";
import { defaultTask, getPresetTasks } from "./tasks.js";
import { DEFAULTS } from "../data/defaults.js";

let checklist;
let activeProfileData;

function createDefaultProfile(preset) {
  const tasks =
    preset === undefined
      ? Object.fromEntries(
          Object.entries(DEFAULTS).map(([cycle, definitions]) => [
            cycle,
            definitions.map((definition) => defaultTask(definition)),
          ]),
        )
      : getPresetTasks(preset, { includeHidden: true });
  const profileData = {
    ...(preset === undefined ? {} : { preset }),
    schemaVersion: PROFILE_SCHEMA_VERSION,
    seenBuiltinIds: [],
    tasks,
    done: {},
    cycle: {},
    showHidden: {},
    streak: {},
    oneTime: [],
    oneTimeRecent: [],
  };
  for (const [cycle, entries] of Object.entries(tasks)) {
    profileData.seenBuiltinIds.push(
      ...entries.map(({ builtinId }) => builtinId),
    );
    profileData.done[cycle] = {};
    profileData.cycle[cycle] = 0;
    profileData.showHidden[cycle] = false;
  }
  if (preset !== undefined)
    profileData.evaluatedBuiltinIds = [...profileData.seenBuiltinIds];
  return profileData;
}

function activateProfile() {
  activeProfileData = checklist.profiles[checklist.current].data;
  return migrateProfileData(activeProfileData);
}

function replaceChecklist(value, beforeReplace) {
  let changed = false;
  for (const profile of Object.values(value.profiles)) {
    if (migrateProfileData(profile.data)) changed = true;
  }
  beforeReplace?.(value);
  checklist = value;
  activeProfileData = value.profiles[value.current].data;
  return changed;
}

function selectProfile(id) {
  checklist.current = id;
  activateProfile();
}

function replaceActiveProfileData(data) {
  migrateProfileData(data);
  checklist.profiles[checklist.current].data = data;
  activeProfileData = data;
}

function restoreProfiles(profiles, preferredId) {
  checklist.profiles = profiles;
  selectProfile(profiles[preferredId] ? preferredId : Object.keys(profiles)[0]);
}

export {
  activeProfileData,
  checklist,
  createDefaultProfile,
  replaceActiveProfileData,
  replaceChecklist,
  restoreProfiles,
  selectProfile,
};
