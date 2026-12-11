import {
  selectProfile,
  createDefaultProfile,
  checklist,
  activeProfileData,
} from "../core/state.js";
import {
  announceSave,
  completeFirstSetup,
  firstSetupPending,
  save,
  saveTracker,
} from "../core/storage.js";
import { subs, uid } from "../core/tasks.js";
import { closeMenu } from "./navigation.js";
import { clearTaskSelection, render } from "./tracker.js";
import { clearUndo, recordProfileUndo } from "../ui/tracker-undo.js";
import { $, ICO, PEN, TRASH, askConfirm, esc } from "../ui/dom.js";

const USER = ICO(
  '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
);
const USERS = ICO(
  '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/><circle cx="9" cy="7" r="4"/>',
);
const PLUS = ICO('<path d="M12 5v14M5 12h14"/>');
const CHECK = ICO('<path d="m5 12 4 4L19 6"/>');

let profileDialogState = null;
let setupSaving = false;

function runePixelsUrl(name) {
  return (
    "https://runepixels.com/players/" +
    encodeURIComponent(String(name).trim().toLowerCase()) +
    "/skills"
  );
}

function renderProfiles() {
  const dialog = $("dlgP");
  if (firstSetupPending && !dialog.open) openProfileDialog("first");
  if (!firstSetupPending && dialog.hasAttribute("data-first-setup")) {
    dialog.close();
    dialog.removeAttribute("data-first-setup");
  }
  const rp = $("runePixels"),
    name = checklist.profiles[checklist.current].name;
  const unnamed = !name.trim() || name.trim().toLowerCase() === "main";
  const hideRunePixels = unnamed || /^Character \d+$/i.test(name.trim());
  rp.hidden = hideRunePixels;
  if (hideRunePixels) rp.removeAttribute("href");
  else rp.href = runePixelsUrl(name);
  rp.title = "View " + name + " on RunePixels (opens in new tab)";
  rp.setAttribute("aria-label", rp.title);
  const ids = Object.keys(checklist.profiles);
  const switchButton = $("charSwitch");
  $("pname").textContent = name;
  switchButton.hidden = false;
  switchButton.title = "Switch character: " + name;
  switchButton.setAttribute("aria-label", switchButton.title);
  $("switchMenu").hidden = true;
  $("bell").classList.toggle("on", !!checklist.notif);
  const sm = $("switchMenu");
  sm.innerHTML = '<div class="mh">Switch character</div>';
  ids.forEach((id) => {
    const b = document.createElement("button");
    const active = id === checklist.current;
    b.className = "sw";
    b.setAttribute("aria-current", String(active));
    b.innerHTML = `${USER}<span class="pnm">${esc(checklist.profiles[id].name)}</span>${active ? CHECK : ""}`;
    b.onclick = () => switchProfile(id);
    sm.appendChild(b);
  });
  const actions = document.createElement("div");
  actions.className = "character-menu-actions";
  const add = document.createElement("button");
  add.className = "sw";
  add.innerHTML = `${PLUS}<span>Add character</span>`;
  add.onclick = () => openProfileDialog("new");
  const manage = document.createElement("button");
  manage.className = "sw";
  manage.innerHTML = `${USERS}<span>Manage characters</span>`;
  manage.setAttribute("aria-haspopup", "dialog");
  manage.onclick = () => {
    closeMenu();
    $("dlgCharacters").showModal();
  };
  actions.append(add, manage);
  sm.appendChild(actions);
  renderCharacterList();
}

function renderCharacterList() {
  const list = $("characterList");
  const ids = Object.keys(checklist.profiles);
  list.replaceChildren();
  for (const id of [
    checklist.current,
    ...ids.filter((otherId) => otherId !== checklist.current),
  ]) {
    const profile = checklist.profiles[id];
    const active = id === checklist.current;
    const row = document.createElement("div");
    row.className = "character-card";
    const preset = { main: "Main", ironman: "Ironman" }[profile.data.preset];
    const subtitle = [preset, active ? "Active character" : ""]
      .filter(Boolean)
      .join(" · ");
    row.innerHTML = `<div class="character-card-heading"><span class="character-avatar">${USER}</span><div class="character-card-name"><strong>${esc(profile.name)}</strong>${subtitle ? `<small>${subtitle}</small>` : ""}</div></div><div class="character-card-actions"><button type="button" class="a character-rename" aria-label="Rename ${esc(profile.name)}">${PEN} Rename</button>${ids.length > 1 ? `<button type="button" class="a character-delete" aria-label="Delete ${esc(profile.name)}">${TRASH} Delete</button>` : ""}</div>`;
    row.querySelector(".character-rename").onclick = () =>
      openProfileDialog("ren", id);
    const remove = row.querySelector(".character-delete");
    if (remove) remove.onclick = () => deleteProfile(id);
    list.appendChild(row);
  }
}

function switchProfile(id) {
  closeMenu();
  if (id === checklist.current) return;
  $("toast").classList.remove("show");
  clearUndo();
  $("bulkMessage").textContent = "";
  clearTaskSelection();
  selectProfile(id);
  saveTracker();
  renderProfiles();
  render();
}

function openProfileDialog(mode, id) {
  if (firstSetupPending && mode !== "first") return;
  profileDialogState = { mode, id };
  closeMenu();
  const first = mode === "first";
  const dialog = $("dlgP");
  dialog.toggleAttribute("data-first-setup", first);
  $("pTitle").textContent = first
    ? "Welcome to RSChecklist"
    : mode === "ren"
      ? "Rename character"
      : "New character";
  if (first)
    $("pTitle").innerHTML =
      'Welcome to <span class="brand-rs">RS</span>Checklist';
  $("pWelcomeIcon").hidden =
    $("pWelcomeTagline").hidden =
    $("pSetupActions").hidden =
      !first;
  $("pCopyChoice").hidden = $("pC").hidden = first;
  $("pCopyChoice").querySelector("small").textContent =
    `Copy entries from ${checklist.profiles[checklist.current].name}`;
  $("pStart").hidden = mode === "ren";
  $("pHint").textContent = first
    ? "Choose a starting checklist. You can customise it anytime."
    : mode === "ren"
      ? "Update the name of this character."
      : "Create a separate checklist for another RuneScape character.";
  $("pSave").textContent = first
    ? "Get Started"
    : mode === "ren"
      ? "Save name"
      : "Create character";
  $("fP").querySelector("[value=main]").checked = true;
  $("pNameLabel").textContent =
    mode === "ren" ? "Character name" : "Character name (optional)";
  const name = $("pN");
  name.required = mode === "ren";
  name.placeholder = "Enter RSN";
  name.value = mode === "ren" ? checklist.profiles[id].name : "";
  $("pSetupError").textContent = "";
  dialog.showModal();
  if (first) $("pTitle").focus({ preventScroll: true });
  else name.select();
}

function createCharacter(name, start) {
  const data = createDefaultProfile(start === "copy" ? undefined : start);
  if (start === "copy") {
    for (const cycle of Object.keys(data.tasks)) {
      data.tasks[cycle] = activeProfileData.tasks[cycle].map((task) => ({
        ...JSON.parse(JSON.stringify(task)),
        id: uid(),
        subs: subs(task).map((subtask) => ({ ...subtask, id: uid() })),
      }));
    }
  }
  return { name, data };
}

async function deleteProfile(id) {
  if (Object.keys(checklist.profiles).length < 2) return;
  const p = checklist.profiles[id];
  if (
    !(await askConfirm(
      `Delete “${p.name}” and all its data?`,
      "Delete character",
      { destructive: true },
    ))
  )
    return;
  recordProfileUndo("Deleted “" + p.name + "”");
  delete checklist.profiles[id];
  if (checklist.current === id) {
    selectProfile(Object.keys(checklist.profiles)[0]);
    clearTaskSelection();
    saveTracker();
  } else {
    save();
  }
  renderProfiles();
  render();
  closeMenu();
}

function initializeProfileMenu() {
  $("charactersClose").onclick = () => $("dlgCharacters").close();
}

function initializeCatalogueTip() {
  const tip = $("catalogueTip");
  const menu = $("addActivityMenu");
  const trigger = menu.querySelector("summary");
  function position() {
    if (tip.hidden) return;
    const rect = trigger.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > innerHeight) {
      tip.hidden = true;
      return;
    }
    const left = Math.max(
      12,
      Math.min(rect.right - tip.offsetWidth, innerWidth - tip.offsetWidth - 12),
    );
    const below = rect.bottom + 10;
    const above =
      below + tip.offsetHeight > innerHeight &&
      rect.top >= tip.offsetHeight + 10;
    tip.style.left = `${left}px`;
    tip.style.top = `${above ? rect.top - tip.offsetHeight - 10 : below}px`;
    tip.style.setProperty(
      "--tip-arrow",
      `${Math.max(12, Math.min(rect.left + rect.width / 2 - left, tip.offsetWidth - 12))}px`,
    );
    tip.classList.toggle("above", above);
  }
  function dismiss(restoreFocus = false) {
    if (tip.hidden) return;
    tip.hidden = true;
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }
  $("catalogueTipClose").onclick = $("catalogueTipDone").onclick = () =>
    dismiss(true);
  menu.addEventListener("toggle", () => {
    if (menu.open) dismiss();
  });
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, { capture: true, passive: true });
  new ResizeObserver(position).observe($("workspace"));
  return () => {
    tip.hidden = false;
    position();
  };
}

function initializeProfileDialog() {
  const dialog = $("dlgP");
  const cloudStatus = $("cloudStatus");
  const cloudAuth = $("cloudAuthBtn");
  const cloudRetry = $("cloudRetry");
  const setupCloud = $("pSetupCloud");
  const setupBackup = $("pSetupBackup");
  let cloudRequested = false;
  const showCatalogueTip = initializeCatalogueTip();

  function syncSetupCloud() {
    const connected = !$("cloudMenuBtn").hidden;
    setupCloud.textContent = !cloudRetry.hidden
      ? cloudRetry.title
      : connected
        ? "Discord connected"
        : "Cloud sync";
    setupCloud.disabled =
      setupSaving || cloudAuth.disabled || (connected && cloudRetry.hidden);
    $("pSetupCloudStatus").textContent =
      cloudRequested || connected
        ? cloudStatus.title || cloudStatus.textContent
        : "";
  }

  const cloudObserver = new MutationObserver(syncSetupCloud);
  for (const control of [cloudStatus, cloudAuth, cloudRetry, $("cloudMenuBtn")])
    cloudObserver.observe(control, { attributes: true, childList: true });
  setupBackup.onclick = () => $("io").click();
  setupCloud.onclick = () => {
    cloudRequested = true;
    if (!navigator.onLine) {
      $("pSetupCloudStatus").textContent =
        "Cloud sync needs an internet connection.";
      return;
    }
    (cloudRetry.hidden ? cloudAuth : cloudRetry).click();
    syncSetupCloud();
  };
  dialog.addEventListener("cancel", (event) => {
    if (dialog.hasAttribute("data-first-setup")) event.preventDefault();
  });

  $("fP").onsubmit = async (e) => {
    const n = $("pN").value.trim();
    if (profileDialogState?.mode === "first") {
      e.preventDefault();
      if (setupSaving || !firstSetupPending) return;
      const start = $("fP").querySelector("[name=start]:checked").value;
      const getStarted = $("pSave");
      setupSaving =
        getStarted.disabled =
        $("pN").disabled =
        $("pStart").disabled =
        setupBackup.disabled =
          true;
      syncSetupCloud();
      $("pSetupError").textContent = "";
      try {
        await completeFirstSetup(createCharacter(n || "Character 1", start));
      } catch (error) {
        $("pSetupError").textContent = error.cause
          ? "Could not save your character. Check browser storage and try again."
          : error.message;
        return;
      } finally {
        setupSaving =
          getStarted.disabled =
          $("pN").disabled =
          $("pStart").disabled =
          setupBackup.disabled =
            false;
        syncSetupCloud();
      }
      renderProfiles();
      render();
      announceSave();
      if (["main", "ironman", "blank"].includes(start)) showCatalogueTip();
      return;
    }
    if (!profileDialogState || (profileDialogState.mode === "ren" && !n)) {
      e.preventDefault();
      return;
    }
    if (profileDialogState.mode === "ren") {
      checklist.profiles[profileDialogState.id].name = n;
      save();
      renderProfiles();
    } else {
      const id = "p" + uid();
      const start = $("fP").querySelector("[name=start]:checked").value;
      const names = new Set(
        Object.values(checklist.profiles).map((p) =>
          p.name.trim().toLowerCase(),
        ),
      );
      let number = 1;
      while (names.has(`character ${number}`)) number++;
      checklist.profiles[id] = createCharacter(
        n || `Character ${number}`,
        start,
      );
      clearTaskSelection();
      selectProfile(id);
      saveTracker();
      renderProfiles();
      render();
    }
  };
  $("pC").onclick = () => $("dlgP").close();
}

export {
  renderProfiles,
  initializeProfileDialog,
  initializeProfileMenu,
  openProfileDialog,
  switchProfile,
};
