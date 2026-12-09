// Grok Account Switcher — the bubble.
// A draggable circle showing the active account. Click: saved accounts fan out
// around it; click one to reload Grok as that account. "+" saves the account
// signed in now, or signs out locally so another can be added.
// Right-click an account: rename / picture / remove. The gear opens settings
// (size, shape, ring colour, idle fade, names), saved in chrome.storage.

(() => {
  if (window.top !== window || document.getElementById("grok-switcher-host")) return;

  const MARGIN = 8;
  const DEFAULTS = { size: 48, shape: "circle", ring: "#ffffff", idle: 100, names: false };
  const RINGS = [
    ["#ffffff", "White"], ["#4ade80", "Green"], ["#60a5fa", "Blue"], ["#a78bfa", "Purple"],
    ["#fb923c", "Orange"], ["#f472b6", "Pink"], ["transparent", "None"],
  ];
  let settings = { ...DEFAULTS };
  let SIZE = 48, ITEM = 40;
  const GEAR = '<svg viewBox="0 0 24 24" width="55%" height="55%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
  const host = document.createElement("div");
  host.id = "grok-switcher-host";
  host.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
<style>
  :host { all: initial; }
  * { box-sizing: border-box; font-family: system-ui, sans-serif; }
  .wrap { --size: 48px; --item: 40px; --radius: 50%; --ring: #fff; --idle: 1; }
  .c { position: fixed; border-radius: var(--radius); display: grid; place-items: center; overflow: hidden;
       color: #fff; font-weight: 600; user-select: none; cursor: pointer;
       box-shadow: 0 2px 10px rgba(0,0,0,.35); transition: transform .18s ease, left .2s ease, top .2s ease, opacity .2s ease; }
  .c img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; -webkit-user-drag: none; }
  .main { width: var(--size); height: var(--size); font-size: calc(var(--size) * .37); background: #222; border: 2px solid var(--ring);
          cursor: grab; touch-action: none; -webkit-user-drag: none; opacity: var(--idle); }
  .main:hover, .open .main, .main.dragging, .wrap.settings .main { opacity: 1; }
  .main.dragging { cursor: grabbing; transition: none; transform: scale(1.06); }
  .main.unsaved { border-color: #f5b301; animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 6px rgba(245,179,1,.35); } }
  .item { width: var(--item); height: var(--item); font-size: calc(var(--item) * .37); opacity: 0; transform: scale(.3); pointer-events: none; border: 2px solid rgba(255,255,255,.6); }
  .open .item { opacity: 1; transform: scale(1); pointer-events: auto; }
  .item:hover { transform: scale(1.12); }
  .item.active { border: 3px solid #4ade80; }
  .item.out { border: 2px dashed #f59e0b; }
  .item.out { color: rgba(255,255,255,.5); }
  .item.out img { filter: grayscale(1); opacity: .45; }
  .item.out.active { border: 3px dashed #f59e0b; }
  .item.add { background: #3a3a3a; font-size: calc(var(--item) * .55); font-weight: 400; }
  .item.gear { background: #2a2a2e; color: #e5e5e5; }
  .label { position: fixed; pointer-events: none; color: #fff; font-size: 11px; font-weight: 500; white-space: nowrap;
           background: rgba(20,20,20,.85); padding: 1px 6px; border-radius: 5px; opacity: 0; transition: opacity .2s; }
  .open .label { opacity: 1; }
  .panel { position: fixed; width: 248px; background: #1b1b1e; color: #ececec; border: 1px solid rgba(255,255,255,.1);
           border-radius: 14px; box-shadow: 0 12px 40px rgba(0,0,0,.45); padding: 14px 16px 12px; font-size: 13px; display: none; }
  .panel.show { display: block; }
  .panel h3 { margin: 0 0 10px; font-size: 13px; font-weight: 600; display: flex; justify-content: space-between; align-items: center; }
  .panel .x { cursor: pointer; opacity: .6; font-size: 16px; line-height: 1; background: none; border: 0; color: inherit; padding: 2px 4px; }
  .panel .x:hover { opacity: 1; }
  .row { margin: 0 0 12px; }
  .row > .k { display: flex; justify-content: space-between; color: #a1a1aa; font-size: 12px; margin-bottom: 6px; }
  .row input[type=range] { width: 100%; accent-color: #e5e5e5; margin: 0; }
  .seg { display: flex; background: #2a2a2e; border-radius: 8px; padding: 2px; }
  .seg button { flex: 1; border: 0; background: none; color: #a1a1aa; padding: 5px 0; border-radius: 6px; font-size: 12px; cursor: pointer; }
  .seg button.on { background: #3f3f46; color: #fff; }
  .sw { display: flex; gap: 8px; }
  .sw button { width: 22px; height: 22px; border-radius: 50%; cursor: pointer; border: 2px solid #3f3f46; padding: 0; }
  .sw button.on { outline: 2px solid #fff; outline-offset: 2px; }
  .sw button.none { background: repeating-linear-gradient(45deg, #2a2a2e 0 4px, #52525b 4px 6px); }
  .toggle { display: flex; justify-content: space-between; align-items: center; color: #d4d4d8; }
  .toggle input { accent-color: #e5e5e5; width: 16px; height: 16px; margin: 0; }
  .foot { display: flex; gap: 8px; margin-top: 4px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.08); }
  .foot button { flex: 1; border: 1px solid #3f3f46; background: none; color: #d4d4d8; border-radius: 8px; padding: 6px 0; font-size: 12px; cursor: pointer; }
  .foot button:hover { background: #27272a; }
  .tip { position: fixed; pointer-events: none; background: rgba(20,20,20,.92); color: #fff; font-size: 12px;
         padding: 3px 7px; border-radius: 6px; white-space: nowrap; opacity: 0; transition: opacity .12s; }
  .tip.show { opacity: 1; }
  .busy { position: fixed; inset: 0; background: rgba(0,0,0,.35); display: none; place-items: center; color: #fff; font-size: 15px; }
  .busy.show { display: grid; }
</style>
<div class="wrap"></div>
<div class="panel" role="dialog" aria-label="Switcher settings"></div>
<div class="tip"></div>
<div class="busy">Switching account…</div>`;
  const wrap = root.querySelector(".wrap"), panel = root.querySelector(".panel"), tip = root.querySelector(".tip"), busy = root.querySelector(".busy");
  (document.body || document.documentElement).appendChild(host);

  let state = { accounts: [], activeId: null, loggedIn: false };
  let pos = null, open = false, settingsOpen = false;

  function applySettings() {
    SIZE = settings.size;
    ITEM = Math.round(SIZE * 0.84);
    wrap.style.setProperty("--size", SIZE + "px");
    wrap.style.setProperty("--item", ITEM + "px");
    wrap.style.setProperty("--radius", settings.shape === "square" ? "28%" : "50%");
    wrap.style.setProperty("--ring", settings.ring);
    wrap.style.setProperty("--idle", String(settings.idle / 100));
  }
  const saveSettings = (patch) => {
    settings = { ...settings, ...patch };
    applySettings();
    if (pos) { clampPos(); render(); }
    chrome.storage.local.set({ settings });
  };

  const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => {
    if (chrome.runtime.lastError || !r) return res(null);
    if (!r.ok) alert("Account switcher: " + r.error);
    res(r.ok ? r.state : null);
  }));

  // Before a switch: drop every Grok cache except the big static assets_* ones,
  // so the background can leave those in place (see clearSiteData). True only
  // if nothing account-specific is left behind.
  async function dropAccountCaches() {
    try {
      for (const k of await caches.keys()) if (!/^assets_/.test(k)) await caches.delete(k);
      return (await caches.keys()).every((k) => /^assets_/.test(k));
    } catch { return false; }
  }

  // "@BoutaByte" -> "B": skip symbols so a handle isn't drawn as "@".
  const initials = (n) =>
    ((n || "").replace(/[^\p{L}\p{N}\s]+/gu, "").trim() || "?")
      .split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  function face(el, acc, fallback) {
    el.textContent = "";
    if (!acc) { el.textContent = fallback; return; }
    el.style.background = acc.color || "#555";
    if (acc.avatar) {
      const img = document.createElement("img");
      img.src = acc.avatar; img.alt = ""; img.draggable = false;
      img.onerror = () => { img.remove(); el.textContent = initials(acc.name); };
      el.appendChild(img);
    } else el.textContent = initials(acc.name);
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function clampPos() {
    pos.x = clamp(pos.x, MARGIN + SIZE / 2, innerWidth - MARGIN - SIZE / 2);
    pos.y = clamp(pos.y, MARGIN + SIZE / 2, innerHeight - MARGIN - SIZE / 2);
  }

  function showTip(el, text) {
    if (!text) return;
    tip.textContent = text;
    const r = el.getBoundingClientRect();
    tip.classList.add("show");
    const w = tip.offsetWidth;
    tip.style.left = clamp(r.left + r.width / 2 - w / 2, 4, innerWidth - w - 4) + "px";
    tip.style.top = (r.top > 30 ? r.top - 26 : r.bottom + 6) + "px";
  }
  const hideTip = () => tip.classList.remove("show");

  function render() {
    wrap.textContent = "";
    wrap.classList.toggle("open", open);
    const active = state.accounts.find((a) => a.id === state.activeId);
    const unsaved = !active && state.loggedIn;

    // Fan items on an arc that faces the middle of the screen, so it never
    // spills off the edge the bubble is parked against.
    wrap.classList.toggle("settings", settingsOpen);
    const items = [...state.accounts.map((a) => ({ acc: a })), { add: true }, { gear: true }];
    const n = items.length;
    const GAP = ITEM + (settings.names ? 26 : 14), MAXSPREAD = Math.PI * 1.4;
    const R = Math.max(SIZE / 2 + ITEM / 2 + 32, ((n - 1) * GAP) / MAXSPREAD);
    const base = Math.atan2(innerHeight / 2 - pos.y, innerWidth / 2 - pos.x);
    const spread = Math.min(MAXSPREAD, ((n - 1) * GAP) / R);
    items.forEach((it, i) => {
      const el = document.createElement("div");
      el.className = "c item" + (it.add ? " add" : "") + (it.gear ? " gear" : "") + (it.acc && it.acc.id === state.activeId ? " active" : "") + (it.acc && it.acc.signedOut ? " out" : "");
      const ang = n === 1 ? base : base - spread / 2 + (spread * i) / (n - 1);
      // Keep every circle fully on screen, even when the bubble hugs an edge.
      const e = ITEM / 2 + 4;
      const cx = clamp(open ? pos.x + R * Math.cos(ang) : pos.x, e, innerWidth - e);
      const cy = clamp(open ? pos.y + R * Math.sin(ang) : pos.y, e, innerHeight - e);
      el.style.left = cx - ITEM / 2 + "px";
      el.style.top = cy - ITEM / 2 + "px";
      if (it.gear) {
        el.innerHTML = GEAR;
        el.dataset.tip = "Settings";
        el.onclick = (e) => { e.stopPropagation(); openSettings(); };
      } else if (it.add) {
        el.textContent = "+";
        const mode = unsaved ? "save" : state.loggedIn ? "another" : "signin";
        el.dataset.tip = { save: "Save this signed-in account", another: "Sign in to another account", signin: "Sign in to Grok first, then + saves it" }[mode];
        el.onclick = (e) => { e.stopPropagation(); addClicked(mode); };
      } else {
        face(el, it.acc, "?");
        el.dataset.tip = it.acc.name + (it.acc.signedOut ? " (signed out)" : it.acc.id === state.activeId ? " (current)" : "");
        el.onclick = (e) => { e.stopPropagation(); switchTo(it.acc); };
        el.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); manage(it.acc); };
      }
      el.onmouseenter = () => (!settings.names || !it.acc) && showTip(el, el.dataset.tip);
      el.onmouseleave = hideTip;
      wrap.appendChild(el);
      if (settings.names && it.acc) {
        const lb = document.createElement("div");
        lb.className = "label";
        lb.textContent = it.acc.name + (it.acc.signedOut ? " · signed out" : "");
        wrap.appendChild(lb);
        const w = lb.offsetWidth;
        lb.style.left = clamp(cx - w / 2, 4, innerWidth - w - 4) + "px";
        lb.style.top = cy + ITEM / 2 + 3 + "px";
      }
    });

    const main = document.createElement("div");
    main.className = "c main" + (unsaved ? " unsaved" : "");
    main.style.left = pos.x - SIZE / 2 + "px";
    main.style.top = pos.y - SIZE / 2 + "px";
    face(main, active, unsaved ? "?" : "⇄");
    main.dataset.tip = active ? `${active.name} — click to switch` : unsaved ? "This account isn't saved yet — click, then +" : "Grok accounts — sign in, then + to save";
    main.onmouseenter = () => !open && showTip(main, main.dataset.tip);
    main.onmouseleave = hideTip;
    main.oncontextmenu = (e) => { e.preventDefault(); active && manage(active); };
    attachDrag(main);
    wrap.appendChild(main);
  }

  // Click = open/close the picker. Press and move, or press and hold, = move it.
  // The press is preventDefault'ed and the picture is not draggable: otherwise
  // the browser starts dragging the <img> itself (Grok even took it as a file
  // drop), cancels our pointer stream, and only a second press ever moved it.
  const HOLD_MS = 250;
  function attachDrag(main) {
    main.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY, px = pos.x, py = pos.y;
      let dragging = false;
      const lift = () => {
        if (dragging) return;
        dragging = true; open = false; hideTip();
        if (settingsOpen) closeSettings();
        wrap.classList.remove("open"); main.classList.add("dragging");
      };
      const hold = setTimeout(lift, HOLD_MS);
      main.setPointerCapture(e.pointerId);
      main.onpointermove = (m) => {
        if (!dragging) {
          if (Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
          clearTimeout(hold); lift();
        }
        pos.x = px + m.clientX - sx; pos.y = py + m.clientY - sy; clampPos();
        main.style.left = pos.x - SIZE / 2 + "px"; main.style.top = pos.y - SIZE / 2 + "px";
      };
      const finish = (clicked) => {
        clearTimeout(hold);
        main.onpointermove = main.onpointerup = main.onpointercancel = null;
        if (dragging) chrome.storage.local.set({ pos: { x: pos.x / innerWidth, y: pos.y / innerHeight } });
        else if (clicked) { if (settingsOpen) closeSettings(); open = !open; }
        hideTip(); render();
      };
      main.onpointerup = () => finish(true);
      main.onpointercancel = () => finish(false);
    };
    main.ondragstart = (e) => e.preventDefault();
  }

  function openSettings() {
    open = false; settingsOpen = true; hideTip();
    render(); buildPanel();
  }
  function closeSettings() {
    settingsOpen = false; panel.classList.remove("show"); render();
  }
  function placePanel() {
    const w = panel.offsetWidth, h = panel.offsetHeight, gap = 12;
    // Open toward the middle of the screen, beside the bubble.
    let left = pos.x < innerWidth / 2 ? pos.x + SIZE / 2 + gap : pos.x - SIZE / 2 - gap - w;
    let top = pos.y - h / 2;
    panel.style.left = clamp(left, 8, innerWidth - w - 8) + "px";
    panel.style.top = clamp(top, 8, innerHeight - h - 8) + "px";
  }
  function buildPanel() {
    const sz = settings.size;
    panel.innerHTML = `
      <h3>Switcher settings <button class="x" title="Close">✕</button></h3>
      <div class="row"><div class="k"><span>Size</span><span class="v-size">${sz}px</span></div>
        <input type="range" class="i-size" min="28" max="72" step="2" value="${sz}"></div>
      <div class="row"><div class="k"><span>Shape</span></div>
        <div class="seg s-shape"><button data-v="circle">Circle</button><button data-v="square">Rounded</button></div></div>
      <div class="row"><div class="k"><span>Ring</span></div><div class="sw s-ring"></div></div>
      <div class="row"><div class="k"><span>Opacity when idle</span><span class="v-idle">${settings.idle}%</span></div>
        <input type="range" class="i-idle" min="25" max="100" step="5" value="${settings.idle}"></div>
      <div class="row"><label class="toggle"><span>Show account names</span><input type="checkbox" class="i-names"></label></div>
      <div class="foot"><button class="b-pos">Reset position</button><button class="b-def">Reset all</button></div>`;
    const $ = (q) => panel.querySelector(q);
    $(".x").onclick = closeSettings;
    $(".i-size").oninput = (e) => { $(".v-size").textContent = e.target.value + "px"; saveSettings({ size: +e.target.value }); placePanel(); };
    $(".i-idle").oninput = (e) => { $(".v-idle").textContent = e.target.value + "%"; saveSettings({ idle: +e.target.value }); };
    const shape = $(".s-shape");
    const markShape = () => shape.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === settings.shape));
    shape.querySelectorAll("button").forEach((b) => (b.onclick = () => { saveSettings({ shape: b.dataset.v }); markShape(); }));
    markShape();
    const sw = $(".s-ring");
    for (const [c, name] of RINGS) {
      const b = document.createElement("button");
      b.title = name; b.dataset.v = c;
      if (c === "transparent") b.className = "none"; else b.style.background = c;
      b.onclick = () => { saveSettings({ ring: c }); sw.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.v === c)); };
      b.classList.toggle("on", c === settings.ring);
      sw.appendChild(b);
    }
    $(".i-names").checked = settings.names;
    $(".i-names").onchange = (e) => saveSettings({ names: e.target.checked });
    $(".b-pos").onclick = () => {
      pos = { x: innerWidth - 40, y: innerHeight - 110 }; clampPos();
      chrome.storage.local.remove("pos"); render(); placePanel();
    };
    $(".b-def").onclick = () => { saveSettings({ ...DEFAULTS }); buildPanel(); };
    panel.classList.add("show");
    placePanel();
  }

  async function switchTo(acc) {
    if (acc.id === state.activeId) { open = false; render(); return; }
    busy.classList.add("show");
    const s = await send({ op: "switch", id: acc.id, keptAssets: await dropAccountCaches() });
    if (!s) busy.classList.remove("show"); // on success the page reloads
  }

  function guessAvatar() {
    const imgs = [...document.querySelectorAll("img")].filter((i) => {
      const r = i.getBoundingClientRect();
      return r.width >= 16 && r.width <= 64 && /profile|avatar|pbs\.twimg|\/users\//i.test(i.src);
    });
    return imgs.length ? imgs[imgs.length - 1].src : null;
  }

  async function addClicked(mode) {
    open = false; render();
    if (mode === "signin") {
      alert("Sign in to Grok with the Sign in button (top right).\n\nOnce you're in, click the bubble, then + to save that account.");
      return;
    }
    if (mode === "save") {
      const name = prompt("Name for this Grok account:", "");
      if (name === null) return;
      const s = await send({ op: "saveCurrent", name: name || `Account ${state.accounts.length + 1}`, avatar: guessAvatar() });
      if (s) { state = s; render(); }
    } else {
      if (!confirm("Sign in to another Grok account?\n\nThe current account stays saved — you can switch back to it any time.")) return;
      busy.textContent = "Opening sign-in…"; busy.classList.add("show");
      await send({ op: "addAnother", keptAssets: await dropAccountCaches() });
    }
  }

  async function manage(acc) {
    open = false; render();
    const c = prompt(`${acc.name}\n\nType:  r = rename   p = picture (image URL)   d = remove`, "");
    if (!c) return;
    const k = c.trim().toLowerCase()[0];
    let s = null;
    if (k === "r") { const n = prompt("New name:", acc.name); if (n) s = await send({ op: "rename", id: acc.id, name: n }); }
    else if (k === "p") { const u = prompt("Image URL (blank = initials):", acc.avatar || ""); if (u !== null) s = await send({ op: "setAvatar", id: acc.id, avatar: u.trim() }); }
    else if (k === "d") { if (confirm(`Remove "${acc.name}" from the switcher?\n(Its saved sign-in is forgotten.)`)) s = await send({ op: "remove", id: acc.id }); }
    if (s) { state = s; render(); }
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.composedPath().includes(host)) return;
    if (settingsOpen) closeSettings();
    if (open) { open = false; render(); }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (settingsOpen) closeSettings();
    if (open) { open = false; render(); }
  });
  addEventListener("resize", () => { clampPos(); render(); if (settingsOpen) placePanel(); });
  chrome.storage.onChanged.addListener(async (ch) => {
    if (ch.settings && ch.settings.newValue) {
      settings = { ...DEFAULTS, ...ch.settings.newValue }; applySettings(); clampPos(); render();
    }
    if (ch.accounts || ch.activeId) { const s = await send({ op: "state" }); if (s) { state = s; render(); } }
  });

  (async () => {
    const { pos: p, settings: st } = await chrome.storage.local.get(["pos", "settings"]);
    settings = { ...DEFAULTS, ...(st || {}) };
    applySettings();
    pos = p ? { x: p.x * innerWidth, y: p.y * innerHeight } : { x: innerWidth - 40, y: innerHeight - 110 };
    clampPos();
    const s = await send({ op: "state" });
    if (s) state = s;
    render();
    // Grok draws the sidebar avatar after load; look a few times.
    for (const ms of [1500, 4000, 9000]) {
      setTimeout(async () => {
        if (!state.activeId) return;
        const url = guessAvatar();
        if (!url) return;
        const s2 = await send({ op: "refreshAvatar", url });
        if (s2) { state = s2; render(); }
      }, ms);
    }
  })();
})();
