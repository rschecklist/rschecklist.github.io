import { replaceChecklist, createDefaultProfile, checklist } from "./state.js";
import {
  cleanChecklist,
  InvalidCatalogueData,
  normalizeQuickLinks,
} from "./validation.js";
import { UnsupportedProfileVersion } from "./migrations.js";
import { reconcileTracker } from "./streaks.js";
import { clearUndoHistory, clearUndoOnSave } from "../ui/tracker-undo.js";
import { $, askConfirm } from "../ui/dom.js";

const KEY = "rschecklist-v2";
const CLOUD_CONFLICT_BACKUP_KEY = KEY + ".pre-cloud-backup";
const CLOUD_REFRESH_BACKUP_KEY = KEY + ".pre-cloud-refresh";
const LOCAL_RECOVERY_KEY = KEY + ".local-recovery";
const SYNC_FIELD = "_cloudSync";

class CloudMetadataError extends Error {}
class RecoveryArchiveError extends Error {}

function isStorageQuotaError(error) {
  return [error.name, error.cause?.name].some(
    (name) =>
      name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED",
  );
}

let recovery = null;
let writeFailed = false;
let savedRaw;
let savedData;
let savedSnapshot;
let profileMigrationPending = false;
let firstSetupPending = false;
let externalChange = false;
let conflict = false;

function warnBeforeLeaving(event) {
  event.preventDefault();
  event.returnValue = "";
}

function withLocalWrite(callback) {
  if (!navigator.locks)
    return Promise.reject(
      new Error("This browser cannot coordinate checklist saves"),
    );
  return navigator.locks.request(KEY, callback);
}

function unpack(raw) {
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value))
      return { data: raw };
    const metadata = value[SYNC_FIELD];
    delete value[SYNC_FIELD];
    return { data: JSON.stringify(value), metadata };
  } catch {
    return { data: raw };
  }
}

function currentStorage(raw = localStorage.getItem(KEY)) {
  return (
    savedRaw !== undefined &&
    (raw === savedRaw || unpack(raw).data === savedData)
  );
}

function assertCurrentStorage() {
  if (currentStorage()) return;
  externalChange = conflict = true;
  showLocalStatus();
  throw new Error("The checklist changed in another tab");
}

function cloudState(raw = localStorage.getItem(KEY)) {
  const { metadata } = unpack(raw);
  // Legacy markers were written separately and cannot attest to this copy.
  if (
    !metadata ||
    !(
      metadata.owner === null ||
      (typeof metadata.owner === "string" && metadata.owner)
    ) ||
    !(
      metadata.revision === null ||
      (metadata.owner &&
        Number.isSafeInteger(metadata.revision) &&
        metadata.revision > 0)
    ) ||
    typeof metadata.dirty !== "boolean"
  )
    return { owner: null, revision: null, dirty: raw !== null };
  return {
    owner: metadata.owner,
    revision: metadata.revision,
    dirty: metadata.dirty,
  };
}

function writeStored(data, metadata) {
  const raw = JSON.stringify({ ...JSON.parse(data), [SYNC_FIELD]: metadata });
  localStorage.setItem(KEY, raw);
  savedRaw = raw;
  savedData = data;
}

function writeChecklist(
  serialized,
  metadata = { ...cloudState(), dirty: true },
) {
  writeStored(serialized, metadata);
  savedSnapshot = serialized;
  profileMigrationPending = false;
  firstSetupPending = false;
  externalChange = conflict = writeFailed = false;
}

function updateCloudState(guard, update) {
  return withLocalWrite(() => {
    if (firstSetupPending || !guard() || !currentStorage()) return false;
    const state = cloudState();
    const next = update(state, savedSnapshot);
    if (!next) return false;
    if (
      savedData !== null &&
      JSON.stringify(state) === JSON.stringify(next) &&
      unpack(localStorage.getItem(KEY)).metadata !== undefined
    )
      return true;
    try {
      writeStored(savedData ?? savedSnapshot, next);
    } catch (error) {
      throw new CloudMetadataError(
        "Could not save cloud sync status. Export a backup from Backup & Restore, free browser storage, then select Retry.",
        { cause: error },
      );
    }
    return true;
  });
}

function hasSavedChecklist() {
  return savedData !== null;
}

function singleProfile(data) {
  return { current: "p1", profiles: { p1: { name: "Main", data } } };
}

function hasRecoveryCopies() {
  return [
    LOCAL_RECOVERY_KEY,
    CLOUD_CONFLICT_BACKUP_KEY,
    CLOUD_REFRESH_BACKUP_KEY,
  ].some((key) => localStorage.getItem(key) !== null);
}

function showLocalStatus() {
  if (conflict) window.addEventListener("beforeunload", warnBeforeLeaving);
  const status = $("localSaveError");
  if (!status) return;
  const text = [
    conflict
      ? "Another tab saved a different checklist. Export a backup from Backup & Restore to keep this tab’s edits, then load the saved copy."
      : recovery?.message,
    !navigator.locks
      ? "Saving and character setup are unavailable because Web Locks is unavailable here. Open RSChecklist over HTTPS in an up-to-date browser with Web Locks support. If you have checklist data here, export it from Backup & Restore and import it in the supported browser."
      : "",
    navigator.locks && writeFailed && !conflict && !recovery
      ? "Your changes could not be saved. Open Backup & Restore and export a backup before closing this tab."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  $("resolveLocalConflict").hidden = !conflict;
  status.hidden = !text;
  if (status.textContent !== text) status.textContent = text;
}

function load(observed, preserveOnInvalid = false) {
  let raw;
  let data;
  let loaded;
  let nextRecovery = null;
  let migrated = false;
  let needsSetup = false;
  try {
    raw = observed === undefined ? localStorage.getItem(KEY) : observed;
    data = unpack(raw).data;
    if (raw !== null) {
      const saved = JSON.parse(data);
      loaded = cleanChecklist(
        saved &&
          Object.hasOwn(saved, "tasks") &&
          !Object.hasOwn(saved, "profiles")
          ? singleProfile(saved)
          : saved,
      );
      normalizeQuickLinks(loaded);
      migrated = replaceChecklist(loaded);
    } else if (hasRecoveryCopies()) {
      nextRecovery = {
        raw: null,
        message:
          "Recovery data is available. Open Backup & Restore to review it.",
      };
    } else if (navigator.locks) {
      const probe = KEY + ".setup-probe";
      localStorage.setItem(probe, "1");
      localStorage.removeItem(probe);
      needsSetup = true;
    }
  } catch (error) {
    if (preserveOnInvalid) return false;
    const message =
      raw == null
        ? "Browser storage is unavailable. Reload when storage is available."
        : error instanceof UnsupportedProfileVersion
          ? "This checklist was saved by a newer version. Update the app or export the original data from Backup & Restore."
          : error instanceof InvalidCatalogueData
            ? `${error.message} Export the original data or restore a backup from Backup & Restore.`
            : error instanceof SyntaxError
              ? "The saved checklist could not be read as JSON. Export the original data or restore a backup from Backup & Restore."
              : "The saved checklist contains invalid data. Export the original data or restore a backup from Backup & Restore.";
    nextRecovery = { raw, message };
    loaded = null;
  }
  if (!loaded) {
    if (preserveOnInvalid) return false;
    loaded = singleProfile(
      createDefaultProfile(needsSetup ? "blank" : undefined),
    );
    if (needsSetup) loaded.theme = "dark";
    normalizeQuickLinks(loaded);
    replaceChecklist(loaded);
  }
  savedRaw = raw;
  savedData = data;
  savedSnapshot = JSON.stringify(loaded);
  profileMigrationPending = migrated;
  firstSetupPending = needsSetup;
  recovery = nextRecovery;
  externalChange = conflict = writeFailed = false;
  window.removeEventListener("beforeunload", warnBeforeLeaving);
  showLocalStatus();
  return true;
}

function localSaveBlocked() {
  try {
    return (
      !!recovery ||
      !navigator.locks ||
      writeFailed ||
      conflict ||
      !currentStorage() ||
      JSON.stringify(checklist) !== savedSnapshot
    );
  } catch {
    return true;
  }
}

function inLocalRecovery() {
  return !!recovery;
}

function hasOriginalRecoveryData() {
  return typeof recovery?.raw === "string";
}

function recoveryData() {
  if (hasOriginalRecoveryData()) return recovery.raw;
  try {
    return recoveryArchives().entries.at(-1);
  } catch {
    return undefined;
  }
}

function recoveryArchives() {
  const raw = localStorage.getItem(LOCAL_RECOVERY_KEY);
  const entries = raw === null ? [] : JSON.parse(raw);
  if (
    !Array.isArray(entries) ||
    entries.some((entry) => typeof entry !== "string")
  )
    throw new RecoveryArchiveError(
      "The local recovery archive cannot be read.",
    );
  return { raw, entries };
}

function removeRecoveryArchive(index, observed) {
  return withLocalWrite(() => {
    const { raw, entries } = recoveryArchives();
    if (raw !== observed || !Object.hasOwn(entries, index))
      throw new RecoveryArchiveError(
        "Recovery archives changed. Select a copy and try again.",
      );
    entries.splice(index, 1);
    if (entries.length)
      localStorage.setItem(LOCAL_RECOVERY_KEY, JSON.stringify(entries));
    else localStorage.removeItem(LOCAL_RECOVERY_KEY);
  });
}

function archiveRecovery(original) {
  try {
    const { raw, entries } = recoveryArchives();
    if (entries.includes(original)) return;
    localStorage.setItem(
      LOCAL_RECOVERY_KEY,
      JSON.stringify([...entries, original]),
    );
    return () => {
      if (raw === null) localStorage.removeItem(LOCAL_RECOVERY_KEY);
      else localStorage.setItem(LOCAL_RECOVERY_KEY, raw);
    };
  } catch (error) {
    throw new RecoveryArchiveError(
      isStorageQuotaError(error)
        ? "Browser storage is full and cannot hold a recovery archive."
        : "Could not create a local recovery archive.",
      { cause: error },
    );
  }
}

function persistReplacement(
  value,
  backupKey,
  metadata,
  allowUnarchived = false,
) {
  assertCurrentStorage();
  const serialized = JSON.stringify(value);
  if (recovery) {
    // Verify that another tab has not replaced the original since it was read.
    if (
      recovery.raw === undefined ||
      localStorage.getItem(KEY) !== recovery.raw
    )
      throw new Error("Reload the app before restoring this checklist");
    metadata ??= { owner: null, revision: null, dirty: true };
  }
  const previousBackup = backupKey ? localStorage.getItem(backupKey) : null;
  const backup = backupKey ? JSON.stringify(checklist) : null;
  const undoArchive =
    hasOriginalRecoveryData() &&
    !allowUnarchived &&
    archiveRecovery(recovery.raw);
  try {
    if (backupKey) localStorage.setItem(backupKey, backup);
    writeChecklist(serialized, metadata);
  } catch (error) {
    // Restore the previous backup if this operation still owns the backup slot.
    if (backupKey && localStorage.getItem(backupKey) === backup) {
      if (previousBackup === null) localStorage.removeItem(backupKey);
      else localStorage.setItem(backupKey, previousBackup);
    }
    if (undoArchive) undoArchive();
    if (undoArchive && isStorageQuotaError(error))
      throw new RecoveryArchiveError(
        "Browser storage cannot hold both the recovery archive and the restored checklist.",
        { cause: error },
      );
    throw new Error("Could not save the restored checklist", { cause: error });
  }
  writeFailed = false;
  recovery = null;
  window.removeEventListener("beforeunload", warnBeforeLeaving);
  showLocalStatus();
}

function announceSave() {
  window.dispatchEvent(new CustomEvent("rschecklist:save"));
}

function restoreChecklist(
  value,
  { backupKey, metadata, allowUnarchived } = {},
) {
  replaceChecklist(value, (prepared) => {
    reconcileTracker(new Date(), prepared);
    persistReplacement(prepared, backupKey, metadata, allowUnarchived);
  });
}

function completeFirstSetup(character) {
  return withLocalWrite(() => {
    if (
      !firstSetupPending ||
      localStorage.getItem(KEY) !== null ||
      hasRecoveryCopies()
    )
      throw new Error(
        "Saved checklist data is now available. Reopen the app before creating a character.",
      );
    const value = structuredClone(checklist);
    value.profiles[value.current] = character;
    restoreChecklist(value);
  });
}

async function save({ preserveUndo = false } = {}) {
  if (firstSetupPending) return false;
  if (JSON.stringify(checklist) !== savedSnapshot)
    window.addEventListener("beforeunload", warnBeforeLeaving);
  if (recovery) return false;
  if (!preserveUndo) clearUndoOnSave();
  try {
    await withLocalWrite(() => {
      assertCurrentStorage();
      const serialized = JSON.stringify(checklist);
      const migrationOnly =
        profileMigrationPending && serialized === savedSnapshot;
      const changed =
        serialized !== savedSnapshot ||
        profileMigrationPending ||
        savedRaw === null ||
        writeFailed;
      if (changed)
        writeChecklist(serialized, migrationOnly ? cloudState() : undefined);
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      showLocalStatus();
      if (changed) announceSave();
    });
    return true;
  } catch {
    writeFailed = true;
    showLocalStatus();
    window.dispatchEvent(new CustomEvent("rschecklist:save-failed"));
    return false;
  }
}

function watchChecklistStorage(refreshView) {
  function refresh(raw, preserveOnInvalid) {
    if (!load(raw, preserveOnInvalid)) {
      conflict = true;
      showLocalStatus();
      return;
    }
    clearUndoHistory();
    refreshView();
    window.dispatchEvent(new CustomEvent("rschecklist:external-save"));
    if (profileMigrationPending) save({ preserveUndo: true });
  }

  function refreshIfClean() {
    if (!externalChange || conflict || document.hidden) return;
    let raw;
    try {
      raw = localStorage.getItem(KEY);
      if (raw === savedRaw) {
        externalChange = false;
        return;
      }
      if (!recovery && currentStorage(raw)) {
        if (cloudState(savedRaw).owner !== cloudState(raw).owner)
          clearUndoHistory();
        savedRaw = raw;
        externalChange = false;
        window.dispatchEvent(new CustomEvent("rschecklist:external-save"));
        return;
      }
    } catch {
      return;
    }
    if (JSON.stringify(checklist) !== savedSnapshot) {
      conflict = true;
      showLocalStatus();
      return;
    }
    if (
      document.querySelector("dialog[open]:not([data-first-setup])") ||
      document.body.classList.contains("edit") ||
      (!firstSetupPending &&
        document.activeElement?.closest("input,textarea,[contenteditable]"))
    )
      return;
    refresh(raw, !firstSetupPending);
  }

  window.addEventListener("storage", (event) => {
    if (
      event.storageArea !== localStorage ||
      (event.key !== KEY && event.key !== null)
    )
      return;
    externalChange = true;
    refreshIfClean();
  });
  window.addEventListener("focus", refreshIfClean);
  document.addEventListener("visibilitychange", refreshIfClean);
  setInterval(refreshIfClean, 1000);

  $("resolveLocalConflict").onclick = async () => {
    try {
      const observed = localStorage.getItem(KEY);
      const draft = JSON.stringify(checklist);
      if (
        !(await askConfirm(
          "Load the checklist saved by another tab? This discards the edits in this tab. To keep them, cancel and copy a backup from Backup & Restore first.",
          "Discard edits and load saved copy",
          { destructive: true },
        ))
      )
        return;
      if (
        observed !== localStorage.getItem(KEY) ||
        draft !== JSON.stringify(checklist)
      ) {
        window.rsNotice(
          "The checklist changed again. Review your edits before trying again.",
          "error",
        );
        return;
      }
      refresh(observed);
    } catch {
      window.rsNotice(
        "Could not read the saved checklist. Open Backup & Restore and export this tab’s edits before closing it.",
        "error",
      );
    }
  };
}

function saveTracker(now) {
  if (!automaticSaveBlocked()) reconcileTracker(now);
  return save();
}

function automaticSaveBlocked() {
  return firstSetupPending || externalChange || conflict;
}

export {
  CLOUD_CONFLICT_BACKUP_KEY,
  CLOUD_REFRESH_BACKUP_KEY,
  CloudMetadataError,
  RecoveryArchiveError,
  KEY,
  announceSave,
  automaticSaveBlocked,
  cloudState,
  completeFirstSetup,
  firstSetupPending,
  hasOriginalRecoveryData,
  hasSavedChecklist,
  inLocalRecovery,
  isStorageQuotaError,
  load,
  localSaveBlocked,
  persistReplacement,
  profileMigrationPending,
  recoveryArchives,
  recoveryData,
  removeRecoveryArchive,
  restoreChecklist,
  save,
  saveTracker,
  updateCloudState,
  watchChecklistStorage,
  withLocalWrite,
};
