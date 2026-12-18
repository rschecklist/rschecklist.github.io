import { checklist } from "../core/state.js";
import { save } from "../core/storage.js";
import { quickLinks } from "./navigation.js";
import { syncQuickActions } from "./shortcuts.js";
import { mobileTouch, render } from "./tracker.js";
import { $ } from "../ui/dom.js";

const ACC = {
  gold: ["#e9b65c", "#805719"],
  blue: ["#5aa9ff", "#1a62c9"],
  green: ["#5fd38d", "#1d7a45"],
  red: ["#ff7a7a", "#c02f2f"],
  purple: ["#b794f6", "#6b3fc0"],
  teal: ["#4fd1c5", "#0f7f78"],
  orange: ["#ff9f45", "#b45309"],
  yellow: ["#ffe066", "#806600"],
  lime: ["#b5e655", "#4d7c0f"],
  emerald: ["#34d399", "#047857"],
  cyan: ["#38d9f5", "#0e7490"],
  indigo: ["#8c9eff", "#3f51b5"],
  magenta: ["#e879f9", "#a21caf"],
  pink: ["#ff8cc6", "#be185d"],
  coral: ["#ff8a70", "#bf4328"],
  silver: ["#c9d1d9", "#4b5563"],
};

function readable(hex, light) {
  let c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (a) => {
    const v = a.map((x) => {
      x /= 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const bg = light ? lum([245, 244, 240]) : lum([18, 18, 18]);
  const ratio = (a) =>
    (Math.max(lum(a), bg) + 0.05) / (Math.min(lum(a), bg) + 0.05);
  for (let i = 0; i < 30 && ratio(c) < 4.5; i++)
    c = c.map((x) => Math.round(light ? x * 0.9 : x + (255 - x) * 0.1));
  return "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
}

let mq;

function applyTheme() {
  const t = checklist.theme || "dark";
  const light = t === "light" || (t === "auto" && mq && mq.matches);
  const custom = /^#[0-9a-f]{6}$/i.test(checklist.accent || "");
  const name = ACC[checklist.accent] ? checklist.accent : "gold";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  $("headerLogo").src = light
    ? "assets/icons/logo-light.png"
    : "assets/icons/icon-192.png";
  document.documentElement.style.setProperty(
    "--accent",
    custom ? readable(checklist.accent, light) : ACC[name][light ? 1 : 0],
  );
  document.querySelector("meta[name=theme-color]").content = light
    ? "#f7f7f8"
    : "#101012";
  const cp = $("acCustom");
  cp.classList.toggle("on", custom);
  cp.value = custom ? checklist.accent : ACC[name][0];
  cp.setAttribute(
    "aria-label",
    custom ? "Custom accent colour, selected" : "Custom accent colour",
  );
  document.querySelectorAll("[data-th]").forEach((b) => {
    const active = b.dataset.th === t;
    b.classList.toggle("on", active);
    b.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll(".swb").forEach((b) => {
    const selected = !custom && b.dataset.ac === name;
    b.style.background = ACC[b.dataset.ac][light ? 1 : 0];
    b.setAttribute("aria-pressed", String(selected));
  });
}

function buildSwatches() {
  const r = $("acRow");
  r.innerHTML = "";
  for (const k of ["gold", "blue", "green", "red", "purple", "teal"]) {
    const b = document.createElement("button");
    b.className = "swb";
    b.dataset.ac = k;
    b.title = k[0].toUpperCase() + k.slice(1);
    b.setAttribute("aria-label", b.title + " accent");
    r.appendChild(b);
  }
  const c = document.createElement("input");
  c.type = "color";
  c.id = "acCustom";
  c.value = "#e9b65c";
  c.title = "Custom colour";
  c.setAttribute("aria-label", "Custom accent colour");
  c.oninput = () => {
    checklist.accent = c.value;
    save();
    applyTheme();
  };
  const picker = document.createElement("span");
  picker.className = "accent-picker";
  picker.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 7 5 5M9 10l6.5-6.5a2.8 2.8 0 0 1 4 4L13 14l-4-4Z"/><path d="m10 11-6 6v3h3l6-6"/></svg>';
  picker.appendChild(c);
  r.appendChild(picker);
}

const trackerDisplayDefaults = {
  showResetCountdowns: true,
  showStreakSummary: true,
  showTaskNotesInline: false,
};

function syncView() {
  $("dlast").checked = checklist.doneLast !== false;
}

function initializeSettings() {
  mq = window.matchMedia ? matchMedia("(prefers-color-scheme: light)") : null;
  for (const key of Object.keys(trackerDisplayDefaults)) {
    $(key).onchange = (e) => {
      checklist[key] = e.target.checked;
      save({ preserveUndo: true });
      render();
    };
  }
  $("theme").onclick = () => {
    $("celebrations").checked = checklist.celebrations !== false;
    for (const [key, defaultValue] of Object.entries(trackerDisplayDefaults))
      $(key).checked = checklist[key] ?? defaultValue;
    $("swipeSetting").hidden =
      !mobileTouch.matches || !(navigator.maxTouchPoints > 0);
    $("swipeActions").checked = checklist.swipeActions !== false;
    $("dlgT").showModal();
  };
  $("tClose").onclick = () => $("dlgT").close();
  $("celebrations").onchange = (e) => {
    checklist.celebrations = e.target.checked;
    save();
  };
  $("swipeActions").onchange = (e) => {
    checklist.swipeActions = e.target.checked;
    save();
  };
  $("showQuickActions").onchange = (e) => {
    checklist.showQuickActions = e.target.checked;
    syncQuickActions();
    save();
  };
  $("quickLinksSameTab").onchange = (e) => {
    checklist.quickLinksSameTab = e.target.checked;
    save();
    quickLinks.drawLinks();
  };
  $("dlgT").addEventListener("click", (e) => {
    const b = e.target.closest("[data-th],[data-ac]");
    if (!b) return;
    if (b.dataset.th) checklist.theme = b.dataset.th;
    if (b.dataset.ac) checklist.accent = b.dataset.ac;
    save();
    applyTheme();
  });
  if (mq && mq.addEventListener)
    mq.addEventListener("change", () => applyTheme());
  $("dlast").onchange = (e) => {
    checklist.doneLast = e.target.checked;
    save({ preserveUndo: true });
    render();
  };
}

export { applyTheme, buildSwatches, initializeSettings, syncView };
