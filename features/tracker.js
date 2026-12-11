import { checkResets, vacationActive } from "../core/resets.js";
import { formatDuration, resetDateFormat } from "../ui/dates.js";
import { getTrackerView } from "../ui/tracker-view.js";
import {
  clearUndo,
  hasBulkUndo,
  recordBulkUndo,
  recordOneTimeUndo,
  recordProfileUndo,
  snapshotProfiles,
  takeUndo,
} from "../ui/tracker-undo.js";
import {
  notify,
  remindBeforeReset,
  remindAvailability,
} from "./notifications.js";
import { initializeActivityCatalogue } from "./activity-catalogue.js";
import {
  restoreProfiles,
  checklist,
  activeProfileData,
} from "../core/state.js";
import { automaticSaveBlocked, save, saveTracker } from "../core/storage.js";
import {
  curStreak,
  reconcileStreaks,
  visibleStreakTasks,
} from "../core/streaks.js";
import {
  PRIORITIES,
  normalizePriority,
  normalizeAvailableDays,
  RECENT_ONE_TIME_LIMIT,
  WIKI_S,
  autoWiki,
  builtinDefinitions,
  defaultTask,
  clearTask,
  fixUrl,
  isComplete,
  isTaskEditable,
  taskAvailability,
  setTaskCompletion,
  subCount,
  subs,
  uid,
} from "../core/tasks.js";
import { CYCLES, WARN_MS } from "../data/defaults.js";
import {
  clearSearch,
  personalView,
  quickOpen,
  priorityFilter,
  prioritySort,
  setPriorityFilter,
  setPrioritySort,
  resetTrackerFilters,
  setHideCompleted,
  trackerSearchQuery,
  syncWorkspaceViews,
  syncSidebar,
} from "./navigation.js";
import { renderProfiles } from "./profiles.js";
import { syncView } from "./settings.js";
import { syncQuickActions } from "./shortcuts.js";
import {
  $,
  BOOK,
  EYE,
  EYEOFF,
  ICO,
  PEN,
  TRASH,
  UI_ICONS,
  esc,
  askConfirm,
} from "../ui/dom.js";

let recurringTaskDrag;
let openCatalogue;
let completionCycle;
let lastCompletedTask = null;
let editingCycle;
const selectedTasks = new Set();

function clearTaskSelection() {
  selectedTasks.clear();
}

function activeTrackerView() {
  return getTrackerView(checklist.current);
}

function wikiBtn(t) {
  if (!t.wiki) return `<span class="a wk ph" aria-hidden="true">${BOOK}</span>`;
  const tt =
    t.wiki.indexOf(WIKI_S) === 0 ? "Search the RS Wiki" : "Open wiki page";
  return `<a class="a wk" href="${esc(t.wiki)}" target="_blank" rel="noopener" title="${tt}" aria-label="${tt}: ${esc(t.name)}">${BOOK}</a>`;
}

const priorityLabel = (value) => value.charAt(0).toUpperCase() + value.slice(1);

const rankOf = (k, t) =>
  checklist.doneLast !== false && isComplete(activeProfileData.done[k], t.id)
    ? 1
    : 0;

function setParent(task, done, checked) {
  setTaskCompletion(task, done, checked, activeTrackerView().openShopRuns);
}

function celebrate(sec) {
  if (
    checklist.celebrations === false ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  sec.querySelector(":scope > .celebration")?.remove();
  sec.classList.add("pop");
  const burst = document.createElement("div");
  burst.className = "celebration";
  burst.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 28; i++) {
    const piece = document.createElement("i"),
      angle = (Math.PI * 2 * i) / 28,
      dist = 35 + Math.random() * 90;
    piece.style.setProperty("--dx", Math.cos(angle) * dist + "px");
    piece.style.setProperty("--dy", Math.sin(angle) * dist - 25 + "px");
    piece.style.setProperty("--spin", Math.random() * 720 - 360 + "deg");
    piece.style.setProperty(
      "--piece",
      ["var(--accent)", "var(--ok)", "#ffd166", "#ffffff"][i % 4],
    );
    burst.appendChild(piece);
  }
  sec.appendChild(burst);
  setTimeout(() => {
    if (burst.parentNode === sec) sec.classList.remove("pop");
    burst.remove();
  }, 950);
}

let mobileTouch;

function canSwipe() {
  return (
    mobileTouch.matches &&
    navigator.maxTouchPoints > 0 &&
    checklist.swipeActions !== false
  );
}

function bindSwipe(li, onRight) {
  let start = null;
  const clear = () => {
    start = null;
    li.classList.remove("swipe-right");
    li.style.removeProperty("--swipe-x");
  };
  li.addEventListener(
    "touchstart",
    (e) => {
      clear();
      if (
        !canSwipe() ||
        document.body.classList.contains("edit") ||
        e.touches.length !== 1 ||
        e.target.closest("button,input,a,.info")
      )
        return;
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, id: t.identifier, locked: false };
    },
    { passive: true },
  );
  li.addEventListener(
    "touchmove",
    (e) => {
      if (!start) return;
      if (!canSwipe() || e.touches.length !== 1) {
        clear();
        return;
      }
      const t = e.touches[0],
        dx = t.clientX - start.x,
        dy = t.clientY - start.y;
      if (!start.locked) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
          clear();
          return;
        }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        start.locked = true;
      }
      if (dx < 0) {
        clear();
        return;
      }
      if (e.cancelable) e.preventDefault();
      li.classList.toggle("swipe-right", dx > 0);
      li.style.setProperty("--swipe-x", Math.min(75, dx) + "px");
    },
    { passive: false },
  );
  li.addEventListener("touchcancel", clear, { passive: true });
  li.addEventListener(
    "touchend",
    (e) => {
      if (!start) return;
      const touch = Array.from(e.changedTouches).find(
        (changedTouch) => changedTouch.identifier === start.id,
      );
      const dx = touch ? touch.clientX - start.x : 0,
        dy = touch ? touch.clientY - start.y : 0;
      const valid =
        start.locked && Math.abs(dx) >= 65 && Math.abs(dx) > Math.abs(dy) * 1.5;
      clear();
      if (
        !valid ||
        dx < 0 ||
        !canSwipe() ||
        document.body.classList.contains("edit")
      )
        return;
      if (e.cancelable) e.preventDefault();
      if (onRight()) {
        try {
          navigator.vibrate?.(18);
        } catch {}
      }
    },
    { passive: false },
  );
}

let oneTimeEditor;

function applyOneTimeChange(message, change) {
  const snapshot = snapshotProfiles();
  $("toast").classList.remove("show");
  change();
  save();
  render();
  recordOneTimeUndo(snapshot, message);
}

function openOneTimeEditor(entry = null) {
  const field = $("oneTimeName");
  oneTimeEditor = { entries: activeProfileData.oneTime, entry };
  $("oneTimeDialogTitle").textContent = entry ? "Edit to-do" : "Add to-do";
  $("oneTimeSave").textContent = entry ? "Save to-do" : "Add to-do";
  field.value = entry?.name || "";
  $("oneTimeDialog").showModal();
  field.select();
}

function removeOneTime(entry, completed) {
  const index = activeProfileData.oneTime.indexOf(entry);
  if (index < 0) return;
  const list = $("oneTimeList"),
    panel = $("oneTime");
  const position = Array.from(list.children).findIndex(
    (row) => row.dataset.taskId === entry.id,
  );
  applyOneTimeChange(
    `${completed ? "Completed" : "Deleted"} “${entry.name}”`,
    () => {
      selectedTasks.delete(entry.id);
      activeProfileData.oneTime.splice(index, 1);
      if (completed) {
        activeProfileData.oneTimeRecent.unshift(entry);
        activeProfileData.oneTimeRecent.splice(RECENT_ONE_TIME_LIMIT);
      }
    },
  );
  if (completed) celebrate(panel.hidden ? $("searchStatus") : panel);
  const next = list.children[Math.min(position, list.children.length - 1)];
  (
    next?.querySelector(completed ? 'input[type="checkbox"]' : ".del") ||
    (trackerSearchQuery ? $("searchReset") : $("oneTimeAdd"))
  ).focus({ preventScroll: true });
}

function restoreOneTime(entry) {
  const index = activeProfileData.oneTimeRecent.indexOf(entry);
  if (index < 0) return;
  applyOneTimeChange(`Reopened “${entry.name}”`, () => {
    activeProfileData.oneTimeRecent.splice(index, 1);
    activeProfileData.oneTime.unshift(entry);
  });
  $("oneTimeList").querySelector("input.dc")?.focus();
}

function renderOneTimeRecent(hidden) {
  const recent = $("oneTimeRecent"),
    list = $("oneTimeRecentList");
  recent.hidden = hidden || !activeProfileData.oneTimeRecent.length;
  list.replaceChildren();
  if (recent.hidden) return;
  for (const entry of activeProfileData.oneTimeRecent) {
    const row = document.createElement("li"),
      label = document.createElement("label");
    const checkbox = document.createElement("input"),
      name = document.createElement("span");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.setAttribute("aria-label", entry.name + " (uncheck to reopen)");
    checkbox.onchange = () => {
      if (!checkbox.checked) restoreOneTime(entry);
    };
    name.textContent = entry.name;
    label.append(checkbox, name);
    row.append(label);
    list.append(row);
  }
}

function oneTimeGrip(entry, entries, list, row) {
  const grip = document.createElement("button");
  grip.type = "button";
  grip.className = "one-time-grip";
  grip.textContent = "⠿";
  grip.setAttribute(
    "aria-label",
    "Reorder " + entry.name + ". Alt plus Up or Down.",
  );
  grip.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown");
  const move = (destination) => {
    const from = entries.indexOf(entry);
    if (
      entries !== activeProfileData.oneTime ||
      trackerSearchQuery ||
      from < 0 ||
      destination < 0 ||
      destination >= entries.length ||
      destination === from
    )
      return;
    applyOneTimeChange(
      "Moved “" + entry.name + "” to position " + (destination + 1),
      () => {
        entries.splice(from, 1);
        entries.splice(destination, 0, entry);
      },
    );
    list.children[destination]
      ?.querySelector(".one-time-grip")
      ?.focus({ preventScroll: true });
  };
  grip.onkeydown = (e) => {
    if (!e.altKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    move(entries.indexOf(entry) + (e.key === "ArrowUp" ? -1 : 1));
  };
  let drag;
  grip.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    e.preventDefault();
    grip.focus({ preventScroll: true });
    grip.setPointerCapture(e.pointerId);
    const from = entries.indexOf(entry);
    drag = { id: e.pointerId, from, to: from };
    row.classList.add("dragging");
  };
  grip.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (e.clientY < 48) window.scrollBy(0, -16);
    else if (e.clientY > document.documentElement.clientHeight - 48)
      window.scrollBy(0, 16);
    drag.to = markReorderTarget([...list.children], drag.from, e);
  };
  const stop = (e, cancel = false) => {
    if (drag?.id !== e.pointerId) return;
    const destination = drag.to;
    drag = null;
    if (grip.hasPointerCapture(e.pointerId))
      grip.releasePointerCapture(e.pointerId);
    row.classList.remove("dragging");
    list
      .querySelectorAll("[data-drop-side]")
      .forEach((item) => delete item.dataset.dropSide);
    if (!cancel) move(destination);
  };
  grip.onpointerup = (e) => stop(e);
  grip.onpointercancel = grip.onlostpointercapture = (e) => stop(e, true);
  return grip;
}

function renderOneTime(query, editMode) {
  const panel = $("oneTime"),
    list = $("oneTimeList");
  const entries = activeProfileData.oneTime;
  const canReorder = entries.length > 1 && !query;
  const rows = [];
  entries.forEach((entry) => {
    const { id, name } = entry;
    if (query && !name.toLowerCase().includes(query)) return;
    const row = document.createElement("li"),
      checkbox = document.createElement("input");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "a del";
    remove.setAttribute("data-destructive", "");
    remove.title = "Delete entry";
    remove.setAttribute("aria-label", "Delete " + name);
    remove.innerHTML = TRASH;
    remove.onclick = () => removeOneTime(entry, false);
    const grip = canReorder ? [oneTimeGrip(entry, entries, list, row)] : [];
    row.dataset.taskId = id;
    checkbox.type = "checkbox";
    if (editMode) {
      checkbox.className = "sc";
      checkbox.checked = selectedTasks.has(id);
      checkbox.setAttribute("aria-label", "Select " + name);
      row.classList.toggle("sel", checkbox.checked);
      checkbox.onchange = () => {
        if (checkbox.checked) selectedTasks.add(id);
        else selectedTasks.delete(id);
        row.classList.toggle("sel", checkbox.checked);
        updateBulk();
      };
      const title = document.createElement("span"),
        edit = document.createElement("button");
      title.className = "n";
      title.textContent = name;
      edit.type = "button";
      edit.className = "a ed en";
      edit.setAttribute("aria-label", "Edit " + name);
      edit.innerHTML = PEN + '<span class="entry-action-label">Edit</span>';
      edit.onclick = () => openOneTimeEditor(entry);
      row.append(checkbox, title, edit, ...grip, remove);
      rows.push(row);
      return;
    }
    checkbox.className = "dc";
    checkbox.id = "one-time-check-" + rows.length;
    checkbox.setAttribute("aria-label", "Complete " + name);
    checkbox.onchange = () => {
      if (checkbox.checked) removeOneTime(entry, true);
    };
    row.onclick = (event) => {
      if (!event.target.closest("input,label,button")) checkbox.click();
    };
    const label = document.createElement("label");
    label.className = "task-name-toggle";
    label.htmlFor = checkbox.id;
    label.textContent = name;
    const title = document.createElement("span"),
      text = document.createElement("b");
    title.className = "n";
    text.append(label);
    title.append(text);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "a";
    edit.innerHTML = PEN;
    edit.setAttribute("aria-label", "Edit " + name);
    edit.onclick = () => openOneTimeEditor(entry);
    row.append(checkbox, title, ...grip, edit, remove);
    rows.push(row);
  });
  list.replaceChildren(...rows);
  panel.hidden = !!query && !rows.length;
  const empty = $("oneTimeEmpty"),
    add = $("oneTimeAdd");
  empty.hidden = entries.length > 0 || !!query;
  empty.querySelector("strong").textContent = activeProfileData.oneTimeRecent
    .length
    ? "No active to-dos"
    : "No entries yet";
  if (!entries.length && add.parentElement !== empty) empty.append(add);
  if (entries.length && add.previousElementSibling !== list) list.after(add);
  add.hidden = !!query;
  add.disabled = false;
  renderOneTimeRecent(editMode || !!query);
  return rows.length;
}

function createRecurringTaskRow(
  task,
  checkboxId,
  { cycleKey, sectionTasks, done, visibleTasks, editMode, locked, query, now },
) {
  const isDone = isComplete(done, task.id);
  const row = document.createElement("li");
  row.className = [
    isDone ? "done" : "",
    task.hidden ? "hid" : "",
    selectedTasks.has(task.id) ? "sel" : "",
  ]
    .filter(Boolean)
    .join(" ");
  if (
    lastCompletedTask &&
    lastCompletedTask.taskId === task.id &&
    completionCycle !== cycleKey
  )
    row.classList.add("just");
  const hasSubtasks = subs(task).length > 0,
    canTapName = !hasSubtasks && !editMode && !locked;
  const label = canTapName
    ? `<label class="task-name-toggle" for="${checkboxId}">${esc(task.name)}</label>`
    : hasSubtasks
      ? ""
      : esc(task.name);
  const entryLink = task.url
    ? `<a href="${esc(task.url)}" target="_blank" rel="noopener" class="subparentlink" title="Open entry link" aria-label="Open entry link">↗</a>`
    : "";
  row.innerHTML = `<input type="checkbox" id="${checkboxId}" class="dc" aria-label="${esc(task.name)} complete" ${isDone ? "checked" : ""}><input type="checkbox" class="sc" aria-label="Select ${esc(task.name)}" ${selectedTasks.has(task.id) ? "checked" : ""}><span class="n"><span class="activity-name-line"><b${task.note ? ` title="${esc(task.note)}"` : ""}>${label}${entryLink}</b>${task.hidden ? '<span class="hidden-tag">Hidden</span>' : ""}${task.note ? `<button type="button" class="info" title="Show notes" aria-label="Show notes" aria-expanded="false">ⓘ</button>` : ""}</span>${task.note ? `<span class="note">${esc(task.note)}</span>` : ""}</span>
    <button class="a ed en" title="Edit entry" aria-label="Edit entry">${PEN}<span class="entry-action-label">Edit</span></button>${wikiBtn(task)}<button class="a hd" title="${task.hidden ? "Unhide" : "Hide"}" aria-label="${task.hidden ? "Unhide entry" : "Hide entry"}" aria-pressed="${!!task.hidden}">${task.hidden ? EYEOFF : EYE}<span class="entry-action-label">${task.hidden ? "Unhide" : "Hide"}</span></button><button class="a ed del" data-destructive title="Delete entry" aria-label="Delete entry">${TRASH}<span class="entry-action-label">Delete</span></button>`;
  const nameContainer = row.querySelector(".n");
  const availability = taskAvailability(task, now, cycleKey);
  if (availability) {
    row.classList.toggle("activity-unavailable", !availability.available);
    row.classList.toggle("activity-expired", availability.expired && !isDone);
    const status = document.createElement("span");
    status.className = "activity-availability";
    status.textContent = availability.available
      ? "Available today"
      : availability.tomorrow
        ? "Available tomorrow"
        : `Next available ${availability.label}`;
    nameContainer.insertBefore(status, nameContainer.querySelector(".note"));
  }
  const priority = normalizePriority(task.priority);
  if (priority !== "none") {
    const priorityElement = document.createElement("span");
    priorityElement.className = `activity-priority priority-${priority}`;
    priorityElement.textContent = priorityLabel(priority);
    priorityElement.setAttribute(
      "aria-label",
      `Priority: ${priorityLabel(priority)}`,
    );
    nameContainer.querySelector("b").after(priorityElement);
  }
  row.querySelector(".sc").onchange = (e) => {
    if (e.target.checked) selectedTasks.add(task.id);
    else selectedTasks.delete(task.id);
    row.classList.toggle("sel", e.target.checked);
    updateBulk();
  };
  const setTaskDone = (checked) => {
    const wasFull =
      visibleTasks.length > 0 &&
      visibleTasks.every((x) => isComplete(done, x.id));
    if (checked && checklist.hideDone) recordProfileUndo("Task completed");
    setParent(task, done, checked);
    saveTracker();
    lastCompletedTask = checked ? { cycle: cycleKey, taskId: task.id } : null;
    if (
      !wasFull &&
      visibleTasks.length &&
      visibleTasks.every((x) => isComplete(done, x.id))
    )
      completionCycle = cycleKey;
    render();
  };
  const completionCheckbox = row.querySelector(".dc");
  completionCheckbox.checked = isDone;
  completionCheckbox.onchange = (e) => setTaskDone(e.target.checked);
  if (editMode && isDone) {
    row
      .querySelector(".n")
      .insertAdjacentHTML(
        "beforeend",
        `<span class="entry-complete-tag" role="img" aria-label="Complete" title="Complete">${ICO('<path d="m5 12 4 4L19 6"/>')}</span>`,
      );
  }
  if (!locked)
    bindSwipe(row, () => {
      if (isComplete(done, task.id)) return false;
      setTaskDone(true);
      return true;
    });
  const noteToggle = row.querySelector(".info");
  if (noteToggle)
    noteToggle.onclick = () => {
      const expanded = row.classList.toggle("open");
      noteToggle.setAttribute("aria-expanded", String(expanded));
      const text = expanded ? "Hide notes" : "Show notes";
      noteToggle.title = text;
      noteToggle.setAttribute("aria-label", text);
    };
  row.querySelector(".hd").onclick = () => {
    task.hidden = !task.hidden;
    saveTracker();
    render();
  };
  const editable = isTaskEditable(task);
  const editButton = row.querySelector(".en");
  if (editable) editButton.onclick = () => openEdit(cycleKey, task);
  else {
    editButton.title = "Set priority";
    editButton.setAttribute("aria-label", "Set priority");
    editButton.querySelector(".entry-action-label").textContent =
      "Set priority";
    editButton.onclick = () => openPriority(cycleKey, task);
  }
  row.querySelector(".del").onclick = async () => {
    const profile = activeProfileData;
    if (
      !(await askConfirm(`Delete “${task.name}”?`, "Delete activity", {
        destructive: true,
      })) ||
      profile !== activeProfileData ||
      vacationActive() ||
      !activeProfileData.tasks[cycleKey].includes(task)
    )
      return;
    selectedTasks.delete(task.id);
    recordProfileUndo("Entry deleted");
    activeProfileData.tasks[cycleKey] = sectionTasks.filter(
      (entry) => entry.id !== task.id,
    );
    clearTask(task, done);
    saveTracker();
    render();
  };
  const menu = document.createElement("details");
  menu.className = "activity-row-menu";
  menu.innerHTML = `<summary title="Activity actions" aria-label="Actions for ${esc(task.name)}">⋯</summary><div><button type="button" data-edit>Edit</button><button type="button" data-hide>${task.hidden ? "Show" : "Hide"}</button><hr /><button type="button" data-delete data-destructive>Delete</button></div>`;
  for (const [action, selector] of [
    ["edit", ".en"],
    ["hide", ".hd"],
    ["delete", ".del"],
  ])
    menu.querySelector(`[data-${action}]`).onclick = () => {
      menu.open = false;
      menu.querySelector("summary").focus({ preventScroll: true });
      row.querySelector(selector).click();
    };
  if (!editable) menu.querySelector("[data-edit]").textContent = "Set priority";
  row.append(menu);
  row.dataset.taskId = task.id;
  row.draggable = !locked && !prioritySort && priorityFilter === "all";
  row.ondragstart = (e) => {
    if (!row.draggable) {
      e.preventDefault();
      return;
    }
    recurringTaskDrag = { cycle: cycleKey, taskId: task.id };
    row.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    try {
      e.dataTransfer.setData("text/plain", task.id);
    } catch {}
  };
  row.ondragend = () => {
    setTaskDropTarget();
    recurringTaskDrag = null;
    row.classList.remove("dragging");
  };
  row.ondragover = (e) => {
    if (!recurringTaskDrag) return;
    e.preventDefault();
    e.stopPropagation();
    setTaskDropTarget(
      recurringTaskDrag.taskId === task.id ? null : row,
      taskDropSide(row, e),
    );
  };
  row.ondragleave = (e) => {
    if (recurringTaskDrag?.target === row && !row.contains(e.relatedTarget))
      setTaskDropTarget();
  };
  row.ondrop = (e) => {
    if (!recurringTaskDrag) return;
    e.preventDefault();
    e.stopPropagation();
    const droppedTask = recurringTaskDrag,
      after = taskDropSide(row, e) === "after";
    setTaskDropTarget();
    recurringTaskDrag = null;
    moveTask(droppedTask.cycle, droppedTask.taskId, cycleKey, task.id, after);
  };
  if (hasSubtasks) {
    const expanded =
      activeTrackerView().openShopRuns.has(task.id) || !!trackerSearchQuery;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "subtoggle";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.innerHTML = `<span class="subname">${esc(task.name)}</span> <span class="subcount">${subCount(task, done)}/${subs(task).length}</span> <span class="subchevron" aria-hidden="true">${ICO('<path d="m9 4 8 8-8 8"/>')}</span>`;
    toggle.onclick = () => {
      if (trackerSearchQuery) return;
      if (expanded) activeTrackerView().openShopRuns.delete(task.id);
      else activeTrackerView().openShopRuns.add(task.id);
      render();
    };
    row.querySelector(".activity-name-line > b").prepend(toggle);
    const panel = document.createElement("div");
    panel.className = "subpanel";
    panel.hidden = !expanded;
    for (const sub of subs(task)) {
      const subtaskButton = document.createElement("button");
      subtaskButton.type = "button";
      subtaskButton.className = "subitem";
      subtaskButton.setAttribute(
        "aria-pressed",
        String(isComplete(done, sub.id)),
      );
      subtaskButton.innerHTML = `<span>${esc(sub.name)}</span>${sub.note ? `<small>${esc(sub.note)}</small>` : ""}`;
      subtaskButton.onclick = () => {
        recordProfileUndo("Subtask updated");
        const wasFull =
          visibleTasks.length > 0 &&
          visibleTasks.every((x) => isComplete(done, x.id));
        if (isComplete(done, sub.id)) delete done[sub.id];
        else done[sub.id] = true;
        if (subCount(task, done) === subs(task).length) {
          done[task.id] = true;
          activeTrackerView().openShopRuns.delete(task.id);
        } else if (subCount(task, done) < subs(task).length)
          delete done[task.id];
        if (
          !wasFull &&
          visibleTasks.length &&
          visibleTasks.every((x) => isComplete(done, x.id))
        )
          completionCycle = cycleKey;
        saveTracker();
        render();
        if (subtaskButton.isConnected === false) {
          const next = document.querySelector(
            `[data-sub-id="${CSS.escape(sub.id)}"]`,
          );
          if (next && !next.closest("[hidden]"))
            next.focus({ preventScroll: true });
        }
      };
      subtaskButton.dataset.subId = sub.id;
      panel.appendChild(subtaskButton);
    }
    row.querySelector(".n").appendChild(panel);
    panel.addEventListener("touchstart", (e) => e.stopPropagation(), {
      passive: true,
    });
    panel.addEventListener("dragstart", (e) => e.preventDefault());
  }
  if (trackerSearchQuery) {
    for (const node of row.querySelectorAll(
      ".n b:not(:has(.subtoggle)),.subname,.subitem span,.subitem small,.note",
    )) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const texts = [];
      while (walker.nextNode()) texts.push(walker.currentNode);
      for (const text of texts) {
        const raw = text.nodeValue,
          lower = raw.toLowerCase();
        let pos = 0,
          at;
        const frag = document.createDocumentFragment();
        while ((at = lower.indexOf(query, pos)) !== -1) {
          frag.append(raw.slice(pos, at));
          const mark = document.createElement("mark");
          mark.textContent = raw.slice(at, at + query.length);
          frag.append(mark);
          pos = at + query.length;
        }
        if (pos) {
          frag.append(raw.slice(pos));
          text.replaceWith(frag);
        }
      }
    }
  }
  return row;
}

function renderRecurringSection(
  cycleKey,
  {
    app,
    streakPanel,
    firstUse,
    editMode,
    locked,
    query,
    nextCheckboxId,
    visibleTasks,
    now,
  },
) {
  const section = document.createElement("section");
  if (cycleKey === "daily") {
    section.id = "tracker-daily";
    section.tabIndex = -1;
  }
  const tasks = activeProfileData.tasks[cycleKey],
    done = activeProfileData.done[cycleKey];
  const hiddenCount = tasks.filter((t) => t.hidden).length,
    shownTasks = [],
    showHidden = !!activeProfileData.showHidden[cycleKey];
  const completedCount = visibleTasks.filter((t) =>
      isComplete(done, t.id),
    ).length,
    complete =
      visibleTasks.length > 0 && completedCount === visibleTasks.length;
  section.dataset.k = cycleKey;
  section.toggleAttribute(
    "data-incomplete",
    completedCount < visibleTasks.length,
  );
  section.classList.toggle("empty-section", !tasks.length);
  const currentStreak = curStreak(cycleKey),
    bestStreak = activeProfileData.streak[cycleKey]
      ? activeProfileData.streak[cycleKey].best
      : 0;
  const shopRuns = tasks.filter((t) => subs(t).length),
    allShopRunsOpen =
      shopRuns.length > 0 &&
      shopRuns.every((t) => activeTrackerView().openShopRuns.has(t.id));
  const collapsed =
    activeTrackerView().collapsedSections.has(cycleKey) && !trackerSearchQuery;
  const sectionActions =
    cycleKey.charAt(0).toUpperCase() + cycleKey.slice(1) + " actions";
  const resetDetail = `Next reset: ${resetDateFormat.format(CYCLES[cycleKey].next(activeProfileData.cycle[cycleKey]))}`;
  section.innerHTML = `<div class="head"><button class="h2c" aria-label="Toggle ${CYCLES[cycleKey].title}" aria-expanded="${!collapsed}"><span class="section-icon">${ICO(UI_ICONS[cycleKey])}</span><span class="section-title">${CYCLES[cycleKey].title}<span class="section-chevron">${ICO('<path d="m6 9 6 6 6-6"/>')}</span></span></button><div class="section-total"><strong aria-label="${completedCount} of ${visibleTasks.length} entries complete" style="--count-width:${String(visibleTasks.length).length * 2 + 1}ch">${complete ? ICO('<path d="m5 12 4 4L19 6"/>') : ""}<span>${completedCount}/${visibleTasks.length}</span></strong></div><details class="section-menu"><summary title="${sectionActions}" aria-label="${sectionActions}">${ICO('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>')}</summary><div class="section-actions"><button data-all ${visibleTasks.length ? "" : "disabled"}>${complete ? "Unmark all" : "Mark all complete"}</button>${shopRuns.length ? `<button data-shop-toggle ${trackerSearchQuery ? "disabled" : ""}>${allShopRunsOpen ? "Collapse" : "Expand"} all shop runs</button>` : ""}${hiddenCount && !editMode && !trackerSearchQuery ? `<button data-sh class="${showHidden ? "on" : ""}">${showHidden ? "Hide" : "Show"} hidden (${hiddenCount})</button>` : ""}<button class="ed" data-sel>Select all</button></div></details></div>
      <div class="bar"><i style="width:${visibleTasks.length ? (completedCount / visibleTasks.length) * 100 : 0}%"></i></div><div class="sub" ${checklist.showResetCountdowns === false ? "hidden" : ""}><span class="reset-time" tabindex="0" role="group" aria-describedby="reset-detail-${cycleKey}">Resets in <span class="timer" data-k="${cycleKey}"></span><span class="reset-detail" id="reset-detail-${cycleKey}" role="tooltip">${esc(resetDetail)}</span></span></div><ul></ul>
      <div class="add"><button type="button" data-new>＋ Add entry</button></div>`;
  const streakDetails = () => {
    const unit = CYCLES[cycleKey].unit;
    $("streakTitle").textContent = CYCLES[cycleKey].title + " streak";
    $("streakCurrent").textContent =
      currentStreak + " " + unit + (currentStreak === 1 ? "" : "s");
    $("streakBest").textContent =
      bestStreak + " " + unit + (bestStreak === 1 ? "" : "s");
    $("dlgStreak").showModal();
  };
  const streakButton = document.createElement("button");
  streakButton.type = "button";
  streakButton.className = "tracker-streak-item";
  streakButton.classList.toggle("active-streak", currentStreak > 0);
  streakButton.innerHTML = `${ICO('<path d="M12 22c4 0 7-3 7-7 0-4-3-7-5-10 0 3-1 5-3 6 0-3-2-6-3-7 0 4-4 7-4 11 0 4 3 7 8 7Z"/>')}<small>${{ day: "Daily", week: "Weekly", month: "Monthly" }[CYCLES[cycleKey].unit] || CYCLES[cycleKey].title}</small><strong>${currentStreak}</strong>`;
  streakButton.setAttribute(
    "aria-label",
    CYCLES[cycleKey].title +
      " streak: " +
      currentStreak +
      " " +
      CYCLES[cycleKey].unit +
      (currentStreak === 1 ? "" : "s"),
  );
  streakButton.title = "Personal best: " + bestStreak;
  streakButton.onclick = streakDetails;
  streakPanel.appendChild(streakButton);
  const shopToggle = section.querySelector("[data-shop-toggle]");
  if (shopToggle)
    shopToggle.onclick = () => {
      if (trackerSearchQuery) return;
      for (const task of shopRuns) {
        if (allShopRunsOpen) activeTrackerView().openShopRuns.delete(task.id);
        else activeTrackerView().openShopRuns.add(task.id);
      }
      render();
    };
  if (collapsed) section.classList.add("col");
  section.querySelector(".h2c").onclick = () => {
    if (trackerSearchQuery) return;
    if (collapsed) activeTrackerView().collapsedSections.delete(cycleKey);
    else activeTrackerView().collapsedSections.add(cycleKey);
    render();
  };
  const taskList = section.querySelector("ul");
  if (complete) section.classList.add("full");
  if (completionCycle === cycleKey && complete) celebrate(section);
  if (
    lastCompletedTask &&
    lastCompletedTask.cycle === cycleKey &&
    completionCycle !== cycleKey
  ) {
    section.classList.add("tk");
    const progressBar = section.querySelector(".bar i");
    if (progressBar)
      progressBar.style.setProperty(
        "--from",
        (visibleTasks.length
          ? (Math.max(0, completedCount - 1) / visibleTasks.length) * 100
          : 0) + "%",
      );
  }
  tasks
    .map((t, i) => [t, i])
    .sort(
      (a, b) =>
        rankOf(cycleKey, a[0]) - rankOf(cycleKey, b[0]) ||
        (prioritySort
          ? PRIORITIES.indexOf(normalizePriority(b[0].priority)) -
            PRIORITIES.indexOf(normalizePriority(a[0].priority))
          : 0) ||
        a[1] - b[1],
    )
    .map((x) => x[0])
    .forEach((t) => {
      if (
        priorityFilter !== "all" &&
        normalizePriority(t.priority) !== priorityFilter
      )
        return;
      if (t.hidden && !showHidden && !editMode && !trackerSearchQuery) return;
      if (
        checklist.hideDone &&
        isComplete(done, t.id) &&
        !trackerSearchQuery &&
        !editMode
      )
        return;
      if (
        trackerSearchQuery &&
        !(
          t.name +
          " " +
          (t.note || "") +
          " " +
          subs(t)
            .map((s) => s.name + " " + (s.note || ""))
            .join(" ")
        )
          .toLowerCase()
          .includes(query)
      )
        return;
      shownTasks.push(t);
      const checkboxId = nextCheckboxId();
      taskList.appendChild(
        createRecurringTaskRow(t, checkboxId, {
          cycleKey,
          sectionTasks: tasks,
          done,
          visibleTasks,
          editMode,
          locked,
          query,
          now,
        }),
      );
    });
  if (!shownTasks.length && !trackerSearchQuery) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    const message = document.createElement("span"),
      action = document.createElement("button");
    action.type = "button";
    if (!tasks.length || (hiddenCount && !showHidden && !visibleTasks.length)) {
      message.textContent = `No ${cycleKey} activities yet`;
      action.textContent = "Add activity";
      action.disabled = locked;
      action.onclick = () => openCatalogue(cycleKey);
    } else if (
      priorityFilter !== "all" ||
      (!editMode && checklist.hideDone && visibleTasks.length)
    ) {
      message.textContent = "No entries match your filters";
      action.textContent = "Clear Filters";
      action.dataset.viewAction = "";
      action.onclick = resetTrackerFilters;
    } else {
      message.textContent = "No entries in this view";
      action.hidden = true;
    }
    empty.append(message, action);
    taskList.appendChild(empty);
  }
  section.querySelector("[data-all]").onclick = () => {
    if (!visibleTasks.length) return;
    const wasFull = visibleTasks.every((t) => isComplete(done, t.id));
    recordProfileUndo(
      CYCLES[cycleKey].title + (wasFull ? " unmarked" : " marked complete"),
    );
    visibleTasks.forEach((t) => setParent(t, done, !wasFull));
    if (!wasFull) {
      completionCycle = cycleKey;
    }
    saveTracker();
    render();
  };
  const showHiddenButton = section.querySelector("[data-sh]");
  if (showHiddenButton)
    showHiddenButton.onclick = () => {
      activeProfileData.showHidden[cycleKey] = !showHidden;
      save({ preserveUndo: true });
      render();
    };
  const selectAll = section.querySelector("[data-sel]");
  selectAll.hidden = shownTasks.length < 2;
  selectAll.onclick = () => {
    activeTrackerView().collapsedSections.delete(cycleKey);
    const every = shownTasks.every((t) => selectedTasks.has(t.id));
    shownTasks.forEach((t) =>
      every ? selectedTasks.delete(t.id) : selectedTasks.add(t.id),
    );
    render();
  };
  section.querySelector("[data-new]").onclick = () => openNewEntry(cycleKey);
  section.ondragover = (e) => {
    if (recurringTaskDrag) {
      e.preventDefault();
      setTaskDropTarget(section, "after");
    }
  };
  section.ondragleave = (e) => {
    if (
      recurringTaskDrag?.target === section &&
      !section.contains(e.relatedTarget)
    )
      setTaskDropTarget();
  };
  section.ondrop = (e) => {
    if (recurringTaskDrag) {
      e.preventDefault();
      const droppedTask = recurringTaskDrag;
      setTaskDropTarget();
      recurringTaskDrag = null;
      moveTask(droppedTask.cycle, droppedTask.taskId, cycleKey, null);
    }
  };
  section.hidden = firstUse || (!!trackerSearchQuery && !shownTasks.length);
  app.appendChild(section);
  return shownTasks.length;
}

function render(now = new Date()) {
  const vacation = vacationActive(now.getTime());
  const locked = vacation && personalView !== "todo";
  const canSelect =
    personalView === "todo"
      ? activeProfileData.oneTime.length > 1
      : Object.values(activeProfileData.tasks).flat().length > 1;
  $("edit").hidden = !canSelect;
  if ((locked || !canSelect) && document.body.classList.contains("edit")) {
    $("edit").onclick();
    return;
  }
  const focused = document.activeElement;
  const focusedRow = focused?.closest("section[data-k] li[data-task-id]");
  const focusSelector = [
    ".dc",
    ".sc",
    ".info",
    ".wk",
    ".subparentlink",
    ".activity-row-menu summary",
    ".en",
    ".hd",
    ".del",
  ].find((selector) => focused?.matches(selector));
  const focusedSection = focusedRow?.closest('section[id^="tracker-"]');
  document.body.classList.add("compact");
  syncQuickActions();
  syncView();
  syncSidebar();
  syncWorkspaceViews();
  document.body.classList.toggle("searching", !!trackerSearchQuery);
  const editMode = document.body.classList.contains("edit"),
    query = trackerSearchQuery.toLowerCase();
  const blankPreset = activeProfileData.preset === "blank";
  const firstUse =
    !editMode &&
    !trackerSearchQuery &&
    !locked &&
    Object.entries(activeProfileData.tasks).every(
      ([cycle, tasks]) =>
        !tasks.length ||
        (blankPreset &&
          !activeProfileData.showHidden[cycle] &&
          tasks.every((task) => task.builtinId && task.hidden)),
    );
  const app = $("app"),
    bulk = $("bulk"),
    vacationBanner = $("vacationBanner"),
    firstTask = $("firstTask"),
    oneTime = $("oneTime");
  bulk.hidden = !editMode;
  firstTask.hidden = !firstUse;
  firstTask.tabIndex = -1;
  oneTime.tabIndex = -1;
  if (firstUse)
    firstTask.querySelector("h3").textContent =
      activeProfileData.oneTime.length || activeProfileData.oneTimeRecent.length
        ? "No recurring entries yet"
        : "Your tracker is empty!";
  app.replaceChildren(bulk, vacationBanner, firstTask);
  const enteringVacation = locked && !app.classList.contains("vacation-locked");
  app.classList.toggle("vacation-locked", locked);
  vacationBanner.hidden = !locked;
  $("edit").disabled = locked || !canSelect;
  $("browseActivities").disabled = $("createActivity").disabled = locked;
  if (!editMode)
    $("manageLabel").textContent =
      personalView === "todo" ? "Select tasks" : "Select activities";
  $("actionMenu").querySelector('[data-action="add"]').hidden = locked;
  if (enteringVacation) {
    recurringTaskDrag = null;
    clearUndo();
    $("toast").classList.remove("show");
    if ($("dlgE").open) $("dlgE").close();
    if ($("priorityDialog").open) $("priorityDialog").close();
  }
  app.classList.toggle(
    "show-task-notes",
    checklist.showTaskNotesInline === true,
  );
  let taskNumber = 0;
  const nextCheckboxId = () => `task-done-${++taskNumber}`;
  const streakPanel = document.createElement("div");
  streakPanel.className = "tracker-streak-summary";
  streakPanel.setAttribute("role", "group");
  streakPanel.setAttribute("aria-label", "Streak summary");
  streakPanel.hidden = firstUse || checklist.showStreakSummary === false;
  app.appendChild(streakPanel);
  const todo = personalView === "todo";
  app.appendChild(oneTime);
  let matches = renderOneTime(query, editMode);
  oneTime.hidden = !todo;
  streakPanel.hidden ||= todo;
  firstTask.hidden ||= todo;
  app.classList.toggle("todo-workspace", todo);
  if (!todo) matches = 0;
  for (const cycleKey in CYCLES) {
    const visibleTasks = visibleStreakTasks(cycleKey);
    matches += renderRecurringSection(cycleKey, {
      app,
      streakPanel,
      firstUse,
      editMode,
      locked: vacation,
      query,
      nextCheckboxId,
      visibleTasks,
      now,
    });
    app.querySelector(`section[data-k="${cycleKey}"]`).hidden ||= todo;
  }
  const filters = [];
  if (trackerSearchQuery)
    filters.push([`Search: “${trackerSearchQuery.trim()}”`, clearSearch]);
  else if (!editMode) {
    if (Object.keys(CYCLES).some((k) => activeProfileData.showHidden[k]))
      filters.push([
        "Showing hidden entries",
        () => {
          for (const k in CYCLES) activeProfileData.showHidden[k] = false;
          save({ preserveUndo: true });
          render();
        },
      ]);
    if (checklist.hideDone)
      filters.push(["Completed entries hidden", () => setHideCompleted(false)]);
  }
  if (!todo && priorityFilter !== "all")
    filters.push([
      `Priority: ${priorityLabel(priorityFilter)}`,
      () => setPriorityFilter("all"),
    ]);
  if (!todo && prioritySort)
    filters.push(["Sorted by priority", () => setPrioritySort(false)]);
  $("searchStatus").hidden = !filters.length || quickOpen || !!personalView;
  $("bHide").hidden = $("bmove").hidden = todo;
  const shownRows = [...app.querySelectorAll("li[data-task-id]")].filter(
    (row) => !row.closest("[hidden], section.col"),
  );
  const shownIds = new Set(shownRows.map((row) => row.dataset.taskId));
  for (const id of selectedTasks)
    if (!shownIds.has(id)) selectedTasks.delete(id);
  $("selectVisible").disabled = !shownRows.length;
  $("selectVisible").textContent =
    shownRows.length &&
    shownRows.every((row) => selectedTasks.has(row.dataset.taskId))
      ? "Deselect all shown"
      : "Select all shown";
  const resultCount =
    matches === 0
      ? "No entries match your filters"
      : matches === 1
        ? "1 entry"
        : `${matches} entries`;
  $("searchLabel").textContent = filters.length ? resultCount : "";
  const chips = $("filterChips");
  chips.replaceChildren(
    ...filters.map(([label, remove]) => {
      const button = document.createElement("button"),
        icon = document.createElement("span");
      button.type = "button";
      button.textContent = label;
      button.setAttribute("aria-label", `Remove filter: ${label}`);
      icon.textContent = "×";
      icon.setAttribute("aria-hidden", "true");
      button.append(icon);
      button.onclick = () => {
        remove();
        (chips.querySelector("button") || $("vbtn")).focus();
      };
      return button;
    }),
  );
  for (const control of app.querySelectorAll(
    "#bulk button, #bulk input, #firstTask button",
  ))
    control.disabled = locked;
  $("edit").hidden = locked || shownRows.length < 2;
  $("edit").disabled = locked || shownRows.length < 2;
  if (editMode && shownRows.length < 2) {
    $("edit").onclick();
    return;
  }
  $("selectVisible").disabled = locked || !shownRows.length;
  if (locked) {
    app
      .querySelectorAll(
        "section[data-k] button, section[data-k] input, #bulk button, #bulk input, #firstTask button",
      )
      .forEach((control) => {
        control.disabled = true;
      });
    app
      .querySelectorAll(
        "section[data-k] a, section[data-k] summary, section[data-k] .info",
      )
      .forEach((control) => {
        control.inert = true;
      });
  }
  completionCycle = null;
  lastCompletedTask = null;
  updateBulk();
  updateCountdowns(now);
  if (focusedSection && document.activeElement === document.body && !locked) {
    const section = $(focusedSection.id);
    const taskId = CSS.escape(focusedRow.dataset.taskId);
    const row = section?.querySelector(`[data-task-id="${taskId}"]`);
    const candidates = [
      focusSelector && row?.querySelector(focusSelector),
      row?.querySelector(".dc"),
      section?.querySelector("[data-task-id] .dc"),
      section?.querySelector(".h2c"),
    ];
    const control = candidates.find(
      (element) =>
        element &&
        !element.disabled &&
        !element.closest("[hidden], [inert]") &&
        element.getClientRects().length,
    );
    control?.focus({ preventScroll: true });
  }
}

let lastTickVacation;
let lastAvailabilityDay;

function tick(now = new Date()) {
  if (automaticSaveBlocked()) {
    updateCountdowns(now);
    return;
  }
  const day = now.toISOString().slice(0, 10);
  const availabilityChanged = day !== lastAvailabilityDay;
  lastAvailabilityDay = day;
  const resetSections = checkResets(now);
  const locked = vacationActive(now.getTime());
  const renderedLock = $("app").classList.contains("vacation-locked");
  const workspaceLock = locked && personalView !== "todo";
  const vacationChanged = locked !== (lastTickVacation ?? locked);
  lastTickVacation = locked;
  const streakChanged =
    (resetSections.length > 0 || vacationChanged) && reconcileStreaks(now);
  if (resetSections.length || streakChanged) save();
  if (resetSections.length) notify(resetSections.join(", ") + " reset");
  if (
    resetSections.length ||
    streakChanged ||
    vacationChanged ||
    availabilityChanged ||
    workspaceLock !== renderedLock
  ) {
    render(now);
  } else {
    updateCountdowns(now);
  }
  remindBeforeReset(now);
  remindAvailability(now);
}

function updateCountdowns(now) {
  document.querySelectorAll(".timer").forEach((el) => {
    const k = el.dataset.k,
      l = CYCLES[k].last(now),
      ms = CYCLES[k].next(l) - now.getTime();
    const countdown = formatDuration(ms);
    if (el.textContent !== countdown) el.textContent = countdown;
    const sc = el.closest("section");
    if (sc)
      sc.classList.toggle(
        "warn",
        ms < WARN_MS[k] && sc.hasAttribute("data-incomplete"),
      );
  });
}

let editedTask = null,
  adding = false,
  draftSubs = [];

function drawSubs() {
  $("subError").textContent = "";
  const host = $("subFields");
  host.hidden = !$("eMulti").checked;
  const list = $("subRows");
  list.innerHTML = "";
  draftSubs.forEach((s, i) => {
    const row = document.createElement("div");
    row.className = "subeditor";
    row.innerHTML = `<input type="text" placeholder="Subtask name" aria-label="Subtask name" value="${esc(s.name)}"><input type="text" placeholder="Notes (optional)" aria-label="Subtask notes" value="${esc(s.note || "")}"><button type="button" data-remove>Remove</button>`;
    const inputs = row.querySelectorAll("input");
    ["name", "note"].forEach(
      (k, j) =>
        (inputs[j].oninput = () => {
          s[k] = inputs[j].value;
          if (k === "name") $("subError").textContent = "";
        }),
    );
    row.querySelector("[data-remove]").onclick = () => {
      draftSubs.splice(i, 1);
      drawSubs();
    };
    list.appendChild(row);
  });
}

function openNewEntry(k) {
  openEdit(k, { id: uid(), name: "", hidden: false }, true);
}

function updateEntryDuplicateHint() {
  const hint = $("entryDuplicateHint"),
    name = $("eN").value.trim().toLowerCase(),
    k = $("eL").value;
  const duplicate =
    !!name &&
    activeProfileData.tasks[k]?.some(
      (t) => t !== editedTask && String(t.name).trim().toLowerCase() === name,
    );
  hint.hidden = !duplicate;
  hint.textContent = duplicate
    ? `A task with this name already exists in ${CYCLES[k].title}.`
    : "";
}

function openPriority(cycle, task) {
  if (vacationActive() || isTaskEditable(task)) return;
  const dialog = $("priorityDialog"),
    profile = activeProfileData;
  $("priorityActivityName").textContent = task.name;
  $("protectedPriority").value = normalizePriority(task.priority);
  $("priorityForm").onsubmit = (event) => {
    event.preventDefault();
    if (
      vacationActive() ||
      profile !== activeProfileData ||
      !profile.tasks[cycle].includes(task) ||
      isTaskEditable(task)
    ) {
      dialog.close();
      return;
    }
    const priority = normalizePriority($("protectedPriority").value);
    if (priority !== normalizePriority(task.priority)) {
      recordProfileUndo("Priority changed");
      if (priority === "none") delete task.priority;
      else task.priority = priority;
      saveTracker();
      render();
    }
    dialog.close();
  };
  dialog.showModal();
}

function availabilityButtons() {
  return [...$("eAvailabilityDays").querySelectorAll("button[data-day]")];
}

function draftAvailability() {
  if ($("eAvailability").hidden || !$("eAvailabilityMode").checked) return [];
  return normalizeAvailableDays(
    availabilityButtons()
      .filter((button) => button.getAttribute("aria-pressed") === "true")
      .map((button) => Number(button.dataset.day)),
  );
}

function openEdit(k, t, isNew = false) {
  if (vacationActive() || !isTaskEditable(t)) return;
  editedTask = t;
  editingCycle = k;
  adding = isNew;
  $("entryTitle").textContent = adding ? "Add entry" : "Edit entry";
  $("eSave").textContent = adding ? "Add entry" : "Save entry";
  $("eDuplicate").hidden = adding;
  $("eRestoreDefaults").hidden = adding || !builtinDefinitions.has(t.builtinId);
  $("openActivityCatalogue").hidden = !adding || !!t.name;
  draftSubs = subs(t).map((s) => ({ ...s }));
  $("eMulti").checked = !!draftSubs.length;
  drawSubs();
  $("eN").value = t.name;
  $("ePriority").value = normalizePriority(t.priority);
  const days =
    t.builtinId || k !== "weekly"
      ? []
      : normalizeAvailableDays(t.availableDays);
  $("eAvailability").hidden = !!t.builtinId || k !== "weekly";
  $("eAvailabilityMode").checked = !!days.length;
  $("eAvailabilityDays").hidden = !days.length;
  $("eAvailabilityError").textContent = "";
  for (const button of availabilityButtons())
    button.setAttribute(
      "aria-pressed",
      String(days.includes(Number(button.dataset.day))),
    );
  $("eU").value = t.url || "";
  $("eT").value = t.note || "";
  $("eW").value = t.wiki || "";
  $("eL").value = k;
  updateEntryDuplicateHint();
  $("entryOptions").open = !!(
    t.url ||
    t.wiki ||
    t.note ||
    draftSubs.length ||
    days.length
  );
  $("dlgE").showModal();
}

function undoChange() {
  const snapshot = takeUndo(vacationActive());
  if (!snapshot) return;
  const { activeProfileId, profiles, bulk, oneTime } = snapshot;
  clearTaskSelection();
  if (bulk) $("bulkMessage").textContent = "Bulk change undone";
  const restored = JSON.parse(profiles);
  if (oneTime) {
    if (
      activeProfileId !== checklist.current ||
      !Object.hasOwn(restored, activeProfileId)
    )
      return;
    const previous = restored[activeProfileId].data;
    activeProfileData.oneTime = previous.oneTime;
    activeProfileData.oneTimeRecent = previous.oneTimeRecent;
  } else {
    if (Object.hasOwn(restored, checklist.current))
      restored[checklist.current].data.showHidden =
        activeProfileData.showHidden;
    restoreProfiles(restored, activeProfileId);
  }
  saveTracker();
  renderProfiles();
  render();
  $("toast").classList.remove("show");
  if (bulk) $("bulk").focus({ preventScroll: true });
  if (oneTime)
    $(trackerSearchQuery ? "searchReset" : "oneTimeAdd").focus({
      preventScroll: true,
    });
  return true;
}

function setTaskDropTarget(target = null, side) {
  if (!recurringTaskDrag) return;
  if (recurringTaskDrag.target && recurringTaskDrag.target !== target)
    delete recurringTaskDrag.target.dataset.dropSide;
  recurringTaskDrag.target = target;
  if (target) target.dataset.dropSide = side;
}

function taskDropSide(row, event) {
  const bounds = row.getBoundingClientRect();
  return event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
}

function markReorderTarget(rows, from, event) {
  const firstBelow = rows.findIndex(
    (row) => taskDropSide(row, event) === "before",
  );
  const slot = firstBelow < 0 ? rows.length : firstBelow;
  const destination = slot > from ? slot - 1 : slot;
  rows.forEach((row, index) => {
    if (index === destination && destination !== from)
      row.dataset.dropSide = destination > from ? "after" : "before";
    else delete row.dataset.dropSide;
  });
  return destination;
}

function moveTask(fk, id, tk, target, after = false) {
  if (vacationActive() || target === id) return;
  const from = activeProfileData.tasks[fk],
    i = from.findIndex((x) => x.id === id);
  if (i < 0 || (fk !== tk && !isTaskEditable(from[i]))) return;
  const [t] = from.splice(i, 1);
  if (fk !== tk) clearTask(t, activeProfileData.done[fk]);
  if (tk !== "weekly") delete t.availableDays;
  const to = activeProfileData.tasks[tk],
    j = target ? to.findIndex((x) => x.id === target) : -1;
  to.splice(j < 0 ? to.length : j + Number(after), 0, t);
  saveTracker();
  render();
}

function selTasks() {
  const r = [];
  if (personalView === "todo" || vacationActive()) return r;
  for (const k in activeProfileData.tasks)
    activeProfileData.tasks[k].forEach((t) => {
      if (selectedTasks.has(t.id)) r.push({ k, t });
    });
  return r;
}

function selectedOneTime() {
  if (personalView !== "todo") return [];
  return activeProfileData.oneTime.filter((entry) =>
    selectedTasks.has(entry.id),
  );
}

function updateBulk() {
  if ($("bulk").hidden) return;
  const selected = selTasks(),
    oneTimeCount = selectedOneTime().length;
  const total = selected.length + oneTimeCount,
    canChangeSection = selected.length > 0 && !oneTimeCount;
  const count = total + " selected";
  if ($("bcnt").textContent !== count) $("bcnt").textContent = count;
  $("bClr").disabled = $("bDel").disabled = !total;
  $("bHide").disabled = !canChangeSection;
  $("bmove").disabled =
    !canChangeSection || selected.some(({ t }) => !isTaskEditable(t));
  for (const option of $("bmove").options) {
    if (option.value)
      option.disabled = !selected.some(({ k }) => k !== option.value);
  }
  $("bHide").textContent =
    selected.length && selected.every(({ t }) => t.hidden) ? "Unhide" : "Hide";
  $("bulkUndo").hidden = !hasBulkUndo();
}

function applyBulk(message, change) {
  const snapshot = snapshotProfiles();
  clearUndo();
  $("toast").classList.remove("show");
  change();
  selectedTasks.clear();
  saveTracker();
  render();
  recordBulkUndo(snapshot, personalView === "todo");
  $("bulkMessage").textContent = message;
  updateBulk();
  $("bulkUndo").focus({ preventScroll: true });
}

const entryCount = (count) => count + (count === 1 ? " entry" : " entries");

function initializeTrackerEditing() {
  openCatalogue = initializeActivityCatalogue({ render, undo: undoChange });
  mobileTouch = matchMedia("(pointer: coarse)");
  $("eMulti").onchange = () => {
    if ($("eMulti").checked && !draftSubs.length)
      draftSubs.push({ id: uid(), name: "" });
    drawSubs();
  };
  $("subAdd").onclick = () => {
    draftSubs.push({ id: uid(), name: "" });
    drawSubs();
  };
  $("eN").addEventListener("input", updateEntryDuplicateHint);
  $("eL").addEventListener("change", () => {
    updateEntryDuplicateHint();
    $("eAvailability").hidden =
      !!editedTask?.builtinId || $("eL").value !== "weekly";
    $("eAvailabilityError").textContent = "";
  });
  $("eAvailabilityMode").onchange = () => {
    $("eAvailabilityDays").hidden = !$("eAvailabilityMode").checked;
    $("eAvailabilityError").textContent = "";
  };
  for (const button of availabilityButtons()) {
    button.onclick = () => {
      button.setAttribute(
        "aria-pressed",
        String(button.getAttribute("aria-pressed") !== "true"),
      );
      $("eAvailabilityError").textContent = "";
    };
  }
  $("fE").onsubmit = (e) => {
    const n = $("eN").value.trim();
    if (vacationActive() || !editedTask || !isTaskEditable(editedTask) || !n) {
      e.preventDefault();
      return;
    }
    const days = draftAvailability();
    if (
      !$("eAvailability").hidden &&
      $("eAvailabilityMode").checked &&
      !days.length
    ) {
      e.preventDefault();
      $("entryOptions").open = true;
      $("eAvailabilityError").textContent = "Select at least one weekday.";
      availabilityButtons()[0].focus();
      return;
    }
    const next = $("eMulti").checked
      ? draftSubs
          .filter((s) => s.name.trim())
          .map((s) => ({
            id: s.id,
            ...(s.catalogueId ? { catalogueId: s.catalogueId } : {}),
            name: s.name.trim(),
            note: (s.note || "").trim(),
          }))
      : [];
    if ($("eMulti").checked && !next.length) {
      e.preventDefault();
      $("entryOptions").open = true;
      $("subError").textContent = "Add at least one named subtask.";
      return;
    }
    const d = activeProfileData.done[editingCycle],
      wasDone = isComplete(d, editedTask.id),
      old = subs(editedTask);
    recordProfileUndo(adding ? "Entry added" : "Entry edited");
    for (const s of old) if (!next.some((x) => x.id === s.id)) delete d[s.id];
    editedTask.name = n;
    if (days.length) editedTask.availableDays = days;
    else delete editedTask.availableDays;
    const priority = normalizePriority($("ePriority").value);
    if (priority === "none") delete editedTask.priority;
    else editedTask.priority = priority;
    editedTask.url = fixUrl($("eU").value.trim());
    editedTask.note = $("eT").value.trim();
    editedTask.wiki = fixUrl($("eW").value.trim());
    editedTask.subs = next;
    delete editedTask.autoSub;
    if (!old.length && wasDone) setParent(editedTask, d, true);
    else if (next.length) {
      if (subCount(editedTask, d) < next.length) delete d[editedTask.id];
      else {
        d[editedTask.id] = true;
        if (!wasDone) activeTrackerView().openShopRuns.delete(editedTask.id);
      }
    }
    const nk = $("eL").value;
    if (adding) {
      activeProfileData.tasks[nk].push(editedTask);
      saveTracker();
      render();
    } else if (nk !== editingCycle)
      moveTask(editingCycle, editedTask.id, nk, null);
    else {
      saveTracker();
      render();
    }
  };
  $("eRestoreDefaults").onclick = () => {
    if (
      !editedTask ||
      adding ||
      vacationActive() ||
      !isTaskEditable(editedTask)
    )
      return;
    const definition = builtinDefinitions.get(editedTask.builtinId);
    if (!definition) return;
    const defaults = defaultTask(definition);
    const existing = new Map(
      subs(editedTask).map((child) => [child.catalogueId, child]),
    );
    draftSubs = defaults.subs.map((child) => ({
      ...child,
      id: existing.get(child.catalogueId)?.id || child.id,
    }));
    $("eN").value = defaults.name;
    $("eU").value = defaults.url;
    $("eT").value = defaults.note;
    $("eW").value = defaults.wiki;
    $("eMulti").checked = !!draftSubs.length;
    drawSubs();
    updateEntryDuplicateHint();
  };
  $("eDuplicate").onclick = () => {
    if (!editedTask || adding || !isTaskEditable(editedTask)) return;
    const copy = {
      id: uid(),
      hidden: editedTask.hidden,
      name: $("eN").value.trim() + " (copy)",
      url: $("eU").value,
      note: $("eT").value,
      wiki: $("eW").value,
      subs: $("eMulti").checked
        ? draftSubs.map(({ name, note }) => ({ name, note, id: uid() }))
        : [],
    };
    const priority = normalizePriority($("ePriority").value);
    if (priority !== "none") copy.priority = priority;
    const days = draftAvailability();
    if (days.length) copy.availableDays = days;
    const target = $("eL").value;
    $("dlgE").close();
    openEdit(target, copy, true);
  };
  $("eC").onclick = () => $("dlgE").close();
  $("priorityCancel").onclick = () => $("priorityDialog").close();
  $("firstTask").insertAdjacentHTML("afterbegin", ICO(UI_ICONS.all));
  $("eWa").onclick = () => {
    const n = $("eN").value.trim();
    if (!n) {
      $("eN").focus();
      $("eN").reportValidity();
      return;
    }
    $("eW").value = autoWiki(n);
    $("eW").dispatchEvent(new Event("input", { bubbles: true }));
    $("eW").focus();
  };
  {
    const header = $("hdr"),
      toolbar = $("trackerToolbar"),
      workspace = $("workspace");
    const updateStickyOffsets = () => {
      workspace.style.setProperty(
        "--tracker-sticky-top",
        header.getBoundingClientRect().height + "px",
      );
      workspace.style.setProperty(
        "--tracker-toolbar-height",
        toolbar.getBoundingClientRect().height + "px",
      );
    };
    const observer = new ResizeObserver(updateStickyOffsets);
    observer.observe(header, { box: "border-box" });
    observer.observe(toolbar, { box: "border-box" });
    updateStickyOffsets();
  }
  $("edit").onclick = () => {
    $("templateMenu").open = false;
    const on = document.body.classList.toggle("edit");
    $("edit").classList.toggle("on", on);
    $("edit").setAttribute("aria-pressed", String(on));
    $("manageLabel").textContent = on
      ? "Done"
      : personalView === "todo"
        ? "Select tasks"
        : "Select activities";
    $("edit").title = on ? "Done editing (E)" : "Select activities (E)";
    $("manageIcon").setAttribute(
      "d",
      on
        ? "M5 12l4 4L19 6"
        : "M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2",
    );
    if (!on) selectedTasks.clear();
    render();
  };
  const addActivityMenu = $("addActivityMenu");
  function browseActivities() {
    addActivityMenu.open = false;
    $("openActivityCatalogue").click();
  }
  function createActivity() {
    addActivityMenu.open = false;
    openNewEntry("daily");
  }
  $("browseActivities").onclick = browseActivities;
  $("browseFirstActivities").onclick = browseActivities;
  $("createActivity").onclick = createActivity;
  $("addFirstTask").onclick = createActivity;
  $("selectVisible").onclick = () => {
    const rows = [...$("app").querySelectorAll("li[data-task-id]")].filter(
      (row) => !row.closest("[hidden], section.col"),
    );
    const all = rows.every((row) => selectedTasks.has(row.dataset.taskId));
    for (const row of rows) {
      if (all) selectedTasks.delete(row.dataset.taskId);
      else selectedTasks.add(row.dataset.taskId);
    }
    render();
  };
  $("tundo").onclick = undoChange;
  $("bulkUndo").onclick = undoChange;
}

function initializeOneTime() {
  $("oneTimeAdd").onclick = () => openOneTimeEditor();
  $("oneTimeCancel").onclick = () => $("oneTimeDialog").close();
  $("oneTimeDialog").addEventListener("close", () => {
    if (!$("oneTimeDialog").open) oneTimeEditor = null;
  });
  $("oneTimeForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $("oneTimeName").value.trim();
    if (!name || !oneTimeEditor) return;
    const { entries, entry } = oneTimeEditor;
    $("oneTimeDialog").close();
    if (
      activeProfileData.oneTime !== entries ||
      (entry && !entries.includes(entry))
    )
      return;
    if (!entry) {
      applyOneTimeChange(`Added “${name}”`, () =>
        entries.push({ id: uid(), name }),
      );
    } else if (name !== entry.name) {
      applyOneTimeChange(`Renamed to “${name}”`, () => {
        entry.name = name;
      });
    }
    const target = entry
      ? $("oneTimeList").querySelector(
          `li[data-task-id="${CSS.escape(entry.id)}"] .en`,
        )
      : $("oneTimeAdd");
    (target || $("searchReset")).focus({ preventScroll: true });
  };
}

function initializeBulkActions() {
  $("bHide").onclick = () => {
    const selected = selTasks();
    if (!selected.length || selectedOneTime().length) return;
    const hide = !selected.every(({ t }) => t.hidden);
    const changed = selected.filter(({ t }) => !!t.hidden !== hide);
    applyBulk(
      (hide ? "Hidden " : "Unhidden ") + entryCount(changed.length),
      () => {
        changed.forEach(({ t }) => {
          t.hidden = hide;
        });
      },
    );
  };
  $("bmove").onchange = (e) => {
    const tk = e.target.value;
    e.target.value = "";
    const L = selTasks().filter((x) => x.k !== tk);
    if (
      !tk ||
      !L.length ||
      selectedOneTime().length ||
      L.some(({ t }) => !isTaskEditable(t))
    )
      return;
    applyBulk(
      "Moved " + entryCount(L.length) + " to " + CYCLES[tk].title,
      () => {
        L.forEach((x) => {
          activeProfileData.tasks[x.k] = activeProfileData.tasks[x.k].filter(
            (a) => a.id !== x.t.id,
          );
          clearTask(x.t, activeProfileData.done[x.k]);
          if (tk !== "weekly") delete x.t.availableDays;
          activeProfileData.tasks[tk].push(x.t);
        });
      },
    );
  };
  $("bDel").onclick = async () => {
    const L = selTasks(),
      oneTime = selectedOneTime();
    const count = L.length + oneTime.length;
    if (!count) return;
    const profile = activeProfileData;
    const selection = [...selectedTasks].sort().join("\n");
    if (
      !(await askConfirm(`Delete ${count} selected items?`, "Delete", {
        destructive: true,
      })) ||
      profile !== activeProfileData ||
      (vacationActive() && L.length > 0) ||
      selection !== [...selectedTasks].sort().join("\n")
    )
      return;
    applyBulk("Deleted " + entryCount(count), () => {
      L.forEach((x) => {
        activeProfileData.tasks[x.k] = activeProfileData.tasks[x.k].filter(
          (a) => a.id !== x.t.id,
        );
        clearTask(x.t, activeProfileData.done[x.k]);
      });
      if (oneTime.length)
        activeProfileData.oneTime = activeProfileData.oneTime.filter(
          (entry) => !selectedTasks.has(entry.id),
        );
    });
  };
  $("bClr").onclick = () => {
    selectedTasks.clear();
    render();
  };
}

export {
  initializeBulkActions,
  initializeOneTime,
  initializeTrackerEditing,
  markReorderTarget,
  mobileTouch,
  openNewEntry,
  render,
  clearTaskSelection,
  tick,
};
