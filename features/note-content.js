import { safeURL } from "../core/urls.js";
function cleanNotes(html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  const allowed = new Set([
    "DIV",
    "P",
    "BR",
    "B",
    "STRONG",
    "I",
    "EM",
    "U",
    "H2",
    "H3",
    "UL",
    "OL",
    "LI",
    "A",
    "SPAN",
    "BLOCKQUOTE",
  ]);
  function walk(parent) {
    for (const el of [...parent.children]) {
      if (
        ["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "MATH"].includes(
          el.tagName,
        )
      ) {
        el.remove();
        continue;
      }
      walk(el);
      if (!allowed.has(el.tagName)) {
        el.replaceWith(...el.childNodes);
        continue;
      }
      const href = el.tagName === "A" ? safeURL(el.getAttribute("href")) : "";
      const check = el.tagName === "SPAN" && el.hasAttribute("data-note-check");
      const checked = el.getAttribute("data-note-check") === "1";
      for (const at of [...el.attributes]) el.removeAttribute(at.name);
      if (href) {
        el.href = href;
        el.target = "_blank";
        el.rel = "noopener noreferrer";
      }
      if (check) {
        el.dataset.noteCheck = checked ? "1" : "0";
        el.contentEditable = "false";
        el.setAttribute("role", "checkbox");
        el.setAttribute("aria-checked", String(checked));
        el.tabIndex = 0;
        el.textContent = checked ? "☑" : "☐";
      }
    }
  }
  walk(t.content);
  return t.innerHTML;
}
function noteText(html) {
  const t = document.createElement("template");
  t.innerHTML = cleanNotes(html || "");
  return t.content.textContent || "";
}

export { cleanNotes, noteText };
