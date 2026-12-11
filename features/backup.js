import { UnsupportedProfileVersion } from "../core/migrations.js";
import { createDefaultProfile, checklist } from "../core/state.js";
import {
  CLOUD_CONFLICT_BACKUP_KEY,
  CLOUD_REFRESH_BACKUP_KEY,
  RecoveryArchiveError,
  announceSave,
  firstSetupPending,
  hasOriginalRecoveryData,
  inLocalRecovery,
  isStorageQuotaError,
  recoveryArchives,
  recoveryData,
  removeRecoveryArchive,
  restoreChecklist,
  withLocalWrite,
} from "../core/storage.js";
import {
  InvalidCatalogueData,
  InvalidCompletionData,
  cleanChecklist,
  cleanData,
  normalizeQuickLinks,
} from "../core/validation.js";
import { clearTaskSelection } from "./tracker.js";
import { recordProfileUndo, snapshotProfiles } from "../ui/tracker-undo.js";
import { $ } from "../ui/dom.js";

function encodeBackup(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

function showExport(raw) {
  $("tok").value = raw ?? encodeBackup(checklist);
  $("toggleLocalRecovery").textContent =
    raw === undefined ? "Show original saved data" : "Show checklist backup";
  $("copy").textContent =
    raw === undefined ? "Copy backup code" : "Copy saved data";
  $("downloadRecovery").hidden = raw === undefined;
  $("copyStatus").textContent = "";
}

function syncImportInput() {
  $("go").disabled = !$("imp").value.trim();
  $("err").hidden = true;
  $("restoreUnarchived").hidden = true;
  $("restoreUnarchived").onclick = null;
}

function readCloudRecovery() {
  try {
    return (
      localStorage.getItem(CLOUD_CONFLICT_BACKUP_KEY) ||
      localStorage.getItem(CLOUD_REFRESH_BACKUP_KEY) ||
      ""
    );
  } catch {
    return "";
  }
}

function openIO() {
  $("backupStatus").textContent = "";
  $("backupExport").hidden = $("defs").hidden = firstSetupPending;
  showExport();
  $("imp").value = "";
  $("loadCloudRecovery").hidden = !readCloudRecovery();
  syncImportInput();
  $("dlg").showModal();
}

function parseImport(text) {
  const t = text.replace(/^\uFEFF/, "").trim();
  if (t[0] === "{") return JSON.parse(t);
  const bytes = Uint8Array.from(atob(t), (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function initializeBackup({ applyTheme, renderProfiles, render, confirm }) {
  let exportedRaw;
  let archiveList;
  const invalidMessage = $("err").textContent;
  const archiveSelect = $("recoveryArchive");
  const deleteArchive = $("deleteRecoveryArchive");
  const restoreUnarchived = $("restoreUnarchived");

  function selectExport(raw) {
    exportedRaw = raw;
    showExport(raw);
  }

  function refreshArchiveList() {
    try {
      archiveList = recoveryArchives();
    } catch {
      archiveList = { entries: [] };
    }
    archiveSelect.replaceChildren(new Option("Select an archive", ""));
    for (const [index] of archiveList.entries.entries()) {
      archiveSelect.add(new Option(`Recovery copy ${index + 1}`, index), 1);
    }
    $("recoveryArchives").hidden = !archiveList.entries.length;
    deleteArchive.disabled = true;
    $("toggleLocalRecovery").hidden = recoveryData() === undefined;
  }

  async function restore(value, isRoot, scope, action, undoMessage) {
    const recovering = inLocalRecovery();
    const before = JSON.stringify(checklist);
    if (
      !(await confirm(
        firstSetupPending
          ? "Restore your saved checklist and progress?"
          : `Restoring this will replace ${scope}.` +
              (hasOriginalRecoveryData()
                ? " The original saved data will be archived."
                : ""),
        action,
        { destructive: true },
      ))
    )
      return;
    async function persist(allowUnarchived = false) {
      let snapshot;
      try {
        await withLocalWrite(() => {
          if (
            recovering !== inLocalRecovery() ||
            before !== JSON.stringify(checklist)
          )
            throw new Error(
              "The checklist changed. Review it and try restoring again.",
            );
          const restored = isRoot
            ? structuredClone(value)
            : structuredClone(checklist);
          if (!isRoot)
            restored.profiles[restored.current].data = structuredClone(value);
          if (!recovering && !firstSetupPending) snapshot = snapshotProfiles();
          restoreChecklist(restored, { allowUnarchived });
        });
      } catch (error) {
        if (error instanceof RecoveryArchiveError) {
          selectExport(recoveryData());
          restoreUnarchived.hidden = false;
          restoreUnarchived.onclick = async () => {
            if (
              await confirm(
                "This replaces the original saved data without a local archive. First copy or download the original above and verify you have it somewhere outside this browser.",
                "Replace without local archive",
                { destructive: true },
              )
            )
              await persist(true);
          };
          $("err").textContent =
            error.message +
            " Copy or download the original before choosing Replace without local archive.";
        } else {
          $("err").textContent = isStorageQuotaError(error)
            ? "There’s not enough space to restore this backup. Try a smaller backup, or export your current checklist before freeing up browser storage."
            : error.cause
              ? "Could not save the restored checklist. Check browser storage and try again. The original data is still available."
              : error.message;
        }
        $("err").hidden = false;
        return;
      }
      if (snapshot) recordProfileUndo(undoMessage, snapshot);
      clearTaskSelection();
      applyTheme();
      renderProfiles();
      render();
      $("dlg").close();
      announceSave();
    }
    await persist();
  }
  $("io").onclick = () => {
    exportedRaw = undefined;
    refreshArchiveList();
    openIO();
  };
  $("toggleLocalRecovery").onclick = () => {
    archiveSelect.value = "";
    deleteArchive.disabled = true;
    selectExport(exportedRaw === undefined ? recoveryData() : undefined);
  };
  archiveSelect.onchange = () => {
    deleteArchive.disabled = !archiveSelect.value;
    selectExport(archiveList.entries[archiveSelect.value]);
  };
  deleteArchive.onclick = async () => {
    const { raw } = archiveList;
    const index = Number(archiveSelect.value);
    if (
      !(await confirm(
        "Delete this local recovery archive? Download or copy it first if you need to keep it.",
        "Delete archive",
        { destructive: true },
      ))
    )
      return;
    try {
      await removeRecoveryArchive(index, raw);
      refreshArchiveList();
      selectExport(undefined);
      $("backupStatus").textContent = "Recovery archive deleted.";
    } catch (error) {
      refreshArchiveList();
      $("copyStatus").textContent = error.message;
    }
  };
  $("downloadRecovery").onclick = () => {
    if (exportedRaw === undefined) return;
    const address = URL.createObjectURL(
      new Blob([exportedRaw], { type: "text/plain" }),
    );
    const download = document.createElement("a");
    download.href = address;
    download.download = "rschecklist-recovery.txt";
    download.click();
    setTimeout(() => URL.revokeObjectURL(address), 1000);
    $("backupStatus").textContent =
      "Download requested. Check your browser’s downloads before replacing the original.";
  };
  $("close").onclick = () => $("dlg").close();
  $("dlg").addEventListener("close", () => {
    restoreUnarchived.onclick = null;
  });
  $("imp").oninput = syncImportInput;
  $("loadCloudRecovery").onclick = () => {
    const recovery = readCloudRecovery();
    if (!recovery) return;
    $("imp").value = recovery;
    syncImportInput();
    $("imp").focus();
  };
  $("copy").onclick = async () => {
    $("backupStatus").textContent = "";
    $("copyStatus").textContent = "";
    $("tok").select();
    let copied = false;
    try {
      await navigator.clipboard.writeText(exportedRaw ?? $("tok").value);
      copied = true;
    } catch {
      try {
        copied = document.execCommand("copy");
      } catch {}
    }
    if (copied)
      $("backupStatus").textContent =
        exportedRaw !== undefined ? "Recovery data copied" : "Backup copied";
    else
      $("copyStatus").textContent =
        "Couldn’t copy automatically. Copy the selected code manually.";
  };
  $("go").onclick = async () => {
    if ($("go").disabled) return;
    $("err").hidden = true;
    restoreUnarchived.hidden = true;
    let backup;
    let isRoot;
    try {
      backup = parseImport($("imp").value);
      isRoot = !!backup && Object.hasOwn(backup, "profiles");
      if (isRoot) {
        cleanChecklist(backup);
        normalizeQuickLinks(backup);
      } else cleanData(backup);
    } catch (error) {
      $("err").textContent =
        error instanceof UnsupportedProfileVersion
          ? "This backup was saved by a newer version. Update the app before restoring it."
          : error instanceof InvalidCompletionData ||
              error instanceof InvalidCatalogueData
            ? error.message + " Correct the backup or choose another copy."
            : invalidMessage;
      $("err").hidden = false;
      return;
    }
    const scope = isRoot
      ? "all characters and their checklist progress"
      : `the checklist and progress for “${checklist.profiles[checklist.current].name}”`;
    await restore(backup, isRoot, scope, "Restore backup", "Data imported");
  };
  $("defs").onclick = async () => {
    $("err").hidden = true;
    restoreUnarchived.hidden = true;
    await restore(
      createDefaultProfile(),
      false,
      `the tasks and progress for “${checklist.profiles[checklist.current].name}” with defaults`,
      "Reset checklist",
      "Reset to defaults",
    );
  };
}

export { initializeBackup };
