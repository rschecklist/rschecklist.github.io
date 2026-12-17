import { localDateFormat } from "../ui/dates.js";
import { checklist, activeProfileData } from "../core/state.js";
import { save } from "../core/storage.js";
import { PRIORITIES, uid } from "../core/tasks.js";
import { CYCLES } from "../data/defaults.js";
import { createNotesEditor } from "./notes.js";
import { createQuickLinks } from "./quick-links.js";
import { clearTaskSelection, markReorderTarget, render } from "./tracker.js";
import { syncVacationSettings } from "./vacation.js";
import { $, ICO, UI_ICONS, askConfirm, esc, positionMenu } from "../ui/dom.js";

const MENUS = [
  ["vmenu", "vbtn"],
  ["switchMenu", "charSwitch"],
  ["cloudMenu", "cloudMenuBtn"],
];

function closeMenu() {
  for (const [menuId, buttonId] of MENUS) {
    $(menuId).hidden = true;
    $(buttonId).setAttribute("aria-expanded", "false");
  }
}

function menuTrigger(buttonId) {
  const button = $(buttonId);
  return buttonId === "cloudMenuBtn" && !button.getClientRects().length
    ? $("cloudAuthBtn")
    : button;
}

let mobileNav;
let tabletNav;

let trackerSearchQuery = "";
let availableTodayOnly = false;
let priorityFilter = "all";
let prioritySort = false;

function setAvailableTodayOnly(value) {
  availableTodayOnly = value;
  clearTaskSelection();
  render();
}

function setPriorityFilter(value) {
  priorityFilter = PRIORITIES.includes(value) ? value : "all";
  clearTaskSelection();
  render();
}

function setPrioritySort(value) {
  prioritySort = value === true;
  render();
}

let navPref = null;
let drawerOpen = false;
let quickOpen = false;
let personalView = "";

function navExpanded() {
  return mobileNav.matches
    ? drawerOpen
    : navPref === null
      ? !tabletNav.matches
      : navPref === "open";
}

function syncNav() {
  hideSidebarTooltip();
  const open = navExpanded();
  document.body.classList.toggle("nav-expanded", open);
  document.body.classList.toggle("nav-mobile", mobileNav.matches);
  $("mnu").setAttribute("aria-expanded", String(open));
  $("sideBackdrop").hidden = !(mobileNav.matches && open);
  $("tb").inert = mobileNav.matches && !open;
}

let tooltipControl = null;
let tooltipTitle = "";

function hideSidebarTooltip() {
  if (tooltipControl && tooltipTitle && !tooltipControl.hasAttribute("title"))
    tooltipControl.title = tooltipTitle;
  tooltipControl = null;
  $("sidebarTooltip").hidden = true;
}

function showSidebarTooltip(control) {
  if (mobileNav.matches || navExpanded() || tooltipControl === control) return;
  hideSidebarTooltip();
  const label = control.getAttribute("aria-label") || control.title;
  if (!label) return;
  tooltipControl = control;
  tooltipTitle = control.title;
  control.removeAttribute("title");
  const tooltip = $("sidebarTooltip");
  const rect = control.getBoundingClientRect();
  tooltip.textContent = label;
  tooltip.style.left = `${rect.right + 8}px`;
  tooltip.hidden = false;
  tooltip.style.top = `${Math.max(4, Math.min(rect.top + (rect.height - tooltip.offsetHeight) / 2, innerHeight - tooltip.offsetHeight - 4))}px`;
}

function closeDrawer() {
  if (mobileNav.matches) {
    drawerOpen = false;
    syncNav();
  }
}

function syncWorkspaceViews() {
  $("quickLinksSameTab").checked = !!checklist.quickLinksSameTab;
  $("quickLinks").hidden = !quickOpen;
  const todo = personalView === "todo";
  $("app").hidden = quickOpen || (!!personalView && !todo);
  $("workspaceTitle").textContent = todo ? "To-do" : "Activities";
  $("vbtn").hidden = todo;
  $("addActivityMenu").hidden = todo;
  $("templateMenu").hidden = todo;
  if (todo || $("app").hidden) {
    $("templateMenu").open = false;
    $("setupNotice").hidden = true;
  }
  const edit = $("edit");
  const parent =
    todo || document.body.classList.contains("edit")
      ? $("trackerToolbar").querySelector(".page-actions")
      : $("workspaceMoreActions");
  if (edit.parentElement !== parent) {
    if (parent.id === "workspaceMoreActions") parent.prepend(edit);
    else parent.append(edit);
  }
  $("todoNav").classList.toggle("on", todo);
  $("todoNav").setAttribute("aria-pressed", String(todo));
  $("trackerToolbar").hidden = $("app").hidden;
  if (($("app").hidden || todo) && !$("vmenu").hidden) closeMenu();
  if ($("vacationPage").open) syncVacationSettings();
  notes.syncNotesView();
  quickLinks.drawLinks();
  $("quickNav").classList.toggle("on", quickOpen);
  $("quickNav").setAttribute("aria-pressed", String(quickOpen));
}

function syncSidebar() {
  const keys = Object.keys(CYCLES);
  const showHidden = keys.every((k) => activeProfileData.showHidden[k]);
  const showingAnyHidden = keys.some((k) => activeProfileData.showHidden[k]);
  $("sideHidden").checked = showHidden;
  $("sideHidden").indeterminate = showingAnyHidden && !showHidden;
  $("sideDone").checked = !!checklist.hideDone;
  $("availableTodayOnly").checked = availableTodayOnly;
  for (const button of $("vmenu").querySelectorAll("[data-priority-filter]"))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.priorityFilter === priorityFilter),
    );
  $("prioritySort").checked = prioritySort;
  $("sideHidden").disabled = !!trackerSearchQuery;
  $("sideDone").disabled = !!trackerSearchQuery;
  const filtersActive = !!(
    showingAnyHidden ||
    checklist.hideDone ||
    checklist.doneLast !== false ||
    availableTodayOnly ||
    priorityFilter !== "all" ||
    prioritySort
  );
  $("vbtn").classList.toggle("on", filtersActive);
  $("clearViewFilters").disabled = !filtersActive && !trackerSearchQuery;
  const trackerActive = !quickOpen && !personalView;
  const trackerNav = document.querySelector("[data-view=all]");
  trackerNav.classList.toggle("on", trackerActive);
  trackerNav.setAttribute("aria-pressed", String(trackerActive));
}

function searchTracker(query) {
  clearTaskSelection();
  trackerSearchQuery = query;
  render();
}

function clearSearch() {
  searchTracker("");
}

function setHideCompleted(hide) {
  checklist.hideDone = hide;
  save({ preserveUndo: true });
  render();
}

function resetTrackerFilters() {
  availableTodayOnly = false;
  priorityFilter = "all";
  prioritySort = false;
  if (
    checklist.hideDone ||
    checklist.doneLast !== false ||
    Object.keys(CYCLES).some((cycle) => activeProfileData.showHidden[cycle])
  ) {
    for (const cycle of Object.keys(CYCLES))
      activeProfileData.showHidden[cycle] = false;
    checklist.hideDone = false;
    checklist.doneLast = false;
    $("dlast").checked = false;
    save({ preserveUndo: true });
  }
  clearSearch();
  $("paletteOpen").focus();
}

const sidePaths = {
  runePixels:
    '<path fill="currentColor" fill-rule="evenodd" stroke="none" d="M8 1c2 1 4 0 6 1 4 1 6 5 6 9 0 1-.2 2-.6 3l-1.8-2c-.7 3 .8 5 3.4 6-2 .5-3.2.3-4.6-.4-2.1 2.7-5.1 4.6-9.4 5.4l1.7-3.4-2.8-.5 1.1-1.8-4-2.4 1.4-2.8 3.5.5 2-2.7-5 .9C5.2 7.5 7.1 4.8 11 4 9.5 3.6 8.5 2.5 8 1Zm2.2 6.2L8 8.7l2.6-.6 1-1.4-1.4.5Zm1.8 5.4-4.3 2.8-1.8-.5 1.8 1.3 4.3-3.6Z"/>',
  inst: '<path d="M12 3v12m-4-4 4 4 4-4M5 16v5h14v-5"/>',
  cloudAuthBtn:
    '<path d="M7 18h11a4 4 0 0 0 0-8 6 6 0 0 0-11-2 5 5 0 0 0 0 10z"/>',
  cloudMenuBtn: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  cloudRetry: '<path d="M20 7v5h-5m5 0a8 8 0 1 0-2 5"/>',
};

function showWorkspace(view, showQuickLinks = false) {
  trackerSearchQuery = "";
  quickOpen = showQuickLinks;
  personalView = view;
  if (document.body.classList.contains("edit")) $("edit").onclick();
  else render();
}

function openPersonal(view) {
  showWorkspace(view);
  closeDrawer();
}

let notes;
let quickLinks;

function initializeNavigation() {
  for (const [menuId, buttonId] of MENUS) {
    const button = $(buttonId);
    button.onclick = () => {
      const menu = $(menuId);
      const wasOpen = !menu.hidden;
      closeMenu();
      if (wasOpen || (buttonId === "charSwitch" && button.hidden)) return;
      menu.hidden = false;
      positionMenu(menu, menuTrigger(buttonId));
      button.setAttribute("aria-expanded", "true");
      if (menuId === "cloudMenu")
        menu
          .querySelector("button:not(:disabled)")
          ?.focus({ preventScroll: true });
    };
  }
  document.addEventListener("pointerdown", (e) => {
    if (
      MENUS.some(
        ([menuId, buttonId]) =>
          $(menuId).contains(e.target) || $(buttonId).contains(e.target),
      ) ||
      ($("cloudAuthBtn").contains(e.target) && !$("cloudMenuBtn").hidden)
    )
      return;
    closeMenu();
  });
  $("vbtn").addEventListener("click", () => {
    if (!$("vmenu").hidden)
      $("vmenu")
        .querySelector("input:not(:disabled)")
        ?.focus({ preventScroll: true });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const openMenu = MENUS.find(([menuId]) => !$(menuId).hidden);
    closeMenu();
    if (openMenu) menuTrigger(openMenu[1]).focus({ preventScroll: true });
    hideSidebarTooltip();
    if (!drawerOpen || document.querySelector("dialog[open]")) return;
    closeDrawer();
    $("mnu").focus();
  });
  mobileNav = matchMedia("(max-width: 700px)");
  tabletNav = matchMedia("(max-width: 1100px)");
  for (const control of $("tb").querySelectorAll("button[title],a[title]")) {
    if (control.closest(".cmenu")) continue;
    if (!control.hasAttribute("aria-label"))
      control.setAttribute("aria-label", control.title);
    control.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "touch") showSidebarTooltip(control);
    });
    control.addEventListener("pointerleave", () => {
      if (tooltipControl === control && !control.matches(":focus-visible"))
        hideSidebarTooltip();
    });
    control.addEventListener("focus", () => {
      if (control.matches(":focus-visible")) showSidebarTooltip(control);
    });
    control.addEventListener("blur", () => {
      if (tooltipControl === control) hideSidebarTooltip();
    });
  }
  $("tb").addEventListener("scroll", hideSidebarTooltip);
  $("tb").addEventListener("click", hideSidebarTooltip);
  $("mnu").onclick = () => {
    closeMenu();
    if (mobileNav.matches) drawerOpen = !drawerOpen;
    else navPref = navExpanded() ? "closed" : "open";
    syncNav();
  };
  $("sideBackdrop").onclick = () => {
    closeMenu();
    closeDrawer();
    $("mnu").focus();
  };
  mobileNav.addEventListener("change", () => {
    drawerOpen = false;
    closeMenu();
    syncNav();
  });
  tabletNav.addEventListener("change", syncNav);
  window.addEventListener("resize", () => {
    hideSidebarTooltip();
    closeMenu();
  });
  $("tb").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (
      b &&
      b.id !== "charSwitch" &&
      b.id !== "cloudMenuBtn" &&
      (b.id !== "cloudAuthBtn" || $("cloudMenuBtn").hidden)
    )
      closeDrawer();
  });
  $("cloudSignOut").addEventListener("click", closeDrawer);
  $("todoNav").onclick = () => openPersonal("todo");
  document.querySelector("[data-view=all]").onclick = () => showWorkspace("");
  $("quickNav").onclick = () => showWorkspace("", true);
  $("sideHidden").onchange = (e) => {
    for (const cycle of Object.keys(CYCLES)) {
      activeProfileData.showHidden[cycle] = e.target.checked;
    }
    save({ preserveUndo: true });
    render();
  };
  for (const button of $("vmenu").querySelectorAll("[data-priority-filter]"))
    button.onclick = () => setPriorityFilter(button.dataset.priorityFilter);
  $("clearViewFilters").onclick = () => {
    resetTrackerFilters();
    closeMenu();
    $("vbtn").focus();
  };
  $("prioritySort").onchange = (e) => setPrioritySort(e.target.checked);
  $("availableTodayOnly").onchange = (e) =>
    setAvailableTodayOnly(e.target.checked);
  $("sideDone").onchange = (e) => setHideCompleted(e.target.checked);
  syncNav();
}

function initializeTrackerNavigation() {
  $("searchReset").onclick = resetTrackerFilters;
  document.addEventListener("keydown", (e) => {
    if (
      quickOpen ||
      (personalView && personalView !== "todo") ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.target.closest("input,textarea,select,[contenteditable]") ||
      document.querySelector("dialog[open]")
    )
      return;
    if (e.key === "/") {
      e.preventDefault();
      $("paletteOpen").click();
    }
    if (e.key.toLowerCase() === "e" && !e.repeat) {
      e.preventDefault();
      $("edit").click();
    }
  });
  for (const b of document.querySelectorAll("[data-view]"))
    b.querySelector(".sideicon").innerHTML = ICO(UI_ICONS[b.dataset.view]);
}

function initializeSidebarIcons() {
  for (const [id, path] of Object.entries(sidePaths))
    $(id).querySelector(".sideicon").innerHTML = ICO(path);
}

function initializeWorkspaceViews() {
  notes = createNotesEditor({
    $,
    save,
    uid,
    esc,
    localDateFormat,
    askConfirm,
    getProfileData: () => activeProfileData,
    openNotesView: () => openPersonal("notes"),
    isNotesOpen: () => personalView === "notes",
  });
  quickLinks = createQuickLinks({
    $,
    getRoot: () => checklist,
    save,
    uid,
    esc,
    icon: ICO,
    askConfirm,
    markReorderTarget,
  });
}

export {
  clearSearch,
  closeDrawer,
  closeMenu,
  initializeNavigation,
  initializeSidebarIcons,
  initializeTrackerNavigation,
  initializeWorkspaceViews,
  notes,
  personalView,
  quickLinks,
  quickOpen,
  availableTodayOnly,
  priorityFilter,
  prioritySort,
  setPriorityFilter,
  setPrioritySort,
  setAvailableTodayOnly,
  resetTrackerFilters,
  searchTracker,
  setHideCompleted,
  trackerSearchQuery,
  syncWorkspaceViews,
  syncSidebar,
};
