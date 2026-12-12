import { CYCLES, DEFAULTS, DEFAULT_SUBS } from "../data/defaults.js";
import { safeURL } from "./urls.js";

const builtinDefinitions = new Map(
  Object.values(DEFAULTS)
    .flat()
    .map((definition) => [definition.builtinId, definition]),
);

export function isTaskEditable(task) {
  return builtinDefinitions.get(task.builtinId)?.editable !== false;
}

export function isTaskSkipped(task, reset) {
  return reset > 0 && task.skippedAt === reset;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function normalizeAvailableDays(value) {
  return Array.isArray(value)
    ? [
        ...new Set(
          value.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6),
        ),
      ].sort((a, b) => a - b)
    : [];
}

export function taskAvailability(task, now = new Date(), cycleKey) {
  const days = normalizeAvailableDays(
    task.builtinId
      ? builtinDefinitions.get(task.builtinId)?.availableDays
      : cycleKey === "weekly"
        ? task.availableDays
        : [],
  );
  if (!days.length) return null;
  const today = now.getUTCDay();
  const available = days.includes(today);
  const offset = Math.min(...days.map((day) => (day - today + 7) % 7));
  const next = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + offset,
  );
  const cycle = CYCLES[cycleKey];
  const lastReset = cycle?.last(now);
  const afterReset = !!cycle && next >= cycle.next(lastReset);
  const expired =
    !available &&
    days.length === 1 &&
    afterReset &&
    next - WEEK_MS >= lastReset;
  return {
    available,
    expired,
    afterReset,
    tomorrow: offset === 1,
    label: WEEKDAY_NAMES[(today + offset) % 7],
  };
}

export const PRIORITIES = Object.freeze(["none", "low", "medium", "high"]);

export function normalizePriority(value) {
  return PRIORITIES.includes(value) ? value : "none";
}

const WIKI_S = "https://runescape.wiki/w/Special:Search?search=";

const autoWiki = (name) => WIKI_S + encodeURIComponent(name);

function uid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();

  // getRandomValues also works when randomUUID is unavailable on HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function allocateId(reserved, base = uid()) {
  let id = base;
  for (let suffix = 2; reserved.has(id); suffix++) id = `${base}-${suffix}`;
  reserved.add(id);
  return id;
}

function defaultSubs(builtinId, nextId = uid) {
  return (
    Object.hasOwn(DEFAULT_SUBS, builtinId) ? DEFAULT_SUBS[builtinId] : []
  ).map(([catalogueId, name, note]) => ({
    catalogueId,
    id: nextId(),
    name,
    note: note || "",
  }));
}

function subs(task) {
  return Array.isArray(task.subs) ? task.subs : [];
}

function reservedProfileEntryIds(profile) {
  return new Set([
    ...Object.values(profile.done).flatMap(Object.keys),
    ...[...profile.oneTime, ...profile.oneTimeRecent].map(({ id }) => id),
    ...Object.values(profile.tasks).flatMap((tasks) =>
      tasks.flatMap((task) => [task.id, ...subs(task).map(({ id }) => id)]),
    ),
  ]);
}

function defaultTask(definition, nextId = uid) {
  const task = {
    id: nextId(),
    builtinId: definition.builtinId,
    name: definition.name,
    url: definition.url || "",
    note: definition.note || "",
    wiki:
      definition.wiki !== undefined
        ? definition.wiki
        : autoWiki(definition.name),
    hidden: false,
    subs: defaultSubs(definition.builtinId, nextId),
  };
  task.catalogueBaseline = catalogueSnapshot(task);
  return task;
}

function catalogueSnapshot(task) {
  return {
    name: task.name,
    url: task.url || "",
    note: task.note || "",
    wiki: task.wiki || "",
    subs: subs(task).map(({ catalogueId, name, note }) => ({
      catalogueId,
      name,
      note,
    })),
  };
}

function isChecklistPreset(preset) {
  return (
    preset === "main" ||
    preset === "ironman" ||
    preset === "full" ||
    preset === "blank"
  );
}

function getPresetDefinitions(preset) {
  if (!isChecklistPreset(preset))
    throw new RangeError("Unknown checklist preset.");
  if (preset === "full") return DEFAULTS;

  return Object.fromEntries(
    Object.entries(DEFAULTS).map(([cycle, definitions]) => [
      cycle,
      preset === "blank"
        ? []
        : definitions
            // Missing metadata keeps an activity in both populated presets.
            .filter(
              (definition) => definition.presets?.includes(preset) ?? true,
            ),
    ]),
  );
}

function getPresetTasks(preset, { includeHidden = false } = {}) {
  return Object.fromEntries(
    Object.entries(getPresetDefinitions(preset)).map(([cycle, definitions]) => [
      cycle,
      includeHidden
        ? DEFAULTS[cycle].map((definition) => ({
            ...defaultTask(definition),
            hidden: !definitions.includes(definition),
          }))
        : definitions.map((definition) => defaultTask(definition)),
    ]),
  );
}

function fixUrl(value) {
  const url = value.trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return safeURL(url) ? url : "";
  // A host and port can look like a URL scheme before the port is parsed.
  const hostWithPort = /^(?:[\w-]+(?:\.[\w-]+)+|localhost):\d+(?:[/?#]|$)/i;
  if (/^[a-z][a-z\d+.-]*:/i.test(url) && !hostWithPort.test(url)) return "";
  const candidate = url.startsWith("//") ? "https:" + url : "https://" + url;
  return safeURL(candidate) ? candidate : "";
}

const RECENT_ONE_TIME_LIMIT = 5;

function isComplete(done, id) {
  return Object.hasOwn(done, id) && done[id] === true;
}

function subCount(task, done) {
  return subs(task).filter((subtask) => isComplete(done, subtask.id)).length;
}

function setTaskCompletion(task, done, checked, openShopRuns) {
  for (const subtask of subs(task)) {
    if (checked) done[subtask.id] = true;
    else delete done[subtask.id];
  }
  if (checked) {
    done[task.id] = true;
    openShopRuns?.delete(task.id);
  } else delete done[task.id];
}

function clearTask(task, done) {
  setTaskCompletion(task, done, false);
}

export {
  RECENT_ONE_TIME_LIMIT,
  clearTask,
  setTaskCompletion,
  subCount,
  WIKI_S,
  allocateId,
  autoWiki,
  defaultTask,
  builtinDefinitions,
  catalogueSnapshot,
  fixUrl,
  getPresetDefinitions,
  getPresetTasks,
  isChecklistPreset,
  isComplete,
  reservedProfileEntryIds,
  subs,
  uid,
};
