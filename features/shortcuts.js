import { checklist, activeProfileData } from "../core/state.js";
import { save } from "../core/storage.js";
import { isTaskSkipped, subs } from "../core/tasks.js";
import { CYCLES } from "../data/defaults.js";
import { initializeCommandPalette } from "./command-palette.js";
import {
  closeDrawer,
  closeMenu,
  notes,
  quickLinks,
  searchTracker,
} from "./navigation.js";
import { noteText } from "./note-content.js";
import { safeURL } from "../core/urls.js";
import { openProfileDialog, switchProfile } from "./profiles.js";
import { applyTheme } from "./settings.js";
import { openNewEntry } from "./tracker.js";
import { vacationActive } from "../core/resets.js";
import { $, ICO, UI_ICONS } from "../ui/dom.js";

const menuIcons = {
  tracker: UI_ICONS.all,
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  entry:
    '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  character:
    '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  appearance: '<path d="M20 16A9 9 0 0 1 8 4a9 9 0 1 0 12 12Z"/>',
};

function actionClose() {
  $("actionMenu").hidden = true;
  $("actionToggle").setAttribute("aria-expanded", "false");
}

let visualViewport;

function syncKeyboardViewport() {
  const keyboardOpen =
    Math.abs(visualViewport.scale - 1) < 0.01 &&
    innerHeight - visualViewport.height > 100;
  document.body.classList.toggle("keyboard-open", keyboardOpen);
  if (keyboardOpen) {
    document.body.style.setProperty(
      "--keyboard-viewport-height",
      `${visualViewport.height}px`,
    );
    document.body.style.setProperty(
      "--keyboard-viewport-top",
      `${visualViewport.offsetTop}px`,
    );
    actionClose();
  }
}

function syncQuickActions() {
  const show = checklist.showQuickActions !== false;
  $("showQuickActions").checked = show;
  $("quickActions").hidden = !show;
  if (!show) actionClose();
}

function getPaletteCommands() {
  const nav = () => {
    document.querySelector('[data-view="all"]').click();
    closeDrawer();
  };
  const jump = (k, t, sub) => {
    nav();
    searchTracker(t.name);
    const row = [
      ...document.querySelectorAll(
        `#app section[data-k="${k}"] li[data-task-id]`,
      ),
    ].find((el) => el.dataset.taskId === String(t.id));
    if (row) {
      row.scrollIntoView({ block: "center" });
      const target = sub
        ? [...row.querySelectorAll(".subitem")][subs(t).indexOf(sub)]
        : row.querySelector(".dc, .activity-unhide, .sc");
      if (target && !target.disabled) target.focus({ preventScroll: true });
      else if (isTaskSkipped(t, activeProfileData.cycle[k]))
        row.querySelector(".activity-row-menu summary")?.focus({
          preventScroll: true,
        });
      row.classList.add("pal-highlight");
      setTimeout(() => row.classList.remove("pal-highlight"), 1800);
    }
  };
  const out = [];
  const add = (id, name, group, run, extra, icon) =>
    out.push({ id, name, group, run, extra, icon });
  add("nav:all", "Activities", "Navigation", nav, "all checklist", "tracker");
  add(
    "todo",
    "To-do",
    "Navigation",
    () => $("todoNav").click(),
    "tasks goals",
    "entry",
  );
  add(
    "notes",
    "Notes",
    "Workspace",
    notes.openNotes,
    "notes personal",
    "notes",
  );
  add(
    "newnote",
    "New note",
    "Actions",
    notes.newNote,
    "create quick note",
    "add",
  );
  for (const n of notes.noteItems())
    add(
      "note:" + n.id,
      n.title || "Untitled note",
      "Notes",
      () => notes.showNote(n.id),
      noteText(n.html),
      "notes",
    );

  add(
    "links",
    "Quick Links",
    "Navigation",
    () => {
      $("quickNav").click();
      closeDrawer();
    },
    "bookmarks websites",
    "links",
  );
  for (const x of quickLinks.links()) {
    const u = safeURL(x.url);
    if (u)
      add(
        "link:" + x.id,
        x.name,
        "Quick Links",
        () => {
          if (quickLinks.quickLinkTarget() === "_self")
            window.location.assign(u);
          else window.open(u, "_blank", "noopener,noreferrer");
        },
        u,
        "links",
      );
  }
  for (const k of Object.keys(CYCLES)) {
    if (!vacationActive())
      add(
        "new:" + k,
        "Add entry · " + CYCLES[k].title,
        "Actions",
        () => {
          nav();
          openNewEntry(k);
        },
        "new task create",
        "add",
      );
    for (const t of activeProfileData.tasks[k]) {
      const status = isTaskSkipped(t, activeProfileData.cycle[k])
        ? " · Skipped this reset"
        : activeProfileData.done[k][t.id]
          ? " · Completed"
          : "";
      const group = CYCLES[k].title + status + (t.hidden ? " · Hidden" : "");
      add(
        "task:" + k + ":" + t.id,
        t.name,
        group,
        () => jump(k, t),
        t.note || "",
        "entry",
      );
      for (const sub of subs(t))
        add(
          "sub:" + k + ":" + t.id + ":" + sub.id,
          sub.name,
          group + " · " + t.name,
          () => jump(k, t, sub),
          sub.note || "",
          "entry",
        );
    }
  }
  for (const [id, p] of Object.entries(checklist.profiles))
    add(
      "char:" + id,
      p.name,
      "Switch character" + (id === checklist.current ? " · Current" : ""),
      () => {
        nav();
        switchProfile(id);
      },
      "profile account",
      "character",
    );
  add(
    "newchar",
    "Add character",
    "Actions",
    () => openProfileDialog("new"),
    "profile",
    "add",
  );
  if (!vacationActive())
    add(
      "manage",
      "Select activities",
      "Actions",
      () => {
        nav();
        if (!document.body.classList.contains("edit")) $("edit").click();
      },
      "edit tasks",
      "entry",
    );
  add(
    "vacation",
    "Vacation mode",
    "Navigation",
    () => $("vacationNav").click(),
    "pause protect streak",
    "vacation",
  );
  add(
    "theme",
    "Site settings",
    "Settings",
    () => $("theme").click(),
    "theme accent colour appearance celebrations quick actions reset countdowns streak summary task notes inline",
    "settings",
  );
  for (const theme of ["dark", "light", "auto"])
    add(
      "theme:" + theme,
      theme === "auto" ? "Use system theme" : "Use " + theme + " mode",
      "Appearance",
      () => {
        checklist.theme = theme;
        save();
        applyTheme();
      },
      "theme",
      "appearance",
    );
  add(
    "backup",
    "Backup & Restore",
    "Settings",
    () => $("io").click(),
    "export import settings",
    "backup",
  );
  return out;
}

function getPaletteSearchCommand(raw) {
  const match = raw.match(/^(wiki|pvme)\s+(\S.*)$/i);
  if (!match) return;
  const [, provider, term] = match;
  if (provider.toLowerCase() === "wiki") {
    return {
      id: "wiki-search",
      name: "Search Wiki: " + term,
      group: "RuneScape Wiki",
      icon: "search",
      run: () =>
        window.open(
          "https://runescape.wiki/w/Special:Search?search=" +
            encodeURIComponent(term),
          "_blank",
          "noopener,noreferrer",
        ),
    };
  }
  return {
    id: "pvme-search",
    name: "Search PvME: " + term,
    group: "PvM Encyclopedia",
    icon: "search",
    run: () =>
      window.open(
        "https://pvme.io/?q=" + encodeURIComponent(term),
        "_blank",
        "noopener,noreferrer",
      ),
  };
}

function initializeQuickActions() {
  for (const [name, id] of Object.entries({
    notes: "notesNav",
    links: "quickNav",
    vacation: "vacationNav",
    settings: "theme",
    backup: "io",
  })) {
    menuIcons[name] = $(id).querySelector("svg").innerHTML;
  }
  for (const [action, icon] of Object.entries({
    search: "search",
    notes: "notes",
    add: "add",
    wiki: "search",
    links: "links",
  })) {
    $("actionMenu").querySelector(
      `[data-action="${action}"] .action-icon`,
    ).innerHTML = ICO(menuIcons[icon]);
  }
  const appleKeyboard = /Mac|iPhone|iPad|iPod/i.test(
    navigator.userAgentData?.platform || navigator.platform,
  );
  const searchShortcut = appleKeyboard ? "⌘ + K" : "Ctrl + K";
  $("quickSearchShortcut").textContent = searchShortcut;
  const paletteButton = $("paletteOpen");
  paletteButton.querySelector("kbd").textContent = searchShortcut;
  paletteButton.title = "Command palette (" + searchShortcut + ")";
  paletteButton.setAttribute(
    "aria-keyshortcuts",
    appleKeyboard ? "Meta+K" : "Control+K",
  );
  visualViewport = window.visualViewport;
  visualViewport?.addEventListener("resize", syncKeyboardViewport);
  visualViewport?.addEventListener("scroll", syncKeyboardViewport);
  $("actionToggle").onclick = () => {
    const open = $("actionMenu").hidden;
    $("actionMenu").hidden = !open;
    $("actionToggle").setAttribute("aria-expanded", String(open));
  };
  document.addEventListener("click", (e) => {
    if (!$("quickActions").contains(e.target)) actionClose();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") actionClose();
  });
  $("actionMenu").onclick = (e) => {
    const a = e.target.closest("[data-action]")?.dataset.action;
    if (!a) return;
    actionClose();
    if (a === "notes") {
      notes.newNote();
    } else if (a === "links") {
      $("quickNav").click();
      closeDrawer();
    } else if (a === "add") {
      document.querySelector('[data-view="all"]').click();
      openNewEntry("daily");
    } else {
      $("paletteOpen").click();
      if (a === "wiki") {
        $("palQuery").value = "wiki ";
        $("palQuery").dispatchEvent(new Event("input"));
      }
    }
  };
}

function initializeShortcuts() {
  initializeCommandPalette({
    $,
    closeMenu,
    closeDrawer,
    getCommands: getPaletteCommands,
    getSearchCommand: getPaletteSearchCommand,
    renderIcon: (name) => ICO(menuIcons[name]),
  });
}

export { initializeQuickActions, initializeShortcuts, syncQuickActions };
