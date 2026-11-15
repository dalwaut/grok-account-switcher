// Grok Account Switcher — the bubble.
// A draggable circle showing the active account. Click: saved accounts fan out
// around it; click one to reload Grok as that account. "+" saves the account
// signed in now, or signs out locally so another can be added.
// Right-click an account: rename / picture / remove.

(() => {
  if (window.top !== window || document.getElementById("grok-switcher-host")) return;

  const SIZE = 48, ITEM = 40, MARGIN = 8;
  const host = document.createElement("div");
  host.id = "grok-switcher-host";
  host.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
<style>
  :host { all: initial; }
  * { box-sizing: border-box; font-family: system-ui, sans-serif; }
  .c { position: fixed; border-radius: 50%; display: grid; place-items: center; overflow: hidden;
       color: #fff; font-weight: 600; user-select: none; cursor: pointer;
       box-shadow: 0 2px 10px rgba(0,0,0,.35); transition: transform .18s ease, left .2s ease, top .2s ease, opacity .2s ease; }
  .c img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; -webkit-user-drag: none; }
  .main { width: ${SIZE}px; height: ${SIZE}px; font-size: 18px; background: #222; border: 2px solid rgba(255,255,255,.85); cursor: grab; touch-action: none; -webkit-user-drag: none; }
  .main.dragging { cursor: grabbing; transition: none; transform: scale(1.06); }
  .main.unsaved { border-color: #f5b301; animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 6px rgba(245,179,1,.35); } }
  .item { width: ${ITEM}px; height: ${ITEM}px; font-size: 15px; opacity: 0; transform: scale(.3); pointer-events: none; border: 2px solid rgba(255,255,255,.6); }
  .open .item { opacity: 1; transform: scale(1); pointer-events: auto; }
  .item:hover { transform: scale(1.12); }
  .item.active { border: 3px solid #4ade80; }
  .item.add { background: #3a3a3a; font-size: 22px; font-weight: 400; }
  .tip { position: fixed; pointer-events: none; background: rgba(20,20,20,.92); color: #fff; font-size: 12px;
         padding: 3px 7px; border-radius: 6px; white-space: nowrap; opacity: 0; transition: opacity .12s; }
  .tip.show { opacity: 1; }
  .busy { position: fixed; inset: 0; background: rgba(0,0,0,.35); display: none; place-items: center; color: #fff; font-size: 15px; }
  .busy.show { display: grid; }
</style>
<div class="wrap"></div>
<div class="tip"></div>
<div class="busy">Switching account…</div>`;
  const wrap = root.querySelector(".wrap"), tip = root.querySelector(".tip"), busy = root.querySelector(".busy");
  (document.body || document.documentElement).appendChild(host);

  let state = { accounts: [], activeId: null, loggedIn: false };
  let pos = null, open = false;

  const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => {
    if (chrome.runtime.lastError || !r) return res(null);
    if (!r.ok) alert("Account switcher: " + r.error);
    res(r.ok ? r.state : null);
  }));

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
    const items = [...state.accounts.map((a) => ({ acc: a })), { add: true }];
    const n = items.length;
    const GAP = ITEM + 14, MAXSPREAD = Math.PI * 1.4;
    const R = Math.max(76, ((n - 1) * GAP) / MAXSPREAD);
    const base = Math.atan2(innerHeight / 2 - pos.y, innerWidth / 2 - pos.x);
    const spread = Math.min(MAXSPREAD, ((n - 1) * GAP) / R);
    items.forEach((it, i) => {
      const el = document.createElement("div");
      el.className = "c item" + (it.add ? " add" : "") + (it.acc && it.acc.id === state.activeId ? " active" : "");
      const ang = n === 1 ? base : base - spread / 2 + (spread * i) / (n - 1);
      const cx = open ? pos.x + R * Math.cos(ang) : pos.x;
      const cy = open ? pos.y + R * Math.sin(ang) : pos.y;
      el.style.left = cx - ITEM / 2 + "px";
      el.style.top = cy - ITEM / 2 + "px";
      if (it.add) {
        el.textContent = "+";
        const mode = unsaved ? "save" : state.loggedIn ? "another" : "signin";
        el.dataset.tip = { save: "Save this signed-in account", another: "Sign in to another account", signin: "Sign in to Grok first, then + saves it" }[mode];
        el.onclick = (e) => { e.stopPropagation(); addClicked(mode); };
      } else {
        face(el, it.acc, "?");
        el.dataset.tip = it.acc.name + (it.acc.id === state.activeId ? " (current)" : "");
        el.onclick = (e) => { e.stopPropagation(); switchTo(it.acc); };
        el.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); manage(it.acc); };
      }
      el.onmouseenter = () => showTip(el, el.dataset.tip);
      el.onmouseleave = hideTip;
      wrap.appendChild(el);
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
        else if (clicked) open = !open;
        hideTip(); render();
      };
      main.onpointerup = () => finish(true);
      main.onpointercancel = () => finish(false);
    };
    main.ondragstart = (e) => e.preventDefault();
  }

  async function switchTo(acc) {
    if (acc.id === state.activeId) { open = false; render(); return; }
    busy.classList.add("show");
    const s = await send({ op: "switch", id: acc.id });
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
      await send({ op: "addAnother" });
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

  document.addEventListener("pointerdown", (e) => { if (open && !e.composedPath().includes(host)) { open = false; render(); } }, true);
  document.addEventListener("keydown", (e) => { if (open && e.key === "Escape") { open = false; render(); } });
  addEventListener("resize", () => { clampPos(); render(); });
  chrome.storage.onChanged.addListener(async (ch) => {
    if (ch.accounts || ch.activeId) { const s = await send({ op: "state" }); if (s) { state = s; render(); } }
  });

  (async () => {
    const { pos: p } = await chrome.storage.local.get("pos");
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
