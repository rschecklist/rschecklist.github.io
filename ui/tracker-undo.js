import { checklist } from "../core/state.js";
import { $ } from "./dom.js";

let undoEntry = null;
let toastTimer;

export function snapshotProfiles() {
  return {
    activeProfileId: checklist.current,
    profiles: JSON.stringify(checklist.profiles),
  };
}

function showUndoToast(message) {
  const entry = undoEntry;
  $("tmsg").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").classList.remove("show");
    if (entry?.oneTime && undoEntry === entry) clearUndo();
  }, 8000);
}

export function recordProfileUndo(message, snapshot = snapshotProfiles()) {
  undoEntry = snapshot;
  $("bulkUndo").hidden = true;
  showUndoToast(message);
}

export function recordOneTimeUndo(snapshot, message) {
  undoEntry = { ...snapshot, oneTime: true };
  showUndoToast(message);
}

export function recordBulkUndo(snapshot, oneTime = false) {
  undoEntry = { ...snapshot, bulk: true, oneTime };
}

export function hasBulkUndo() {
  return !!undoEntry?.bulk;
}

export function takeUndo(onlyOneTime = false) {
  const entry = undoEntry;
  if (onlyOneTime && !entry?.oneTime) return null;
  clearUndo();
  return entry;
}

export function clearUndo() {
  undoEntry = null;
}

export function clearUndoHistory() {
  clearUndo();
  $("bulkUndo").hidden = true;
  $("toast").classList.remove("show");
}

export function clearUndoOnSave() {
  if (undoEntry?.bulk) {
    clearUndo();
    $("bulkUndo").hidden = true;
  }
  if (undoEntry?.oneTime) {
    clearUndo();
    $("toast").classList.remove("show");
  }
}
