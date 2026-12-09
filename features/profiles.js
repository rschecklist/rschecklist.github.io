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
import { $, PEN, TRASH, askConfirm, esc } from "../ui/dom.js";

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
  const m = $("pmenu"),
    ids = Object.keys(checklist.profiles),
    many = ids.length > 1;
  const switchButton = $("charSwitch"),
    singleCharacter = $("singleCharacter");
  $("pname").textContent = singleCharacter.textContent = name;
  singleCharacter.hidden = true;
  $("charRename").hidden = many || !unnamed;
  switchButton.hidden = false;
  switchButton.title = "Switch character: " + name;
  switchButton.setAttribute("aria-label", switchButton.title);
  switchButton.setAttribute("aria-expanded", "false");
  $("bell").classList.toggle("on", !!checklist.notif);
  m.innerHTML = '<div class="mh">Character settings</div>';
  [checklist.current, ...ids.filter((id) => id !== checklist.current)].forEach(
    (id) => {
      const p = checklist.profiles[id],
        cur = id === checklist.current,
        r = document.createElement("div");
      r.className = "mi" + (cur ? " cur" : "");
      r.innerHTML = `<span class="sw"><span class="ck">${cur ? "✓" : ""}</span><span class="pnm">${esc(p.name)}</span></span><button class="a mr" title="Rename" aria-label="Rename ${esc(p.name)}">${PEN}</button>${many ? `<button class="a md" data-destructive title="Delete" aria-label="Delete ${esc(p.name)}">${TRASH}</button>` : ""}`;
      r.querySelector(".mr").onclick = () => openProfileDialog("ren", id);
      const d = r.querySelector(".md");
      if (d) d.onclick = () => deleteProfile(id);
      m.appendChild(r);
    },
  );
  const add = document.createElement("button");
  add.className = "mnew";
  add.textContent = "＋ Add character";
  add.onclick = () => openProfileDialog("new");
  m.appendChild(add);
  const sm = $("switchMenu");
  sm.hidden = true;
  sm.replaceChildren();
  sm.innerHTML = '<div class="mh">Switch character</div>';
  ids.forEach((id) => {
    const b = document.createElement("button");
    b.className = "sw";
    b.textContent =
      (id === checklist.current ? "✓ " : "") + checklist.profiles[id].name;
    b.onclick = () => switchProfile(id);
    sm.appendChild(b);
  });
  const addCharacter = document.createElement("button");
  addCharacter.className = "mnew";
  addCharacter.textContent = "Add character";
  addCharacter.onclick = () => {
    closeMenu();
    openProfileDialog("new");
  };
  sm.appendChild(addCharacter);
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
  $("charRename").onclick = () => openProfileDialog("ren", checklist.current);
}

function initializeProfileDialog() {
  const dialog = $("dlgP");
  const cloudStatus = $("cloudStatus");
  const cloudAuth = $("cloudAuthBtn");
  const cloudRetry = $("cloudRetry");
  const setupCloud = $("pSetupCloud");
  const setupBackup = $("pSetupBackup");
  let cloudRequested = false;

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
