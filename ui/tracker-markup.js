import { WIKI_S } from "../core/tasks.js";
import { CYCLES } from "../data/defaults.js";
import { BOOK, EYE, EYEOFF, ICO, PEN, TRASH, UI_ICONS, esc } from "./dom.js";

function wikiBtn(t) {
  if (!t.wiki) return `<span class="a wk ph" aria-hidden="true">${BOOK}</span>`;
  const tt =
    t.wiki.indexOf(WIKI_S) === 0 ? "Search the RS Wiki" : "Open wiki page";
  return `<a class="a wk" href="${esc(t.wiki)}" target="_blank" rel="noopener" title="${tt}" aria-label="${tt}: ${esc(t.name)}">${BOOK}</a>`;
}

export function recurringTaskMarkup(
  task,
  { checkboxId, isDone, selected, hasSubtasks, editMode, locked, skipped },
) {
  const canTapName = !hasSubtasks && !editMode && !locked && !skipped;
  const label = canTapName
    ? `<label class="task-name-toggle" for="${checkboxId}">${esc(task.name)}</label>`
    : hasSubtasks
      ? ""
      : esc(task.name);
  const entryLink = task.url
    ? `<a href="${esc(task.url)}" target="_blank" rel="noopener" class="subparentlink" title="Open entry link" aria-label="Open entry link">↗</a>`
    : "";
  return (
    `<input type="checkbox" id="${checkboxId}" class="dc" aria-label="${esc(task.name)}${skipped ? ", skipped this reset" : " complete"}" ${skipped ? "disabled" : isDone ? "checked" : ""}>` +
    `<input type="checkbox" class="sc" aria-label="Select ${esc(task.name)}" ${selected ? "checked" : ""}>` +
    `<span class="n">` +
    `<span class="activity-name-line">` +
    `<span class="activity-name"${task.note ? ` title="${esc(task.note)}"` : ""}>${label}${entryLink}</span>` +
    `${task.hidden ? '<span class="hidden-tag">Hidden</span>' : ""}` +
    `${task.note ? `<button type="button" class="info" title="Show notes" aria-label="Show notes" aria-expanded="false">ⓘ</button>` : ""}` +
    `</span>${skipped ? '<span class="activity-skip-status">Skipped this reset</span>' : ""}${task.note ? `<span class="note">${esc(task.note)}</span>` : ""}</span>
    <button class="a ed en" title="Edit entry" aria-label="Edit entry">${PEN}<span class="entry-action-label">Edit</span></button>` +
    `${wikiBtn(task)}` +
    `<button class="a hd" title="${task.hidden ? "Unhide" : "Hide"}" aria-label="${task.hidden ? "Unhide entry" : "Hide entry"}" aria-pressed="${!!task.hidden}">${task.hidden ? EYEOFF : EYE}<span class="entry-action-label">${task.hidden ? "Unhide" : "Hide"}</span></button>` +
    `<button class="a ed del" data-destructive title="Delete entry" aria-label="Delete entry">${TRASH}<span class="entry-action-label">Delete</span></button>`
  );
}

export function recurringSectionMarkup(
  cycleKey,
  {
    completedCount,
    total,
    complete,
    collapsed,
    hasShopRuns,
    allShopRunsOpen,
    searching,
    hiddenCount,
    showHidden,
    editMode,
    hideCountdowns,
    resetDetail,
  },
) {
  const sectionActions =
    cycleKey.charAt(0).toUpperCase() + cycleKey.slice(1) + " actions";
  return (
    `<div class="head">` +
    `<button class="h2c" aria-label="Toggle ${CYCLES[cycleKey].title}" aria-expanded="${!collapsed}"><span class="section-icon">${ICO(UI_ICONS[cycleKey])}</span>` +
    `<span class="section-title">${CYCLES[cycleKey].title}<span class="section-chevron">${ICO('<path d="m6 9 6 6 6-6"/>')}</span></span></button>` +
    `<div class="section-total"><strong aria-label="${completedCount} of ${total} entries complete" style="--count-width:${String(total).length * 2 + 1}ch">${complete ? ICO('<path d="m5 12 4 4L19 6"/>') : ""}<span>${completedCount}/${total}</span></strong></div>` +
    `<details class="section-menu"><summary title="${sectionActions}" aria-label="${sectionActions}">${ICO('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>')}</summary>` +
    `<div class="section-actions"><button data-all ${total ? "" : "disabled"}>${complete ? "Unmark all" : "Mark all complete"}</button>` +
    `${hasShopRuns ? `<button data-shop-toggle ${searching ? "disabled" : ""}>${allShopRunsOpen ? "Collapse" : "Expand"} all shop runs</button>` : ""}` +
    `${hiddenCount && !editMode && !searching ? `<button data-sh class="${showHidden ? "on" : ""}">${showHidden ? "Hide" : "Show"} hidden (${hiddenCount})</button>` : ""}` +
    `<button class="ed" data-sel>Select all</button></div></details></div>
      <div class="bar"><i style="width:${total ? (completedCount / total) * 100 : 0}%"></i></div>` +
    `<div class="sub" ${hideCountdowns ? "hidden" : ""}><span class="reset-time" tabindex="0" role="group" aria-describedby="reset-detail-${cycleKey}">Resets in ` +
    `<span class="timer" data-k="${cycleKey}"></span><span class="reset-detail" id="reset-detail-${cycleKey}" role="tooltip">${esc(resetDetail)}</span></span></div><ul></ul>
      <div class="add"><button type="button" data-new>＋ Add entry</button></div>`
  );
}
