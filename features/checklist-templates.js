import { CYCLES, DEFAULTS } from "../data/defaults.js";
import { activeProfileData, checklist } from "../core/state.js";
import {
  announceSave,
  firstSetupPending,
  localSaveBlocked,
  restoreChecklist,
  withLocalWrite,
} from "../core/storage.js";
import { vacationActive } from "../core/resets.js";
import {
  allocateId,
  autoWiki,
  defaultTask,
  normalizePriority,
  normalizeAvailableDays,
  reservedProfileEntryIds,
  subs,
} from "../core/tasks.js";
import { safeURL } from "../core/urls.js";
import { $, showNotice } from "../ui/dom.js";
import { clearUndoHistory } from "../ui/tracker-undo.js";
import { renderProfiles } from "./profiles.js";
import { clearTaskSelection, render } from "./tracker.js";
import { closeMenu } from "./navigation.js";

const cycles = Object.keys(CYCLES);
const maxBytes = 256 * 1024;
const builtins = new Map(
  Object.values(DEFAULTS)
    .flat()
    .map((definition) => [definition.builtinId, definition]),
);
let template;
let busy = false;
let sourceProfile;

function text(value, limit) {
  if (typeof value !== "string" || !value.trim() || value.length > limit)
    throw new Error("Invalid checklist name or activity text.");
  return value.trim();
}

function validate(raw) {
  if (new TextEncoder().encode(raw).length > maxBytes)
    throw new Error("Checklist file is too large.");
  const value = JSON.parse(raw);
  if (
    value?.type !== "rschecklist-template" ||
    value.version !== 1 ||
    !Array.isArray(value.activities) ||
    !value.activities.length ||
    value.activities.length > 500
  )
    throw new Error("Unsupported or invalid checklist template.");
  const ids = new Set();
  return {
    type: value.type,
    version: 1,
    name: text(value.name, 100),
    activities: value.activities.map((entry) => {
      if (
        !entry ||
        !cycles.includes(entry.cycle) ||
        !Array.isArray(entry.subs) ||
        entry.subs.length > 100
      )
        throw new Error("Invalid activity in checklist.");
      const builtinId = builtins.has(entry.builtinId)
        ? entry.builtinId
        : undefined;
      if (builtinId && ids.has(builtinId))
        throw new Error("Duplicate built-in activity in checklist.");
      if (builtinId) ids.add(builtinId);
      const days = builtinId ? [] : normalizeAvailableDays(entry.availableDays);
      if (
        !builtinId &&
        entry.availableDays !== undefined &&
        (!Array.isArray(entry.availableDays) ||
          !days.length ||
          entry.availableDays.some((day) => !days.includes(day)))
      )
        throw new Error("Invalid activity availability.");
      return {
        ...(entry.cycle === "weekly" && days.length
          ? { availableDays: days }
          : {}),
        cycle: entry.cycle,
        builtinId,
        name: text(entry.name, 250),
        priority: normalizePriority(entry.priority),
        subs: entry.subs.map((name) => text(name, 250)),
      };
    }),
  };
}

function exportTemplate() {
  if (sourceProfile !== activeProfileData)
    throw new Error("Character changed. Reopen Share checklist.");
  const activities = cycles
    .filter((cycle) => $("share-" + cycle).checked)
    .flatMap((cycle) =>
      activeProfileData.tasks[cycle]
        .filter(
          (task) =>
            !task.hidden && (task.builtinId || $("shareCustom").checked),
        )
        .map((task) => ({
          cycle,
          builtinId: task.builtinId,
          name: task.name,
          priority: normalizePriority(task.priority),
          ...(cycle === "weekly" &&
          !task.builtinId &&
          task.availableDays?.length
            ? { availableDays: task.availableDays }
            : {}),
          subs: subs(task).map(({ name }) => name),
        })),
    );
  const value = {
    type: "rschecklist-template",
    version: 1,
    name: $("shareName").value,
    activities,
  };
  return JSON.stringify(validate(JSON.stringify(value)));
}

function updateShare() {
  let count = 0;
  for (const cycle of cycles) {
    const n = activeProfileData.tasks[cycle].filter(
      (task) => !task.hidden && (task.builtinId || $("shareCustom").checked),
    ).length;
    $("share-count-" + cycle).textContent = n;
    if ($("share-" + cycle).checked) count += n;
  }
  $("shareCount").textContent = `${count} activities selected`;
  $("shareFile").disabled = !count || !$("shareName").value.trim();
}

function openShare() {
  closeMenu();
  $("templateMenu").open = false;
  sourceProfile = activeProfileData;
  $("shareName").value = "My checklist";
  for (const cycle of cycles) $("share-" + cycle).checked = true;
  $("shareCustom").checked = true;
  $("shareError").textContent = "";
  updateShare();
  $("shareDialog").showModal();
}

function download() {
  const url = URL.createObjectURL(
    new Blob([exportTemplate()], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  const filename = $("shareName")
    .value.trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  a.download = `rschecklist-${filename || "template"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function plan(profile, value) {
  const existing = Object.values(profile.tasks).flat();
  const known = new Map(
    existing
      .filter((task) => task.builtinId)
      .map((task) => [task.builtinId, task]),
  );
  const custom = new Map();
  for (const cycle of cycles) {
    for (const task of profile.tasks[cycle]) {
      if (task.builtinId) continue;
      const key = `${cycle}:${task.name.trim().toLowerCase()}`;
      if (!custom.has(key) || !task.hidden) custom.set(key, task);
    }
  }
  const reserved = reservedProfileEntryIds(profile);
  let added = 0,
    shown = 0,
    skipped = 0;
  for (const entry of value.activities) {
    const { cycle, builtinId, name, priority } = entry;
    const key = `${cycle}:${name.toLowerCase()}`;
    const match = builtinId ? known.get(builtinId) : custom.get(key);
    if (match?.hidden) {
      match.hidden = false;
      shown++;
      continue;
    }
    if (match || (builtinId && profile.seenBuiltinIds.includes(builtinId))) {
      skipped++;
      continue;
    }
    if (builtinId) profile.seenBuiltinIds.push(builtinId);
    const definition = builtins.get(builtinId);
    const task = {
      id: allocateId(reserved),
      ...(builtinId
        ? {
            builtinId,
            catalogueBaseline: defaultTask(definition).catalogueBaseline,
          }
        : {}),
      name,
      url: safeURL(definition?.url || ""),
      wiki:
        definition?.wiki === ""
          ? ""
          : safeURL(definition?.wiki || autoWiki(name)),
      note: "",
      hidden: false,
      ...(priority === "none" ? {} : { priority }),
      ...(cycle === "weekly" && !builtinId && entry.availableDays?.length
        ? { availableDays: entry.availableDays }
        : {}),
      subs: entry.subs.map((subtaskName) => ({
        id: allocateId(reserved),
        name: subtaskName,
        note: "",
      })),
    };
    profile.tasks[cycle].push(task);
    if (builtinId) known.set(builtinId, task);
    else custom.set(key, task);
    added++;
  }
  return { added, shown, skipped };
}

function selectedTemplate() {
  return {
    ...template,
    activities: template.activities.filter(
      (_, index) =>
        $("importActivities").querySelector(`[data-index="${index}"]`).checked,
    ),
  };
}

function preview() {
  $("importSummary").textContent = "";
  $("importCommit").disabled = true;
  if (!template) return;
  const value = selectedTemplate();
  const result = plan(structuredClone(activeProfileData), value);
  $("importSummary").textContent =
    result.added || result.shown
      ? `${result.added} new · ${result.shown} hidden activities to show · ${result.skipped} existing or deleted activities skipped`
      : value.activities.length
        ? `No new activities to import. ${result.skipped} existing or deleted activities skipped.`
        : "No activities selected.";
  $("importCommit").disabled =
    busy ||
    sourceProfile !== activeProfileData ||
    !(result.added || result.shown) ||
    firstSetupPending ||
    vacationActive() ||
    localSaveBlocked();
}

function displayTemplate(value) {
  template = value;
  $("importTemplateName").textContent = value.name;
  $("importCounts").textContent = cycles
    .map(
      (cycle) =>
        `${CYCLES[cycle].title}: ${value.activities.filter((entry) => entry.cycle === cycle).length}`,
    )
    .join(" · ");
  $("importActivities").replaceChildren(
    ...value.activities.map((entry, index) => {
      const li = document.createElement("li");
      const label = document.createElement("label");
      label.className = "template-option";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = true;
      input.dataset.index = index;
      label.append(
        input,
        document.createTextNode(`${CYCLES[entry.cycle].title} — ${entry.name}`),
      );
      li.append(label);
      return li;
    }),
  );
  $("importPreview").hidden = false;
  preview();
}

function openImport() {
  closeMenu();
  $("templateMenu").open = false;
  template = undefined;
  $("importFile").value = "";
  $("importFileName").textContent = "No file selected";
  $("importError").textContent = "";
  $("importPreview").hidden = true;
  $("importCharacter").textContent = checklist.profiles[checklist.current].name;
  sourceProfile = activeProfileData;
  preview();
  $("importDialog").showModal();
}

async function commit() {
  if (busy || !template || $("importCommit").disabled) return;
  busy = true;
  $("importDialog").setAttribute("data-busy", "");
  $("importCommit").disabled = true;
  $("importClose").disabled = true;
  $("importBrowse").disabled = true;
  const source = template;
  const value = selectedTemplate();
  for (const input of $("importActivities").querySelectorAll("input"))
    input.disabled = true;
  try {
    await withLocalWrite(() => {
      if (
        !$("importDialog").open ||
        template !== source ||
        sourceProfile !== activeProfileData ||
        firstSetupPending ||
        vacationActive() ||
        localSaveBlocked()
      )
        throw new Error(
          "Checklist changed or saving is unavailable. Close this dialog and try again.",
        );
      const next = structuredClone(checklist);
      const result = plan(next.profiles[next.current].data, value);
      if (!(result.added || result.shown))
        throw new Error("No new activities to import.");
      restoreChecklist(next);
    });
    clearUndoHistory();
    clearTaskSelection();
    announceSave();
    renderProfiles();
    render();
    $("importDialog").close();
    showNotice("Checklist imported.");
  } catch (error) {
    $("importError").textContent = error.message;
  } finally {
    busy = false;
    $("importDialog").removeAttribute("data-busy");
    $("importClose").disabled = false;
    $("importBrowse").disabled = false;
    for (const input of $("importActivities").querySelectorAll("input"))
      input.disabled = false;
    preview();
  }
}

export function initializeChecklistTemplates() {
  $("shareChecklist").onclick = openShare;
  $("importChecklist").onclick = () => openImport();
  $("shareDialog").oninput = updateShare;
  $("shareClose").onclick = () => $("shareDialog").close();
  $("importClose").onclick = () => {
    if (!busy) $("importDialog").close();
  };
  $("shareFile").onclick = () => {
    try {
      download();
    } catch (error) {
      $("shareError").textContent = error.message;
    }
  };
  $("importBrowse").onclick = () => {
    if (!busy) $("importFile").click();
  };
  $("importFile").onchange = async () => {
    const file = $("importFile").files[0];
    if (!file || busy) return;
    $("importFileName").textContent = file.name;
    $("importError").textContent = "";
    template = undefined;
    $("importPreview").hidden = true;
    preview();
    try {
      if (file.size > maxBytes) throw new Error("Checklist file is too large.");
      const value = validate(await file.text());
      if ($("importDialog").open && $("importFile").files[0] === file)
        displayTemplate(value);
    } catch (error) {
      if ($("importDialog").open && $("importFile").files[0] === file)
        $("importError").textContent = error.message;
    }
  };
  $("importActivities").onchange = preview;
  $("importCommit").onclick = commit;
  $("importDialog").addEventListener("cancel", (event) => {
    if (busy) event.preventDefault();
  });
  $("importDialog").addEventListener("close", () => {
    if (!$("importDialog").open) template = undefined;
  });
}
