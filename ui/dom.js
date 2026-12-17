const $ = (id) => document.getElementById(id);

const ICO = (d) =>
  `<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const EYE = ICO(
  '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
);

const EYEOFF = ICO(
  '<path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.5 0-10-7-10-7a17.6 17.6 0 0 1 5.1-5.9M9.9 5.2A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a17.7 17.7 0 0 1-2.2 3.2M1 1l22 22"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
);

const PEN = ICO(
  '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
);

const TRASH = ICO(
  '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
);

const BOOK = ICO(
  '<path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2z"/><path d="M22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z"/>',
);

const esc = (t) =>
  String(t).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

const UI_ICONS = {
  daily:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  weekly:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2"/>',
  monthly:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  all: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
};

function askConfirm(
  message,
  action,
  { cancel = "Cancel", destructive = false } = {},
) {
  const dialog = $("dlgConfirm");
  if (dialog.open) return Promise.resolve(false);
  $("confirmText").textContent = message;
  $("confirmAction").textContent = action;
  $("confirmAction").toggleAttribute("data-danger", destructive);
  $("confirmCancel").textContent = cancel;
  dialog.returnValue = "cancel";
  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      () => resolve(dialog.returnValue === "yes"),
      { once: true },
    );
    dialog.showModal();
  });
}

let noticeTimer;

function showNotice(message, tone = "info") {
  const el = $("notice");
  el.dataset.feedback = tone;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    el.hidden = true;
  }, 6500);
}

function initializeTooltips() {
  const tooltip = document.createElement("div");
  tooltip.className = "graphite-tooltip";
  tooltip.setAttribute("aria-hidden", "true");
  tooltip.hidden = true;
  let target;
  let label;
  let timer;
  const hide = () => {
    clearTimeout(timer);
    tooltip.hidden = true;
    if (target && !target.hasAttribute("title")) target.title = label;
    target = null;
  };
  const show = (element) => {
    if (target?.contains(element)) return;
    const control = element.closest?.(
      "button[title], a[title], summary[title]",
    );
    if (control === target) return;
    hide();
    if (
      !control ||
      control.closest("#oneTime, #oneTimeDialog") ||
      control.disabled ||
      !control.title ||
      !control.hasAttribute("aria-label")
    )
      return;
    target = control;
    label = control.title;
    control.removeAttribute("title");
    timer = setTimeout(() => {
      if (!control.isConnected || !control.getClientRects().length)
        return hide();
      (control.closest("dialog") || document.body).append(tooltip);
      tooltip.textContent = label;
      tooltip.hidden = false;
      const rect = control.getBoundingClientRect();
      const width = tooltip.offsetWidth;
      const height = tooltip.offsetHeight;
      tooltip.style.left = `${Math.max(8, Math.min(rect.left + (rect.width - width) / 2, innerWidth - width - 8))}px`;
      tooltip.style.top = `${rect.top >= height + 12 ? rect.top - height - 6 : rect.bottom + 6}px`;
    }, 450);
  };
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "touch") show(event.target);
  });
  document.addEventListener("pointerout", (event) => {
    if (target && !target.contains(event.relatedTarget)) hide();
  });
  document.addEventListener("focusin", (event) => show(event.target));
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide);
  document.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });
}

function handleDialogEnter(event) {
  if (
    event.key !== "Enter" ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return;
  const dialog = event.currentTarget;
  const target = event.target;
  if (!dialog.matches(":modal") || target.closest("dialog") !== dialog) return;
  if (
    target.isContentEditable ||
    target.closest(
      "textarea, select[multiple], button, a, summary, [role=button], [role=combobox], input[type=file], input[type=color], input[type=range]",
    )
  )
    return;
  const action = dialog.querySelector("[data-enter-action]:not([hidden])");
  if (!action) return;
  event.preventDefault();
  if (
    event.repeat ||
    dialog.hasAttribute("data-busy") ||
    action.matches(":disabled") ||
    !action.getClientRects().length
  )
    return;
  if (action.type === "submit" && action.form)
    action.form.requestSubmit(action);
  else action.click();
}

function initializeDialogDismissal() {
  initializeTooltips();
  // Dismiss modal dialogs only when a pointer gesture starts and ends outside.
  document.querySelectorAll("dialog").forEach((d) => {
    d.addEventListener("keydown", handleDialogEnter);
    let outsideStart = false;
    const outside = (e) => {
      const r = d.getBoundingClientRect();
      return (
        e.target === d &&
        (e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom)
      );
    };
    d.addEventListener("cancel", (event) => {
      if (d.hasAttribute("data-first-setup") || d.hasAttribute("data-busy"))
        event.preventDefault();
    });
    d.addEventListener("pointerdown", (e) => {
      outsideStart = outside(e);
    });
    d.addEventListener("pointercancel", () => {
      outsideStart = false;
    });
    d.addEventListener("click", (e) => {
      if (
        d.open &&
        !d.hasAttribute("data-first-setup") &&
        !d.hasAttribute("data-busy") &&
        outsideStart &&
        outside(e)
      )
        d.close();
      outsideStart = false;
    });
    d.addEventListener("close", () => {
      outsideStart = false;
    });
  });
  const openMenuSelector =
    ".section-menu[open], .workspace-menu[open], .activity-row-menu[open]";
  const positionDetailsMenu = (menu) => {
    if (menu.getClientRects().length)
      positionMenu(
        menu.querySelector(":scope > div"),
        menu.querySelector("summary"),
        true,
      );
  };
  document.addEventListener(
    "toggle",
    (e) => {
      const menu = e.target;
      if (!menu.matches?.(openMenuSelector)) return;
      document.querySelectorAll(openMenuSelector).forEach((other) => {
        if (other !== menu) other.open = false;
      });
      positionDetailsMenu(menu);
    },
    true,
  );
  window.addEventListener("resize", () => {
    document.querySelectorAll(openMenuSelector).forEach(positionDetailsMenu);
  });
  document.addEventListener("click", (e) => {
    document.querySelectorAll(openMenuSelector).forEach((menu) => {
      if (!menu.contains(e.target)) menu.open = false;
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    document.querySelectorAll(openMenuSelector).forEach((menu) => {
      menu.open = false;
      menu.querySelector("summary").focus();
    });
  });
}

function positionMenu(panel, anchor, alignEnd = false) {
  const margin = 8;
  const gap = alignEnd ? 4 : 6;
  const { clientWidth, clientHeight } = document.documentElement;
  const topEdge = alignEnd
    ? Math.max(margin, $("hdr").getBoundingClientRect().bottom + margin)
    : margin;
  panel.style.setProperty(
    "--menu-max-width",
    `${Math.max(0, clientWidth - margin * 2)}px`,
  );
  panel.style.maxHeight = `${Math.max(0, clientHeight - topEdge - margin)}px`;
  const { width, height } = panel.getBoundingClientRect();
  const rect = anchor.getBoundingClientRect();
  const below = clientHeight - rect.bottom - gap - margin;
  const above = rect.top - gap - topEdge;
  const preferredTop =
    height > below && above > below
      ? rect.top - gap - height
      : rect.bottom + gap;
  const top = Math.max(
    topEdge,
    Math.min(preferredTop, clientHeight - height - margin),
  );
  const preferredLeft = alignEnd ? rect.right - width : rect.left;
  const left = Math.max(
    margin,
    Math.min(preferredLeft, clientWidth - width - margin),
  );
  const origin = panel.offsetParent?.getBoundingClientRect();
  panel.style.right = "auto";
  panel.style.left = `${left - (origin?.left ?? 0)}px`;
  panel.style.top = `${top - (origin?.top ?? 0)}px`;
}

export {
  $,
  BOOK,
  EYE,
  EYEOFF,
  ICO,
  PEN,
  TRASH,
  UI_ICONS,
  askConfirm,
  esc,
  initializeDialogDismissal,
  positionMenu,
  showNotice,
};
