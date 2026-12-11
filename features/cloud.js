import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  TABLE,
} from "../data/config.js";
import {
  CLOUD_CONFLICT_BACKUP_KEY,
  CLOUD_REFRESH_BACKUP_KEY,
  CloudMetadataError,
  RecoveryArchiveError,
  cloudState,
  firstSetupPending,
  hasOriginalRecoveryData,
  hasSavedChecklist,
  inLocalRecovery,
  localSaveBlocked,
  updateCloudState,
  withLocalWrite,
} from "../core/storage.js";
import {
  UnsupportedProfileVersion,
  checkChecklistVersion,
} from "../core/migrations.js";
import { createDefaultProfile } from "../core/state.js";
import { askConfirm } from "../ui/dom.js";
import { prepareCloudChecklist } from "./cloud-state.js";
import {
  InvalidCatalogueData,
  InvalidCompletionData,
  normalizeQuickLinks,
} from "../core/validation.js";
import { clearUndoHistory } from "../ui/tracker-undo.js";

function comparableChecklist(value) {
  return JSON.stringify(value, (_, entry) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.keys(entry)
            .sort()
            .map((key) => [key, entry[key]]),
        )
      : entry,
  );
}

function unusedChecklist(root) {
  if (Object.keys(root.profiles).length !== 1) return false;
  const profile = root.profiles[root.current];
  if (
    profile.name !== "Character 1" ||
    !["main", "ironman", "full", "blank"].includes(profile.data.preset)
  )
    return false;
  const expected = {
    current: root.current,
    profiles: {
      [root.current]: {
        name: "Character 1",
        data: createDefaultProfile(profile.data.preset),
      },
    },
    theme: "dark",
  };
  normalizeQuickLinks(expected);
  const comparable = (value) => {
    const copy = structuredClone(value);
    const data = copy.profiles[copy.current].data;
    for (const entries of Object.values(data.tasks)) {
      for (const task of entries) {
        delete task.id;
        for (const subtask of task.subs) delete subtask.id;
      }
    }
    for (const cycle of Object.keys(data.cycle)) data.cycle[cycle] = 0;
    return comparableChecklist(copy);
  };
  return comparable(root) === comparable(expected);
}

function editingChecklist() {
  return (
    document.querySelector("dialog[open]:not([data-first-setup])") ||
    document.body.classList.contains("edit") ||
    (document.activeElement?.closest("input,textarea,[contenteditable]") &&
      !document.activeElement.closest("[data-first-setup]"))
  );
}

function invalidCloudChecklist(error) {
  return (
    error instanceof UnsupportedProfileVersion ||
    error instanceof InvalidCompletionData ||
    error instanceof InvalidCatalogueData
  );
}

export function initializeCloudSync(createClient, confirm = askConfirm) {
  const btn = document.getElementById("cloudAuthBtn");
  const statusEl = document.getElementById("cloudStatus");
  const retryButton = document.getElementById("cloudRetry");
  const configured =
    SUPABASE_URL.includes("YOUR_PROJECT_REF") === false &&
    SUPABASE_PUBLISHABLE_KEY !== "YOUR_SUPABASE_PUBLISHABLE_KEY";
  let supabase = null;
  let activeUser = null;
  let saveTimer = null;
  let loadedUser = null;
  let syncReady = false;
  let remoteRevision = null;
  let refreshing = false;
  let localEdits = 0;

  let sessionGeneration = 0;
  let authUserId;
  let authEvents = 0;
  let lastSync = null;
  let retryTimer = null;
  let pending = false;
  let uploading = false;
  let retryAction = null;
  let manuallyPaused = false;
  function recheckChecklist() {
    syncReady = false;
    loadedUser = null;
    status(
      "paused",
      "Review the device checklist, then retry cloud sync",
      retrySync,
    );
  }
  function sessionCurrent(id, generation) {
    return (
      generation === sessionGeneration &&
      activeUser?.id === id &&
      (authUserId === undefined || authUserId === id)
    );
  }
  function snapshotGuard(current) {
    const start = localEdits;
    const snapshot = JSON.stringify(localSnapshot());
    return () =>
      current() &&
      start === localEdits &&
      snapshot === JSON.stringify(localSnapshot());
  }
  async function chooseChecklist() {
    const dialog = document.getElementById("cloudConflictDialog");
    if (dialog.open || editingChecklist() || document.hidden) return null;
    dialog.returnValue = "cancel";
    const choice = await new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue), {
        once: true,
      });
      dialog.showModal();
    });
    if (choice === "cloud") return false;
    if (choice !== "device") return null;
    return (await confirm(
      "Replace the existing cloud checklist with this device’s checklist? This overwrites the cloud save for your connected Discord account.",
      "Replace cloud checklist",
      { destructive: true },
    ))
      ? true
      : null;
  }
  async function recordUpload(id, revision, attempt, current) {
    const recorded = await updateCloudState(current, (state, saved) =>
      JSON.stringify(state) === JSON.stringify(attempt.state)
        ? { owner: id, revision, dirty: saved !== attempt.snapshot }
        : null,
    );
    if (!current()) return;
    if (!recorded) {
      recheckChecklist();
      return;
    }
    const state = cloudState();
    if (state.owner !== id || state.revision !== revision) {
      recheckChecklist();
      return;
    }
    remoteRevision = revision;
    pending = state.dirty;
    status(localSaveBlocked() ? "paused" : pending ? "pending" : "ok");
  }
  function retry() {
    clearTimeout(retryTimer);
    if (activeUser && navigator.onLine && !manuallyPaused)
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!activeUser || manuallyPaused) return;
        if (syncReady) flush();
        else handleSession({ user: activeUser });
      }, 15000);
  }
  async function flush() {
    if (
      !activeUser ||
      !syncReady ||
      manuallyPaused ||
      uploading ||
      !pending ||
      localSaveBlocked()
    )
      return;
    if (!navigator.onLine) {
      status("offline");
      return;
    }
    const id = activeUser.id;
    const generation = sessionGeneration;
    const current = () => sessionCurrent(id, generation);
    uploading = true;
    status("pending");
    try {
      let conflictRevision;
      let approvedSnapshot;
      while (current() && !localSaveBlocked()) {
        const attempt = await withLocalWrite(() => {
          if (!current() || localSaveBlocked()) return null;
          const state = cloudState();
          if (state.owner !== id || !state.dirty) return null;
          const data = localSnapshot();
          const snapshot = JSON.stringify(data);
          if (approvedSnapshot && !approvedSnapshot()) return null;
          pending = false;
          return {
            state,
            snapshot,
            request: uploadCurrent(
              id,
              conflictRevision ?? state.revision,
              data,
            ),
          };
        });
        if (!attempt) {
          if (current()) recheckChecklist();
          return;
        }
        const saved = await attempt.request;
        if (!current()) return;
        if (saved !== null) {
          await recordUpload(id, saved, attempt, current);
          return;
        }

        pending = true;
        const cloud = await readCloud(id);
        if (!current() || localSaveBlocked()) return;
        if (!cloud?.data) throw new Error("Could not find the cloud checklist");
        checkChecklistVersion(cloud.data);
        if (
          comparableChecklist(JSON.parse(attempt.snapshot)) ===
          comparableChecklist(prepareCloudChecklist(cloud.data))
        ) {
          await recordUpload(id, cloud.revision, attempt, current);
          return;
        }
        if (editingChecklist() || document.hidden) {
          status(
            "paused",
            "Return to the checklist and close any open dialogs. Select Retry to choose between the cloud and device copies.",
            retrySync,
          );
          return;
        }
        const unchanged = snapshotGuard(
          () => current() && cloudState().owner === id,
        );
        const keep = await chooseChecklist();
        if (!current()) return;
        if (keep == null || !unchanged() || localSaveBlocked()) {
          status(
            "paused",
            "Review the checklist on this device, then select Retry to choose which copy to keep.",
            retrySync,
          );
          return;
        }
        if (!keep) {
          if (
            !(await applyCloud(
              id,
              cloud,
              CLOUD_CONFLICT_BACKUP_KEY,
              unchanged,
            )) &&
            current()
          )
            status(
              "paused",
              "Review the checklist on this device, then select Retry to choose which copy to keep.",
              retrySync,
            );
          return;
        }
        // Another upload may have landed while the confirmation was open.
        // Only replace the revision the user just chose to replace.
        conflictRevision = cloud.revision;
        approvedSnapshot = unchanged;
      }
    } catch (e) {
      if (current()) {
        pending = true;
        if (e instanceof CloudMetadataError)
          status("storage", e.message, retrySync);
        else if (invalidCloudChecklist(e))
          status("paused", e.message, retrySync);
        else {
          status(
            "error",
            "Could not upload changes. Check your connection, then select Retry.",
            retrySync,
          );
          retry();
        }
      }
      console.error(e);
    } finally {
      uploading = false;
      if (
        pending &&
        !localSaveBlocked() &&
        activeUser &&
        navigator.onLine &&
        !retryTimer &&
        !retryAction
      )
        saveTimer = setTimeout(flush, 650);
    }
  }
  const card = document.getElementById("accountCard");
  const menuBtn = document.getElementById("cloudMenuBtn");
  const signOut = document.getElementById("cloudSignOut");
  function status(state, detail = "", onRetry = null, actionLabel = "Retry") {
    if ((state === "paused" || state === "storage") && onRetry) {
      manuallyPaused = true;
      clearTimeout(saveTimer);
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    const labels = {
      local: "Saved on this device",
      pending: "Syncing…",
      ok: "Synced just now",
      offline: "Saved on this device. Reconnect to sync.",
      error: "Saved on this device. Select Retry to sync.",
      paused: "Sync paused\nYour changes are saved locally.",
      storage: "Could not save sync status",
    };
    if (state === "ok") lastSync = new Date();
    statusEl.textContent =
      localSaveBlocked() && state !== "pending"
        ? "Local save unavailable"
        : labels[state];
    statusEl.dataset.state = card.dataset.state =
      state === "storage" ? "error" : state;
    statusEl.title = [
      detail || statusEl.textContent,
      lastSync && "Last successful sync: " + lastSync.toLocaleString(),
    ]
      .filter(Boolean)
      .join(" · ");
    retryAction = onRetry;
    retryButton.hidden = !retryAction;
    retryButton.setAttribute("aria-label", actionLabel);
    retryButton.title = actionLabel;
    const label = retryButton.querySelector?.(".sidelabel");
    if (label) label.textContent = actionLabel;
  }
  retryButton.onclick = () => {
    if (manuallyPaused && !navigator.onLine) {
      window.rsNotice("Reconnect to the internet before retrying cloud sync.");
      return;
    }
    manuallyPaused = false;
    retryAction?.();
    if (retryButton.hidden) btn.focus();
  };
  function retrySync() {
    if (!activeUser) return;
    if (!navigator.onLine) {
      status("offline");
      return;
    }
    clearTimeout(retryTimer);
    retryTimer = null;
    clearTimeout(saveTimer);
    if (!syncReady) handleSession({ user: activeUser });
    else if (pending) flush();
    else refreshCloud();
  }
  function localSnapshot() {
    return window.RSChecklist.getRoot();
  }
  function showAccount(user) {
    activeUser = user || null;
    menuBtn.hidden = !user;
    if (!user) {
      document.getElementById("cloudMenu").hidden = true;
      menuBtn.setAttribute("aria-expanded", "false");
    }
    const label = user ? "Discord connected" : "Connect Discord";
    document.getElementById("cloudAuthLabel").textContent = label;
    btn.setAttribute("aria-label", label);
    btn.title = user
      ? `Signed in as ${user.user_metadata?.full_name || user.email || "Discord user"}`
      : "Sign in with Discord and sync this checklist";
  }

  async function uploadCurrent(id, expectedRevision, checklist) {
    const { data, error } = await supabase.rpc("save_checklist_revision", {
      account_id: id,
      expected_revision: expectedRevision,
      checklist,
    });
    if (error) throw error;
    if (data !== null && (!Number.isSafeInteger(data) || data < 1))
      throw new Error("Cloud sync returned an invalid revision");
    return data;
  }

  async function readCloud(userId, columns = "data, revision") {
    const { data, error } = await supabase
      .from(TABLE)
      .select(columns)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (
      data &&
      (!Number.isSafeInteger(data.revision) ||
        data.revision < 1 ||
        (columns !== "revision" && !data.data))
    )
      throw new Error("Cloud sync returned an invalid checklist");
    return data;
  }

  async function applyCloud(
    id,
    cloud,
    backupKey = CLOUD_REFRESH_BACKUP_KEY,
    current,
    allowUnarchived = false,
  ) {
    const generation = sessionGeneration;
    const recovering = inLocalRecovery();
    const canApply = () =>
      current() && (recovering ? inLocalRecovery() : !localSaveBlocked());
    const applied = await window.RSChecklist.setRoot(
      cloud.data,
      recovering || firstSetupPending ? undefined : backupKey,
      canApply,
      { owner: id, revision: cloud.revision, dirty: false },
      allowUnarchived,
    );
    if (applied === false || !sessionCurrent(id, generation)) return false;
    remoteRevision = cloud.revision;
    syncReady = true;
    pending = false;
    status(localSaveBlocked() ? "paused" : "ok", "Cloud checklist loaded");
    return true;
  }

  async function loadOrMigrate(user, generation, recover) {
    const id = user.id;
    const current = () => sessionCurrent(id, generation);
    const unchanged = snapshotGuard(current);
    const pauseForRetry = () => {
      if (current()) recheckChecklist();
    };
    loadedUser = id;
    status("pending", "Checking cloud data");
    const cloud = await readCloud(id);
    if (!current()) return;
    checkChecklistVersion(cloud?.data);
    if (inLocalRecovery()) {
      if (!cloud?.data) {
        loadedUser = null;
        status(
          "paused",
          "No cloud checklist is available for recovery",
          retrySync,
        );
        return;
      }
      if (!recover) {
        loadedUser = null;
        status(
          "paused",
          "A cloud checklist is available for recovery",
          () => handleSession({ user }, "archive"),
          "Recover from cloud",
        );
        return;
      }
      if (!unchanged() || document.querySelector("dialog[open]")) {
        pauseForRetry();
        return;
      }
      const allowUnarchived = recover === "unarchived";
      const confirmed = await confirm(
        allowUnarchived
          ? "This replaces the original saved data without a local archive. First copy or download the original from Backup & Restore and verify you have it somewhere outside this browser."
          : hasOriginalRecoveryData()
            ? "Load the cloud checklist and archive the original saved data? Export any changes to the temporary checklist from Backup & Restore before continuing."
            : "Load the cloud checklist on this device?",
        allowUnarchived
          ? "Replace without local archive"
          : "Restore cloud checklist",
        { destructive: true },
      );
      if (!current()) return;
      if (confirmed && unchanged() && inLocalRecovery()) {
        try {
          if (
            !(await applyCloud(
              id,
              cloud,
              undefined,
              unchanged,
              allowUnarchived,
            ))
          )
            pauseForRetry();
        } catch (error) {
          if (!(error instanceof RecoveryArchiveError)) throw error;
          if (!current()) return;
          loadedUser = null;
          const detail =
            error.message +
            " Copy or download the original from Backup & Restore before continuing.";
          status(
            "paused",
            detail,
            () => handleSession({ user }, "unarchived"),
            "Restore without local archive",
          );
          window.rsNotice(detail, "error");
        }
        return;
      }
      loadedUser = null;
      if (!inLocalRecovery()) return handleSession({ user });
      status(
        "paused",
        "Cloud recovery was cancelled",
        () => handleSession({ user }, recover),
        allowUnarchived
          ? "Restore without local archive"
          : "Recover from cloud",
      );
      return;
    }
    if (localSaveBlocked()) {
      pauseForRetry();
      return;
    }
    if (firstSetupPending && !cloud?.data) {
      loadedUser = null;
      status(
        "paused",
        "No cloud checklist was found. Create a character to get started.",
      );
      return;
    }
    const state = cloudState();
    const sameOwner = state.owner === id;
    const decisionCurrent = snapshotGuard(
      () => current() && JSON.stringify(cloudState()) === JSON.stringify(state),
    );
    const hasLocalCopy = hasSavedChecklist();
    if (cloud?.data) {
      if (sameOwner && state.revision > cloud.revision) {
        pauseForRetry();
        return;
      }
      const equivalent =
        !firstSetupPending &&
        comparableChecklist(localSnapshot()) ===
          comparableChecklist(prepareCloudChecklist(cloud.data));
      const knownBase =
        unchanged() &&
        sameOwner &&
        state.dirty &&
        state.revision === cloud.revision;
      if (equivalent) {
        const recorded = await updateCloudState(
          () => decisionCurrent() && !localSaveBlocked(),
          () => ({ owner: id, revision: cloud.revision, dirty: false }),
        );
        if (!current()) return;
        if (!recorded) {
          pauseForRetry();
          return;
        }
        if (!sameOwner) clearUndoHistory();
        remoteRevision = cloud.revision;
        syncReady = true;
        pending = false;
        status(
          localSaveBlocked() ? "paused" : "ok",
          "Device and cloud checklists match",
        );
        return;
      }
      if (editingChecklist()) {
        pauseForRetry();
        return;
      }
      if (
        unchanged() &&
        ((!state.owner &&
          (!hasLocalCopy || unusedChecklist(localSnapshot()))) ||
          (sameOwner &&
            !state.dirty &&
            state.revision !== null &&
            state.revision < cloud.revision))
      ) {
        if (!(await applyCloud(id, cloud, undefined, decisionCurrent)))
          pauseForRetry();
        return;
      }
      if (!knownBase) {
        if (document.hidden) {
          pauseForRetry();
          return;
        }
        const keep = await chooseChecklist();
        if (!current()) return;
        if (keep == null || !decisionCurrent() || localSaveBlocked()) {
          pauseForRetry();
          return;
        }
        if (!keep) {
          if (
            !(await applyCloud(
              id,
              cloud,
              CLOUD_CONFLICT_BACKUP_KEY,
              decisionCurrent,
            ))
          )
            pauseForRetry();
          return;
        }
      }
      remoteRevision = cloud.revision;
    } else {
      if (
        !sameOwner &&
        (state.owner || !unchanged()) &&
        (document.hidden ||
          editingChecklist() ||
          !(await confirm(
            "Copy this device’s checklist into the connected Discord account? Cancelling leaves cloud sync paused.",
            "Copy checklist",
          )))
      ) {
        pauseForRetry();
        return;
      }
      remoteRevision = null;
    }
    const recorded = await updateCloudState(
      () => decisionCurrent() && !localSaveBlocked(),
      () => ({ owner: id, revision: remoteRevision, dirty: true }),
    );
    if (!current()) return;
    if (!recorded) {
      pauseForRetry();
      return;
    }
    if (!sameOwner) clearUndoHistory();
    syncReady = true;
    pending = true;
    await flush();
  }

  // Refresh the account snapshot when returning to this device, without replacing unsaved edits.
  function canRefresh() {
    if (
      !(
        activeUser &&
        !localSaveBlocked() &&
        syncReady &&
        !manuallyPaused &&
        !pending &&
        !uploading &&
        navigator.onLine &&
        !document.hidden &&
        !editingChecklist()
      )
    )
      return false;
    const state = cloudState();
    return (
      state.owner === activeUser.id &&
      !state.dirty &&
      state.revision === remoteRevision
    );
  }
  async function refreshCloud() {
    if (refreshing || !canRefresh()) return;
    const id = activeUser.id;
    const generation = sessionGeneration;
    const start = localEdits;
    const canApply = () =>
      sessionCurrent(id, generation) && localEdits === start && canRefresh();
    refreshing = true;
    try {
      const version = await readCloud(id, "revision");
      if (!canApply()) return;
      if (!version) {
        status("error", "Could not find the cloud checklist", retrySync);
        return;
      }
      if (version.revision === remoteRevision) {
        if (statusEl.dataset.state !== "ok") status("ok");
        return;
      }
      if (version.revision < remoteRevision) return;

      const cloud = await readCloud(id);
      if (!canApply()) return;
      if (!cloud?.data) {
        status("error", "Could not find the cloud checklist", retrySync);
        return;
      }
      if (cloud.revision <= remoteRevision) return;
      await applyCloud(id, cloud, undefined, canApply);
    } catch (e) {
      console.error(e);
      if (canApply())
        status(
          "error",
          invalidCloudChecklist(e)
            ? e.message
            : "Could not check for cloud changes. Check your connection, then select Retry.",
          retrySync,
        );
    } finally {
      refreshing = false;
    }
  }

  async function handleSession(session, recover = false) {
    const user = session?.user || null;
    if (activeUser?.id !== user?.id) {
      clearTimeout(saveTimer);
      clearTimeout(retryTimer);
      retryTimer = null;
      loadedUser = null;
      syncReady = false;
      pending = false;
      remoteRevision = null;
      lastSync = null;
      manuallyPaused = false;
      sessionGeneration++;
    }
    const generation = sessionGeneration;
    showAccount(user);
    if (!user) {
      loadedUser = null;
      status("local", "Discord is disconnected");
      return;
    }
    if (manuallyPaused || loadedUser === user.id) return;
    try {
      await loadOrMigrate(user, generation, recover);
    } catch (e) {
      if (!sessionCurrent(user.id, generation)) return;
      loadedUser = null;
      const requiresAction =
        invalidCloudChecklist(e) || e instanceof CloudMetadataError;
      status(
        e instanceof CloudMetadataError
          ? "storage"
          : requiresAction
            ? "paused"
            : "error",
        requiresAction
          ? e.message
          : "Could not load or save the cloud checklist. Check your internet connection, then select Retry. If it still fails, export a backup from Backup & Restore.",
        retrySync,
      );
      console.error(e);
      if (!localSaveBlocked() && !requiresAction) retry();
    }
  }

  if (!configured) {
    btn.addEventListener("click", () =>
      window.rsNotice("Database not synced."),
    );
    status("local", "Cloud sync is not configured");
  } else {
    supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    async function authAction() {
      btn.disabled = true;
      try {
        if (activeUser) {
          const id = activeUser.id;
          const generation = sessionGeneration;
          clearTimeout(saveTimer);
          if (pending && !uploading) await flush();
          if (!sessionCurrent(id, generation)) return;
          const { error } = await supabase.auth.signOut();
          if (error) throw error;
        } else {
          const { error } = await supabase.auth.signInWithOAuth({
            provider: "discord",
            options: {
              redirectTo: window.location.origin + window.location.pathname,
            },
          });
          if (error) throw error;
        }
      } catch (e) {
        status(
          activeUser ? "error" : "local",
          activeUser ? "Could not sign out" : "Could not sign in",
        );
        window.rsNotice("Discord account action failed: " + e.message, "error");
      } finally {
        btn.disabled = false;
        signOut.disabled = false;
      }
    }
    btn.addEventListener("click", () => {
      if (activeUser) {
        menuBtn.click();
        return;
      }
      authAction();
    });
    signOut.addEventListener("click", () => {
      document.getElementById("cloudMenu").hidden = true;
      menuBtn.setAttribute("aria-expanded", "false");
      signOut.disabled = true;
      authAction();
    });
    supabase.auth.onAuthStateChange((_event, session) => {
      authEvents++;
      authUserId = session?.user?.id ?? null;
      queueMicrotask(() => handleSession(session));
    });
    async function checkSession() {
      const events = authEvents;
      status("pending", "Checking Discord sign-in");
      try {
        const { data, error } = await supabase.auth.getSession();
        if (events !== authEvents) return;
        if (error) throw error;
        await handleSession(data.session);
      } catch (error) {
        if (events !== authEvents) return;
        status("error", "Could not check Discord sign-in", checkSession);
        console.error(error);
      }
    }
    checkSession();
    window.addEventListener("rschecklist:save", () => {
      localEdits++;
      if (!activeUser || manuallyPaused) return;
      if (!syncReady) {
        if (!loadedUser && !retryAction) handleSession({ user: activeUser });
        return;
      }
      if (cloudState().owner !== activeUser.id) {
        recheckChecklist();
        return;
      }
      pending = true;
      clearTimeout(saveTimer);
      clearTimeout(retryTimer);
      retryTimer = null;
      status(navigator.onLine ? "pending" : "offline");
      saveTimer = setTimeout(flush, 650);
    });
    window.addEventListener("rschecklist:save-failed", () => {
      if (activeUser && !manuallyPaused)
        status(
          "paused",
          "Cloud sync will resume after this device saves successfully",
        );
    });
    window.addEventListener("rschecklist:external-save", () => {
      clearTimeout(saveTimer);
      syncReady = false;
      pending = false;
      loadedUser = null;
      sessionGeneration++;
      if (activeUser) handleSession({ user: activeUser });
    });
    window.addEventListener("focus", refreshCloud);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refreshCloud();
    });
    setInterval(() => {
      if (
        statusEl.textContent === "Synced just now" &&
        lastSync &&
        Date.now() - lastSync.getTime() >= 60000
      ) {
        const time = lastSync.toLocaleTimeString(undefined, {
          hour: "numeric",
          minute: "2-digit",
        });
        statusEl.textContent = "Last synced at " + time;
      }
      refreshCloud();
    }, 30000);
    window.addEventListener("offline", () => {
      if (activeUser && !manuallyPaused) status("offline");
    });
    window.addEventListener("online", () => {
      if (!activeUser || manuallyPaused) return;
      clearTimeout(retryTimer);
      retryTimer = null;
      if (syncReady) {
        if (pending) flush();
        else refreshCloud();
      } else handleSession({ user: activeUser });
    });
  }
}
