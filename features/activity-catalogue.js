import { vacationActive } from "../core/resets.js";
import {
  activeProfileData,
  checklist,
  replaceChecklist,
} from "../core/state.js";
import {
  announceSave,
  localSaveBlocked,
  persistReplacement,
  withLocalWrite,
} from "../core/storage.js";
import { reconcileStreaks } from "../core/streaks.js";
import {
  allocateId,
  defaultTask,
  reservedProfileEntryIds,
} from "../core/tasks.js";
import { CYCLES, DEFAULTS } from "../data/defaults.js";
import { $, esc } from "../ui/dom.js";
import { recordProfileUndo, snapshotProfiles } from "../ui/tracker-undo.js";

const catalogue = new Map(
  Object.entries(DEFAULTS).flatMap(([cycle, definitions]) =>
    definitions.map((definition) => [
      definition.builtinId,
      { cycle, definition },
    ]),
  ),
);

function activityAction(task, seen) {
  if (task) return task.hidden ? "Unhide" : "Hide";
  return seen ? "Restore" : "Add";
}

function initializeActivityCatalogue({ render, undo }) {
  const dialog = $("activityCatalogue");
  const list = $("activityCatalogueList");
  const search = $("activityCatalogueSearch");
  const section = $("activityCatalogueSection");
  const status = $("activityCatalogueStatus");
  const filter = $("catalogueStatusFilter");
  const error = $("activityCatalogueError");
  const undoButton = $("activityCatalogueUndo");
  const entryDialog = $("dlgE");
  let profileId;
  let saving = false;
  let trackerNeedsRender = false;

  entryDialog.addEventListener("close", () => {
    if (!trackerNeedsRender) return;
    trackerNeedsRender = false;
    render();
  });

  function renderCatalogue() {
    const query = search.value.trim().toLowerCase();
    const cycleFilter = section.value;
    const existing = new Map(
      Object.values(activeProfileData.tasks)
        .flat()
        .map((task) => [task.builtinId, task]),
    );
    const seen = new Set(activeProfileData.seenBuiltinIds);
    const rows = [];
    for (const [id, { cycle, definition }] of catalogue) {
      if (
        (cycleFilter && cycle !== cycleFilter) ||
        !definition.name.toLowerCase().includes(query)
      )
        continue;
      const action = activityAction(existing.get(id), seen.has(id));
      if (filter.value && filter.value !== action) continue;
      const name = esc(definition.name);
      const control = `<button type="button" class="dialog-primary" data-builtin-id="${esc(id)}" aria-label="${action} ${name}">${action}</button>`;
      rows.push(
        `<li><div><strong>${name}</strong><small>${CYCLES[cycle].title}</small></div>${control}</li>`,
      );
    }
    list.innerHTML = rows.join("");
    $("activityCatalogueEmpty").hidden = rows.length > 0;
  }

  function openCatalogue(cycle = "") {
    if (vacationActive() || saving) return;
    profileId = checklist.current;
    search.value = filter.value = "";
    section.value = cycle;
    error.textContent = status.textContent = "";
    undoButton.hidden = true;
    renderCatalogue();
    list.scrollTop = 0;
    $("catalogueTip").hidden = true;
    dialog.showModal();
  }
  $("openActivityCatalogue").onclick = () => openCatalogue();
  search.oninput =
    section.onchange =
    filter.onchange =
      () => {
        renderCatalogue();
        list.scrollTop = 0;
      };
  $("activityCatalogueClose").onclick = () => dialog.close();
  undoButton.onclick = () => {
    if (
      saving ||
      checklist.current !== profileId ||
      localSaveBlocked() ||
      !undo()
    )
      return;
    status.textContent = "Change undone.";
    undoButton.hidden = true;
    renderCatalogue();
    search.focus();
  };
  list.onclick = async (event) => {
    const button = event.target.closest("button[data-builtin-id]");
    if (!button || saving) return;
    const id = button.dataset.builtinId;
    const { cycle, definition } = catalogue.get(id);
    const action = button.textContent;
    saving = true;
    button.disabled = true;
    error.textContent = "";
    try {
      const snapshot = await withLocalWrite(() => {
        if (
          !dialog.open ||
          checklist.current !== profileId ||
          vacationActive() ||
          localSaveBlocked()
        )
          throw new Error(
            "The checklist changed or cannot be saved. Close the catalogue and try again.",
          );
        const value = structuredClone(checklist);
        const target = value.profiles[profileId].data;
        const task = Object.values(target.tasks)
          .flat()
          .find(({ builtinId }) => builtinId === id);
        if (activityAction(task, target.seenBuiltinIds.includes(id)) !== action)
          throw new Error(
            "This activity changed. Review the catalogue and try again.",
          );
        if (task) {
          task.hidden = action === "Hide";
        } else {
          const reserved = reservedProfileEntryIds(target);
          target.tasks[cycle].push(
            defaultTask(definition, () => allocateId(reserved)),
          );
        }
        const before = snapshotProfiles();
        replaceChecklist(value, (prepared) => {
          reconcileStreaks(new Date(), prepared);
          persistReplacement(prepared);
        });
        return before;
      });
      const verb = {
        Add: "Added",
        Restore: "Restored",
        Unhide: "Shown",
        Hide: "Hidden",
      }[action];
      const message = `${verb} ${definition.name}.`;
      recordProfileUndo(message, snapshot);
      if (entryDialog.open) trackerNeedsRender = true;
      else render();
      renderCatalogue();
      status.textContent = message;
      undoButton.hidden = false;
      if (dialog.open && document.activeElement === document.body)
        undoButton.focus();
      announceSave();
    } catch (cause) {
      error.textContent = cause.cause
        ? "Could not save the activity. Your checklist has not changed."
        : cause.message;
      button.disabled = false;
    } finally {
      saving = false;
    }
  };
  return openCatalogue;
}

export { initializeActivityCatalogue };
