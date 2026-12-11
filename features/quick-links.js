import { safeURL } from "../core/urls.js";

function createQuickLinks({
  $,
  getRoot,
  save,
  uid,
  esc,
  icon,
  askConfirm,
  markReorderTarget,
}) {
  function links() {
    return getRoot().quickLinks;
  }
  function linkInitials(name) {
    const [first = "", second] = String(name).trim().split(/\s+/, 2);
    const initials = second
      ? Array.from(first)[0] + Array.from(second)[0]
      : Array.from(first).slice(0, 2).join("");
    return Array.from(initials.toUpperCase()).slice(0, 2).join("") || "?";
  }
  function loadLinkIcon(container, hostname) {
    const image = document.createElement("img");
    const initials = container.querySelector("span");
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      image.classList.add("loaded");
      initials.hidden = true;
    };
    image.onerror = () => {
      initials.hidden = false;
      image.remove();
    };
    image.src =
      "https://www.google.com/s2/favicons?domain=" +
      encodeURIComponent(hostname) +
      "&sz=64";
    container.append(image);
  }
  function quickLinkTarget() {
    return getRoot().quickLinksSameTab ? "_self" : "_blank";
  }
  function drawLinks() {
    const target = quickLinkTarget();
    const newTabIcon =
      target === "_blank"
        ? '<span class="quick-out" role="img" aria-label="Opens in a new tab">↗</span>'
        : "";
    const list = $("linkList");
    const items = links();
    list.replaceChildren();
    $("linkCount").textContent = items.length + " websites";
    const grid = document.createElement("div");
    grid.className = "quick-grid";
    for (const x of items) {
      const url = safeURL(x.url);
      if (!url) continue;
      const hostname = new URL(url).hostname;
      const wrap = document.createElement("div");
      wrap.className = "link-wrap";
      const a = document.createElement("a");
      a.className = "quick-card";
      a.href = url;
      a.target = target;
      a.rel = "noopener noreferrer";
      a.innerHTML = `<span class="quick-icon"><span>${esc(linkInitials(x.name))}</span></span><span class="quick-copy"><strong>${esc(x.name)}</strong><small>${esc(hostname)}</small></span>${newTabIcon}`;
      loadLinkIcon(a.querySelector(".quick-icon"), hostname);
      wrap.append(a);
      grid.append(wrap);
    }
    if (grid.childElementCount) list.append(grid);
    else
      list.innerHTML = `<div class="page-empty">${icon('<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>')}<strong>No saved links yet</strong><span>Add your first website from Manage links.</span></div>`;
  }

  const bm = $("linkDialog");
  const bmList = $("bmList");
  let bmRoot = null;
  let bmEdit = undefined;
  let bmDrag = null;
  function bmSay(t) {
    $("bmStatus").textContent = t;
  }
  function bmMove(x, j) {
    if (getRoot() !== bmRoot) return;
    const a = links();
    const i = a.indexOf(x);
    if (i < 0 || j < 0 || j >= a.length || i === j) return;
    a.splice(i, 1);
    a.splice(j, 0, x);
    save();
    drawLinks();
    drawManager();
    bmSay(x.name + " moved to position " + (j + 1));
    bmList.querySelectorAll(".bm-grip")[j]?.focus({ preventScroll: true });
  }
  function bmStop(e, cancel = false) {
    const drag = bmDrag;
    if (!drag || e.pointerId !== drag.id) return;
    bmDrag = null;
    drag.handle.releasePointerCapture?.(e.pointerId);
    bmList
      .querySelectorAll("[data-drop-side]")
      .forEach((row) => delete row.dataset.dropSide);
    drag.handle.closest(".bm-item").classList.remove("bm-dragging");
    if (!cancel && drag.to !== drag.from) bmMove(drag.x, drag.to);
  }
  function bmHandle(handle, x, i, row) {
    handle.onkeydown = (e) => {
      if (!e.altKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      bmMove(x, i + (e.key === "ArrowUp" ? -1 : 1));
    };
    handle.onpointerdown = (e) => {
      if (e.button !== 0 || bmEdit !== undefined) return;
      e.preventDefault();
      handle.focus();
      handle.setPointerCapture(e.pointerId);
      bmDrag = { id: e.pointerId, x, from: i, to: i, handle };
      row.classList.add("bm-dragging");
    };
    handle.onpointermove = (e) => {
      if (!bmDrag || bmDrag.id !== e.pointerId) return;
      const bounds = bmList.getBoundingClientRect();
      if (e.clientY < bounds.top + 32) bmList.scrollTop -= 16;
      else if (e.clientY > bounds.bottom - 32) bmList.scrollTop += 16;
      bmDrag.to = markReorderTarget(
        [...bmList.querySelectorAll(".bm-item")],
        i,
        e,
      );
    };
    handle.onpointerup = (e) => bmStop(e);
    handle.onpointercancel = (e) => bmStop(e, true);
    handle.onlostpointercapture = (e) => bmStop(e, true);
  }
  function bmForm(x) {
    const form = document.createElement("form");
    form.className = "bm-form";
    form.innerHTML = `<label>Name<input name="name" type="text" required maxlength="120"></label><label>Website URL<input name="url" type="url" required></label><div class="dialog-footer"><button type="button" class="dialog-back" data-cancel>Cancel</button><button type="button" data-delete data-destructive>Delete link</button><button type="submit" data-enter-action>${x ? "Save link" : "Add link"}</button></div><div class="bm-error" role="alert"></div>`;
    form.elements.name.value = x?.name || "";
    form.elements.url.value = x?.url || "";
    const del = form.querySelector("[data-delete]");
    del.hidden = !x;
    del.onclick = async () => {
      if (
        (await askConfirm(
          `Delete “${x.name}” from Quick Links?`,
          "Delete link",
          { destructive: true },
        )) &&
        getRoot() === bmRoot &&
        links().includes(x)
      ) {
        getRoot().quickLinks = links().filter((y) => y !== x);
        bmEdit = undefined;
        save();
        drawLinks();
        drawManager();
        bmSay("Link deleted");
      }
    };
    form.querySelector("[data-cancel]").onclick = () => {
      bmEdit = undefined;
      drawManager();
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      if (getRoot() !== bmRoot) return;
      const name = form.elements.name.value.trim();
      const url = safeURL(form.elements.url.value);
      if (!name || !url) {
        form.querySelector(".bm-error").textContent =
          "Enter a name and an HTTP or HTTPS URL.";
        return;
      }
      if (x) {
        if (!links().includes(x)) return;
        Object.assign(x, { name, url });
      } else links().push({ id: uid(), name, url });
      bmEdit = undefined;
      save();
      drawLinks();
      drawManager();
      bmSay("Link saved");
    };
    return form;
  }
  function drawManager() {
    bmList.replaceChildren();
    links().forEach((x, i) => {
      const row = document.createElement("div");
      row.className = "bm-item";
      const head = document.createElement("div");
      head.className = "bm-row";
      const grip = document.createElement("button");
      grip.type = "button";
      grip.className = "bm-grip";
      grip.textContent = "⠿";
      grip.setAttribute(
        "aria-label",
        "Reorder " + x.name + ". Alt plus Up or Down.",
      );
      grip.disabled = bmEdit !== undefined;
      bmHandle(grip, x, i, row);
      const select = document.createElement("button");
      select.type = "button";
      select.className = "bm-select";
      select.setAttribute("aria-expanded", String(bmEdit === x));
      const u = safeURL(x.url);
      select.innerHTML = `<span class="quick-icon"><span>${esc(linkInitials(x.name))}</span></span><span class="quick-copy"><strong>${esc(x.name)}</strong><small>${esc(u ? new URL(u).hostname : "")}</small></span><span aria-hidden="true">${bmEdit === x ? "⌄" : "›"}</span>`;
      if (u)
        loadLinkIcon(select.querySelector(".quick-icon"), new URL(u).hostname);
      select.onclick = () => {
        bmEdit = bmEdit === x ? undefined : x;
        drawManager();
        bmList.querySelector(".bm-form input")?.focus();
      };
      head.append(grip, select);
      row.append(head);
      if (bmEdit === x) row.append(bmForm(x));
      bmList.append(row);
    });
    if (bmEdit === null) bmList.append(bmForm(null));
    $("linkAdd").hidden = bmEdit === null;
  }
  $("linkManage").onclick = () => {
    bmRoot = getRoot();
    bmEdit = undefined;
    bmSay("");
    drawManager();
    bm.showModal();
  };
  $("linkCancel").onclick = () => bm.close();
  $("linkAdd").onclick = () => {
    bmEdit = null;
    drawManager();
    bmList.querySelector(".bm-form input")?.focus();
  };
  bm.addEventListener("close", () => {
    bmEdit = undefined;
    bmDrag = null;
    bmRoot = null;
  });

  return { links, drawLinks, quickLinkTarget };
}

export { createQuickLinks };
