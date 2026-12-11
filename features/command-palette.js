function initializeCommandPalette({
  $,
  getCommands,
  getSearchCommand,
  renderIcon,
  closeMenu,
  closeDrawer,
}) {
  const dlg = $("palette");
  const input = $("palQuery");
  const results = $("palResults");
  let items = [];
  let active = 0;
  let previous = null;
  let recent = [];
  try {
    recent = JSON.parse(localStorage.getItem("ozvault-palette-recent") || "[]");
    if (!Array.isArray(recent)) recent = [];
  } catch {}
  function score(c, q) {
    const name = c.name.toLowerCase();
    const hay = (name + " " + c.group + " " + c.extra).toLowerCase();
    if (!q) return 0;
    if (name === q) return 100;
    if (name.startsWith(q)) return 80;
    if (name.includes(q)) return 65;
    if (q.split(/\s+/).every((w) => hay.includes(w))) return 45;
    if (q.length < 3) return -1;
    let i = 0;
    for (const ch of name) if (ch === q[i]) i++;
    return i === q.length ? 10 : -1;
  }
  function draw() {
    const raw = input.value.trim();
    const q = raw.toLowerCase();
    const all = getCommands();
    const matches = q
      ? all
          .map((c) => ({ c, s: score(c, q) }))
          .filter((x) => x.s >= 0)
          .sort((a, b) => b.s - a.s)
          .map((x) => x.c)
      : [
          ...recent.map((id) => all.find((c) => c.id === id)).filter(Boolean),
          ...all.filter((c) => !recent.includes(c.id)),
        ];
    const searchCommand = getSearchCommand(raw);
    if (searchCommand) matches.unshift(searchCommand);
    drawResults(matches.slice(0, 60));
  }
  const resultCategories = {
    task: "Entries",
    sub: "Entries",
    nav: "Pages",
    notes: "Pages",
    links: "Pages",
    vacation: "Pages",
    note: "Notes",
    link: "Quick Links",
    char: "Characters",
    theme: "Settings",
    backup: "Settings",
    "wiki-search": "RuneScape Wiki",
    "pvme-search": "PvM Encyclopedia",
  };
  function drawResults(matches) {
    const groups = new Map();
    for (const command of matches) {
      const label = resultCategories[command.id.split(":")[0]] || "Actions";
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(command);
    }
    items = [];
    active = 0;
    results.replaceChildren();
    for (const [label, commands] of groups) {
      let group = results;
      if (groups.size > 1) {
        group = document.createElement("div");
        const heading = document.createElement("div");
        heading.id = "pal-group-" + items.length;
        heading.className = "pal-group-title";
        heading.textContent = label;
        group.className = "pal-group";
        group.setAttribute("role", "group");
        group.setAttribute("aria-labelledby", heading.id);
        group.append(heading);
        results.append(group);
      }
      for (const command of commands) {
        const index = items.push(command) - 1;
        const option = document.createElement("div");
        option.id = "pal-option-" + index;
        option.className = "pal-option";
        option.setAttribute("role", "option");
        const icon = document.createElement("span");
        const copy = document.createElement("span");
        const name = document.createElement("strong");
        const detail = document.createElement("small");
        icon.className = "pal-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = renderIcon(command.icon);
        name.textContent = command.name;
        detail.textContent = command.group;
        copy.append(name, detail);
        option.append(icon, copy);
        option.onpointerdown = (e) => {
          if (e.pointerType === "mouse") e.preventDefault();
        };
        option.onclick = () => run(index);
        group.append(option);
      }
    }
    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "No matching commands";
      results.append(empty);
    }
    $("palCount").textContent =
      items.length + (items.length === 1 ? " result" : " results");
    select(0);
  }
  function select(i) {
    if (!items.length) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    active = (i + items.length) % items.length;
    const options = results.querySelectorAll(".pal-option");
    options.forEach((option, index) =>
      option.setAttribute("aria-selected", String(index === active)),
    );
    input.setAttribute("aria-activedescendant", options[active].id);
    options[active].scrollIntoView({ block: "nearest" });
  }
  function run(i) {
    const c = items[i];
    if (!c) return;
    recent = [c.id, ...recent.filter((id) => id !== c.id)].slice(0, 8);
    try {
      localStorage.setItem("ozvault-palette-recent", JSON.stringify(recent));
    } catch {}
    dlg.close();
    c.run();
  }
  function open() {
    if (dlg.open) {
      dlg.close();
      return;
    }
    if (document.querySelector("dialog[open]")) return;
    previous = document.activeElement;
    closeMenu();
    closeDrawer();
    input.value = "";
    dlg.showModal();
    draw();
    input.focus();
  }
  $("paletteOpen").onclick = open;
  $("palClose").onclick = () => dlg.close();
  for (const button of $("palSites").querySelectorAll("[data-search-prefix]")) {
    button.onclick = () => {
      const term = input.value.trim().replace(/^(wiki|pvme)(?:\s+|$)/i, "");
      input.value = button.dataset.searchPrefix + " " + term;
      draw();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    };
  }
  input.oninput = draw;
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      select(active + (e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      run(active);
    }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
      if (!dlg.open && document.querySelector("dialog[open]")) return;
      e.preventDefault();
      open();
    }
  });
  dlg.addEventListener("cancel", () => {
    if (previous?.isConnected) requestAnimationFrame(() => previous.focus());
  });
}

export { initializeCommandPalette };
