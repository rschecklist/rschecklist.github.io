import { localSaveBlocked } from "../core/storage.js";
import { $, showNotice } from "../ui/dom.js";

function initializeInstall() {
  const UA = navigator.userAgent;
  const IOS =
    /iPad|iPhone|iPod/.test(UA) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const MOBILE = IOS || /Android|Mobi/i.test(UA);
  const standalone = () =>
    navigator.standalone === true ||
    !!(window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  let INSTALL = null;
  $("inst").hidden = !MOBILE || standalone();
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    INSTALL = e;
    if (MOBILE) $("inst").hidden = false;
  });
  addEventListener("appinstalled", () => {
    INSTALL = null;
    $("inst").hidden = true;
  });
  $("inst").onclick = async () => {
    if (INSTALL) {
      const p = INSTALL;
      INSTALL = null;
      p.prompt();
      await p.userChoice;
      return;
    }
    $("iText").textContent =
      (IOS
        ? "1. Open this page in Safari.\n2. Tap the Share button.\n3. Choose “Add to Home Screen”, then tap Add."
        : "1. Open your browser menu (⋮).\n2. Choose “Add to Home screen” or “Install app”.") +
      "\n\nIf the installed app starts with a fresh list, use Export here and Import there.";
    $("dlgI").showModal();
  };
  $("iClose").onclick = () => $("dlgI").close();
  initializeUpdates();
}

function initializeUpdates() {
  const status = $("offlineStatus");
  const retry = $("offlineRetry");
  const setOfflineStatus = (message, failed = false) => {
    if (status.textContent !== message) status.textContent = message;
    retry.hidden = !failed;
  };
  if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) {
    setOfflineStatus("Offline access is unavailable in this browser.");
    return;
  }
  const workers = navigator.serviceWorker;
  const button = $("appUpdate");
  const notice = $("appUpdateNotice");
  const later = $("appUpdateLater");
  const close = $("appUpdateClose");
  if (!button || !notice || !later || !close) return;

  let listeners;
  const start = async () => {
    listeners?.abort();
    listeners = new AbortController();
    const { signal } = listeners;
    const failed = () => {
      if (retry.hidden)
        showNotice(
          "Offline setup couldn’t finish. Retry in Settings.",
          "error",
        );
      setOfflineStatus(
        "Offline setup couldn’t finish. You can keep using RSChecklist online.",
        true,
      );
    };
    setOfflineStatus("Preparing offline access…");
    try {
      const registration = await workers.register("sw.js", {
        updateViaCache: "none",
      });
      let applying = false;
      let timeout;
      let checking = false;
      const watched = new WeakSet();
      let dismissedWorker = null;
      const refreshButton = () => {
        notice.hidden =
          !registration.waiting ||
          !workers.controller ||
          registration.waiting === dismissedWorker;
        later.disabled = close.disabled = applying;
        button.disabled = applying;
        button.setAttribute("aria-busy", String(applying));
      };
      const dismiss = () => {
        if (applying) return;
        dismissedWorker = registration.waiting;
        refreshButton();
        $("actionToggle").focus();
      };
      later.onclick = close.onclick = dismiss;
      const refreshOfflineStatus = () => {
        if (registration.active?.state === "activated") {
          setOfflineStatus("Ready for offline use");
        } else if (
          [
            registration.active,
            registration.installing,
            registration.waiting,
          ].some((worker) => worker && worker.state !== "redundant")
        ) {
          setOfflineStatus("Preparing offline access…");
        } else {
          failed();
        }
      };
      const watchInstall = () => {
        for (const worker of [
          registration.installing,
          registration.waiting,
          registration.active,
        ]) {
          if (!worker || watched.has(worker)) continue;
          watched.add(worker);
          worker.addEventListener("statechange", watchInstall, { signal });
        }
        refreshOfflineStatus();
        refreshButton();
      };
      const check = async () => {
        if (checking || applying || !navigator.onLine) return;
        checking = true;
        try {
          await registration.update();
        } catch {
          // Keep the current offline release if the update check fails.
        } finally {
          checking = false;
          if (!signal.aborted) watchInstall();
        }
      };
      const finish = (message) => {
        clearTimeout(timeout);
        applying = false;
        refreshButton();
        showNotice(message, "error");
      };
      workers.addEventListener(
        "controllerchange",
        () => {
          watchInstall();
          if (!applying) return;
          clearTimeout(timeout);
          location.reload();
        },
        { signal },
      );
      registration.addEventListener("updatefound", watchInstall, { signal });
      watchInstall();
      button.onclick = () => {
        if (applying) return;
        const waiting = registration.waiting;
        if (!waiting) {
          check();
          return;
        }
        if (localSaveBlocked() || document.querySelector("dialog[open]")) {
          showNotice(
            "Finish editing and resolve any local save issues before updating.",
            "error",
          );
          return;
        }
        applying = true;
        refreshButton();
        const channel = new MessageChannel();
        channel.port1.onmessage = ({ data }) => {
          channel.port1.close();
          if (data === "other-windows")
            finish(
              "Close other RSChecklist tabs or app windows, then click Update now again.",
            );
          else if (data === "failed")
            finish("Could not apply the update. Please try again.");
        };
        timeout = setTimeout(() => {
          channel.port1.close();
          finish(
            "Update did not complete. Please try again or reopen RSChecklist.",
          );
        }, 30000);
        try {
          waiting.postMessage({ type: "APPLY_UPDATE" }, [channel.port2]);
        } catch {
          channel.port1.close();
          finish("Could not apply the update. Please try again.");
        }
      };
      document.addEventListener(
        "visibilitychange",
        () => {
          if (document.visibilityState === "visible") check();
        },
        { signal },
      );
      window.addEventListener("online", check, { signal });
      const interval = setInterval(
        () => {
          if (document.visibilityState === "visible") check();
        },
        5 * 60 * 1000,
      );
      signal.addEventListener("abort", () => clearInterval(interval), {
        once: true,
      });
      if (registration.active) check();
    } catch {
      if (workers.controller?.state === "activated")
        setOfflineStatus("Ready for offline use");
      else failed();
    }
  };
  retry.onclick = () => {
    status.focus();
    start();
  };
  start();
}

export { initializeInstall };
