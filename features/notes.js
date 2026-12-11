import { cleanNotes, noteText } from "./note-content.js";
import { safeURL } from "../core/urls.js";

function createNotesEditor({
  $,
  getProfileData,
  openNotesView,
  isNotesOpen,
  save,
  uid,
  esc,
  localDateFormat,
  askConfirm,
}) {
  let selectedNoteId = null;
  let renderedNoteId = null;
  let renderedNoteProfile = null;
  let renderedNoteHtml = null;
  const noteEditor = $("vaultNotes");
  function vaultData() {
    const profile = getProfileData();
    if (typeof profile.notes !== "string") profile.notes = "";
    return profile;
  }
  function noteItems() {
    const data = vaultData();
    if (!Array.isArray(data.vaultNotes)) {
      const html = cleanNotes(
        typeof data.notesHtml === "string"
          ? data.notesHtml
          : esc(data.notes).replace(/\n/g, "<br>"),
      );
      data.vaultNotes = html.trim()
        ? [
            {
              id: "legacy-scratchpad",
              title: "Scratchpad",
              html,
              pin: false,
              updated: 0,
            },
          ]
        : [];
    }
    return data.vaultNotes;
  }
  function selectedNote() {
    return noteItems().find((n) => n.id === selectedNoteId);
  }
  function clearNoteSearch() {
    const field = $("noteSearch");
    field.value = "";
    drawNoteCards();
    field.focus();
  }
  $("noteSearchClear").onclick = clearNoteSearch;
  function drawNoteCards() {
    const host = $("noteCards");
    const search = $("noteSearch").value;
    const term = search.trim();
    const q = term.toLowerCase();
    $("noteSearchClear").hidden = !search;
    host.replaceChildren();
    const items = [...noteItems()].sort(
      (a, b) => Number(!!b.pin) - Number(!!a.pin),
    );
    const count = items.length;
    $("notesOwner").hidden = count === 0;
    $("notesOwner").textContent = count
      ? `${count} ${count === 1 ? "note" : "notes"}`
      : "";
    $("noteNew").hidden = count === 0;
    for (const n of items) {
      const text = noteText(n.html);
      if (!(String(n.title || "") + " " + text).toLowerCase().includes(q))
        continue;
      const updated = new Date(n.updated || 0);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "note-card" + (n.pin ? " pinned" : "");
      b.innerHTML = `<span class="note-card-top"><span class="note-card-glyph" aria-hidden="true">▤</span>${n.pin ? '<span class="note-pin-label">Pinned</span>' : ""}</span><strong>${esc(n.title || "Untitled note")}</strong><span class="note-preview">${esc(text || "Empty note")}</span><small>${n.updated && Number.isFinite(updated.getTime()) ? esc(localDateFormat.format(updated)) : "Personal note"}</small>`;
      b.onclick = () => showNote(n.id);
      host.append(b);
    }
    if (!host.children.length) {
      const empty = document.createElement("div");
      empty.className = "page-empty notes-empty";
      empty.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5"/></svg><strong role="status">${count && term ? `No notes match &#8220;${esc(term)}&#8221;` : "No notes yet"}</strong>${count && term ? '<button type="button">Clear search</button>' : '<button type="button" class="note-empty-new">New note</button>'}`;
      host.append(empty);
      empty.querySelector("button").onclick =
        count && term ? clearNoteSearch : newNote;
    }
  }
  function syncNotesView() {
    const on = isNotesOpen();
    $("notesPage").hidden = !on;
    $("notesNav").classList.toggle("on", on);
    $("notesNav").setAttribute("aria-pressed", String(on));
    if (!on) return;
    const data = vaultData();
    if (
      renderedNoteProfile &&
      renderedNoteProfile !== data &&
      renderedNoteId &&
      !noteItems().some((n) => n.id === selectedNoteId)
    )
      selectedNoteId = null;
    const n = selectedNote();
    $("notesBoard").hidden = !!n;
    $("noteEditor").hidden = !n;
    if (!n) {
      drawNoteCards();
      return;
    }
    renderOpenNote(n, data);
  }
  function renderOpenNote(n, data) {
    const html = cleanNotes(n.html || "");
    if (
      renderedNoteProfile !== data ||
      renderedNoteId !== n.id ||
      renderedNoteHtml !== html
    ) {
      noteEditor.innerHTML = html;
      renderedNoteHtml = html;
      renderedNoteId = n.id;
      renderedNoteProfile = data;
      resetNoteModes();
    }
    if (document.activeElement !== $("noteTitle"))
      $("noteTitle").value = n.title || "";
    $("notePin").textContent = n.pin ? "Unpin" : "Pin";
    $("notePin").classList.toggle("on", !!n.pin);
  }
  function showNote(id) {
    selectedNoteId = id;
    openNotesView();
  }
  function newNote() {
    const n = {
      id: uid(),
      title: "",
      html: "",
      pin: false,
      updated: Date.now(),
    };
    noteItems().push(n);
    save();
    showNote(n.id);
    $("noteTitle").focus();
  }
  function saveNote() {
    const n = selectedNote();
    if (!n) return;
    n.html = cleanNotes(noteEditor.innerHTML);
    n.updated = Date.now();
    renderedNoteHtml = n.html;
    renderedNoteProfile = getProfileData();
    save();
  }
  function openNotes(clearSearch = false) {
    selectedNoteId = null;
    if (clearSearch) $("noteSearch").value = "";
    openNotesView();
  }
  $("notesNav").onclick = () => openNotes(true);
  $("noteBack").onclick = () => {
    selectedNoteId = null;
    syncNotesView();
  };
  $("noteNew").onclick = newNote;
  $("noteSearch").oninput = drawNoteCards;
  $("noteTitle").oninput = () => {
    const n = selectedNote();
    if (n) {
      n.title = $("noteTitle").value;
      n.updated = Date.now();
      save();
    }
  };
  $("notePin").onclick = () => {
    const n = selectedNote();
    if (n) {
      n.pin = !n.pin;
      save();
      syncNotesView();
    }
  };
  $("noteCopy").onclick = () => {
    const n = selectedNote();
    if (n) {
      const copy = {
        ...n,
        id: uid(),
        title: (n.title || "Untitled note") + " (copy)",
        pin: false,
        updated: Date.now(),
      };
      noteItems().push(copy);
      save();
      showNote(copy.id);
    }
  };
  $("noteDelete").onclick = async () => {
    const n = selectedNote();
    const owner = getProfileData();
    if (
      n &&
      (await askConfirm(
        `Delete “${n.title || "Untitled note"}”?`,
        "Delete note",
        { destructive: true },
      )) &&
      getProfileData() === owner &&
      noteItems().includes(n)
    ) {
      noteItems().splice(noteItems().indexOf(n), 1);
      selectedNoteId = null;
      save();
      syncNotesView();
    }
  };
  noteEditor.oninput = saveNote;
  noteEditor.addEventListener("paste", (e) => {
    e.preventDefault();
    document.execCommand(
      "insertText",
      false,
      e.clipboardData.getData("text/plain"),
    );
    saveNote();
  });
  noteEditor.addEventListener("drop", (e) => e.preventDefault());
  function toggleCheck(el) {
    el.dataset.noteCheck = el.dataset.noteCheck === "1" ? "0" : "1";
    el.textContent = el.dataset.noteCheck === "1" ? "☑" : "☐";
    el.setAttribute("aria-checked", String(el.dataset.noteCheck === "1"));
    saveNote();
  }
  noteEditor.addEventListener("click", (e) => {
    const c = e.target.closest("[data-note-check]");
    if (c) {
      e.preventDefault();
      toggleCheck(c);
    }
    const a = e.target.closest("a");
    if (a) {
      e.preventDefault();
      const u = safeURL(a.href);
      if (u) window.open(u, "_blank", "noopener,noreferrer");
    }
  });
  noteEditor.addEventListener("keydown", (e) => {
    if (
      e.target.matches("[data-note-check]") &&
      [" ", "Enter"].includes(e.key)
    ) {
      e.preventDefault();
      toggleCheck(e.target);
    }
  });
  const noteFormats = ["bold", "italic", "underline"];
  const noteModes = new Set();
  let checkMode = false;
  let noteRange = null;
  const checkMarkup =
    '<span data-note-check="0" contenteditable="false" role="checkbox" aria-checked="false" tabindex="0">☐</span> &nbsp;';
  function paintNoteModes() {
    for (const b of document.querySelectorAll("[data-format]")) {
      const cmd = b.dataset.format;
      if (cmd === "check" || noteFormats.includes(cmd)) {
        const on = cmd === "check" ? checkMode : noteModes.has(cmd);
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
      }
    }
  }
  function resetNoteModes() {
    noteModes.clear();
    checkMode = false;
    noteRange = null;
    paintNoteModes();
  }
  function rememberNoteRange() {
    const sel = getSelection();
    if (
      sel.rangeCount &&
      noteEditor.contains(sel.anchorNode) &&
      noteEditor.contains(sel.focusNode)
    )
      noteRange = sel.getRangeAt(0).cloneRange();
  }
  function focusNoteRange(range = noteRange) {
    noteEditor.focus();
    const sel = getSelection();
    if (
      range &&
      noteEditor.contains(range.startContainer) &&
      noteEditor.contains(range.endContainer)
    ) {
      sel.removeAllRanges();
      sel.addRange(range);
    } else if (!sel.rangeCount || !noteEditor.contains(sel.anchorNode)) {
      const r = document.createRange();
      r.selectNodeContents(noteEditor);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  }
  function applyNoteModes() {
    document.execCommand("styleWithCSS", false, false);
    for (const cmd of noteFormats) {
      if (document.queryCommandState(cmd) !== noteModes.has(cmd))
        document.execCommand(cmd, false, null);
    }
  }
  function nextNoteTask(e) {
    if (!checkMode || e.isComposing || e.defaultPrevented) return;
    e.preventDefault();
    document.execCommand("insertParagraph", false, null);
    document.execCommand("insertHTML", false, checkMarkup);
    applyNoteModes();
    rememberNoteRange();
    saveNote();
  }
  noteEditor.addEventListener("keydown", (e) => {
    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      !e.target.matches("[data-note-check]")
    )
      nextNoteTask(e);
  });
  noteEditor.addEventListener("beforeinput", (e) => {
    if (e.inputType === "insertParagraph") nextNoteTask(e);
    else if (
      e.inputType === "insertText" &&
      e.cancelable &&
      getSelection()?.isCollapsed
    )
      applyNoteModes();
  });
  noteEditor.addEventListener("input", rememberNoteRange);
  document.addEventListener("selectionchange", rememberNoteRange);
  const noteLinkDialog = $("noteLinkDialog");
  const noteLinkURL = $("noteLinkURL");
  let noteLinkSelection = null;
  $("noteLinkCancel").onclick = () => noteLinkDialog.close();
  noteLinkURL.oninput = () => noteLinkURL.setCustomValidity("");
  noteLinkDialog.addEventListener("close", () => {
    noteLinkSelection = null;
  });
  noteLinkDialog.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    const address = noteLinkURL.value.trim();
    const url =
      address &&
      safeURL(
        /^[a-z][a-z\d+.-]*:/i.test(address) ? address : `https://${address}`,
      );
    if (!url) {
      noteLinkURL.setCustomValidity("Enter a valid website URL.");
      noteLinkURL.reportValidity();
      return;
    }
    const selection = noteLinkSelection;
    noteLinkDialog.close();
    if (!selection || selection.note !== selectedNote()) return;
    focusNoteRange(selection.range);
    if (getSelection().isCollapsed) {
      document.execCommand(
        "insertHTML",
        false,
        `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`,
      );
    } else {
      document.execCommand("createLink", false, url);
    }
    rememberNoteRange();
    saveNote();
  };
  for (const b of document.querySelectorAll("[data-format]")) {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => {
      const cmd = b.dataset.format;
      focusNoteRange();
      const sel = getSelection();
      if (noteFormats.includes(cmd)) {
        document.execCommand("styleWithCSS", false, false);
        const on = !noteModes.has(cmd);
        if (document.queryCommandState(cmd) !== on)
          document.execCommand(cmd, false, null);
        if (on) noteModes.add(cmd);
        else noteModes.delete(cmd);
      } else if (cmd === "heading")
        document.execCommand("formatBlock", false, "h3");
      else if (cmd === "check") {
        checkMode = !checkMode;
        if (checkMode) {
          document.execCommand("insertHTML", false, checkMarkup);
          applyNoteModes();
        }
      } else if (cmd === "link") {
        if (!sel.rangeCount) return;
        noteLinkSelection = {
          note: selectedNote(),
          range: sel.getRangeAt(0).cloneRange(),
        };
        noteLinkURL.value = "";
        noteLinkURL.setCustomValidity("");
        noteLinkDialog.showModal();
        return;
      } else document.execCommand(cmd, false, null);
      paintNoteModes();
      rememberNoteRange();
      saveNote();
    };
  }

  return { openNotes, showNote, newNote, noteItems, syncNotesView };
}

export { createNotesEditor };
