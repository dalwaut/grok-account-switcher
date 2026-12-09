// Grok Account Switcher — background.
//
// An "account" is a saved snapshot of every cookie for grok.com and x.ai
// (accounts.x.ai is where Grok signs in). Switching = snapshot the active
// account's cookies (so refreshed tokens are kept), wipe both domains' cookies
// and site storage, restore the target's cookies, reload.
//
// Snapshots live only in this browser profile's extension storage, unencrypted.
// They are login sessions: nothing is sent anywhere, and they should never be
// copied between machines.

const DOMAINS = ["grok.com", "x.ai"];
const ORIGINS = ["https://grok.com", "https://accounts.x.ai", "https://x.ai"];
const HOME = "https://grok.com/";
const COLORS = ["#6553ee", "#e0533d", "#1f9d74", "#d48a00", "#2b7de9", "#b8459c", "#5b7083"];

async function load() {
  const s = await chrome.storage.local.get({ accounts: [], activeId: null });
  return s;
}
const save = (patch) => chrome.storage.local.set(patch);

async function snapshot() {
  const all = [];
  for (const domain of DOMAINS) all.push(...(await chrome.cookies.getAll({ domain })));
  const seen = new Set();
  return all.filter((c) => {
    const k = `${c.domain}|${c.path}|${c.name}|${c.partitionKey ? JSON.stringify(c.partitionKey) : ""}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const cookieUrl = (c) => `http${c.secure ? "s" : ""}://${c.domain.replace(/^\./, "")}${c.path}`;

async function clearCookies() {
  for (const c of await snapshot()) {
    const d = { url: cookieUrl(c), name: c.name, storeId: c.storeId };
    if (c.partitionKey) d.partitionKey = c.partitionKey;
    await chrome.cookies.remove(d).catch(() => {});
  }
}

async function restore(cookies) {
  const now = Date.now() / 1000;
  for (const c of cookies || []) {
    if (!c.session && c.expirationDate && c.expirationDate < now) continue;
    const d = {
      url: cookieUrl(c), name: c.name, value: c.value, path: c.path,
      secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite,
    };
    if (!c.hostOnly) d.domain = c.domain;
    if (!c.session && c.expirationDate) d.expirationDate = c.expirationDate;
    if (c.partitionKey) d.partitionKey = c.partitionKey;
    await chrome.cookies.set(d).catch((e) => console.warn("cookie set failed", c.name, e));
  }
}

async function clearSiteData() {
  await chrome.browsingData
    .remove({ origins: ORIGINS }, { localStorage: true, indexedDB: true, cacheStorage: true, serviceWorkers: true })
    .catch(() => {});
}

// Logged in = an x.ai session cookie is present. Name measured on 2026-11-14
// as sso / sso-rw; anything sso* counts.
async function loggedIn() {
  return hasLogin(await snapshot());
}

const hasLogin = (cookies) => (cookies || []).some((c) => /^sso/.test(c.name));

// Save the active account's current cookies, unless the browser is signed out.
// A signed-out jar (session ended on xAI's side, or signed out by hand) used to
// replace the saved login with nothing; now the last saved login is kept and
// the slot is marked signedOut, so it is obvious which one needs a fresh sign-in.
async function stashActive(st) {
  if (!st.activeId) return;
  const a = st.accounts.find((x) => x.id === st.activeId);
  if (!a) return;
  const now = await snapshot();
  if (!hasLogin(now)) { a.signedOut = true; return; }
  await embedActiveAvatar(st);
  a.cookies = now;
  a.signedOut = false;
}

// Take every Grok tab off the site before its cookies are touched. A Grok page
// left running through a switch keeps making requests while the cookies are
// gone or half restored, and the saved logins kept coming back signed out
// (measured 2026-12-08: three accounts in one day, each on a switch to it).
// With no Grok page alive, nothing can talk to xAI in the middle of a switch.
const SITE_TABS = ["https://grok.com/*", "https://*.grok.com/*", "https://x.ai/*", "https://*.x.ai/*"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function park() {
  const here = chrome.runtime.getURL("switching.html");
  const tabs = await chrome.tabs.query({ url: SITE_TABS }).catch(() => []);
  for (const t of tabs) await chrome.tabs.update(t.id, { url: here }).catch(() => {});
  for (let i = 0; i < 40; i++) {
    const left = await chrome.tabs.query({ url: SITE_TABS }).catch(() => []);
    if (!left.length) break;
    await sleep(50);
  }
  await sleep(150); // let the old page's workers and in-flight requests die
  return tabs.map((t) => t.id);
}

async function go(tabId) {
  if (tabId != null) await chrome.tabs.update(tabId, { url: HOME }).catch(() => {});
}

// Profile pictures on assets.grok.com answer 403 without that account's login
// cookies, so a stored URL only ever showed the active account's face (measured
// 2026-11-14). Fetch it while the account is signed in and keep it as a small
// data: URL instead (grok.com's CSP allows data: images).
async function toDataUrl(url) {
  if (!url || url.startsWith("data:")) return url;
  const r = await fetch(url, { credentials: "include" });
  if (!r.ok) throw new Error(`avatar ${r.status}`);
  const bmp = await createImageBitmap(await r.blob());
  const c = new OffscreenCanvas(96, 96);
  const g = c.getContext("2d");
  const k = Math.max(96 / bmp.width, 96 / bmp.height);
  g.drawImage(bmp, (96 - bmp.width * k) / 2, (96 - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return "data:image/png;base64," + btoa(bin);
}

// Only the signed-in account's picture can be fetched, so fix that one now.
async function embedActiveAvatar(st) {
  const a = st.accounts.find((x) => x.id === st.activeId);
  if (!a?.avatar || a.avatar.startsWith("data:")) return false;
  try { a.avatar = await toDataUrl(a.avatar); return true; }
  catch (e) { console.warn("avatar embed failed", e); return false; }
}

const publicState = async () => {
  const st = await load();
  const li = await loggedIn();
  let dirty = false;
  // The active slot's mark follows the browser: signing in there clears it.
  const a = st.accounts.find((x) => x.id === st.activeId);
  if (a && !!a.signedOut !== !li) { a.signedOut = !li; dirty = true; }
  if (li && (await embedActiveAvatar(st))) dirty = true;
  if (dirty) await save({ accounts: st.accounts });
  return {
    accounts: st.accounts.map(({ id, name, avatar, color, signedOut }) => ({ id, name, avatar, color, signedOut: !!signedOut })),
    activeId: st.activeId,
    loggedIn: li,
  };
};

const ops = {
  state: publicState,

  async switch({ id }, tabId) {
    const st = await load();
    if (id === st.activeId) return publicState();
    const target = st.accounts.find((x) => x.id === id);
    if (!target) throw new Error("no such account");
    await stashActive(st);
    const parked = await park();
    await clearCookies();
    await clearSiteData();
    await restore(target.cookies);
    await save({ accounts: st.accounts, activeId: id });
    for (const t of new Set([tabId, ...parked])) await go(t);
    return publicState();
  },

  // Save whatever is signed in right now as a new account.
  async saveCurrent({ name, avatar }) {
    const st = await load();
    const id = crypto.randomUUID();
    st.accounts.push({
      id, name: (name || "Account").slice(0, 40), avatar: (await toDataUrl(avatar).catch(() => avatar)) || null, srcUrl: avatar || null,
      color: COLORS[st.accounts.length % COLORS.length], cookies: await snapshot(),
    });
    await save({ accounts: st.accounts, activeId: id });
    return publicState();
  },

  // Keep the active account, sign out of it locally, land on the login page.
  async addAnother(_m, tabId) {
    const st = await load();
    await stashActive(st);
    const parked = await park();
    await clearCookies();
    await clearSiteData();
    await save({ accounts: st.accounts, activeId: null });
    for (const t of new Set([tabId, ...parked])) await go(t);
    return publicState();
  },

  // The page shows the signed-in account's current picture; its URL changes
  // when the picture does, so refresh from it on every load (unless the
  // picture was set by hand).
  async refreshAvatar({ url }) {
    const st = await load();
    const a = st.accounts.find((x) => x.id === st.activeId);
    if (!a || !url || a.manualAvatar || a.srcUrl === url) return publicState();
    try {
      a.avatar = await toDataUrl(url);
      a.srcUrl = url;
      await save({ accounts: st.accounts });
    } catch (e) { console.warn("avatar refresh failed", e); }
    return publicState();
  },

  async rename({ id, name }) {
    const st = await load();
    const a = st.accounts.find((x) => x.id === id);
    if (a && name) a.name = name.slice(0, 40);
    await save({ accounts: st.accounts });
    return publicState();
  },

  async setAvatar({ id, avatar }) {
    const st = await load();
    const a = st.accounts.find((x) => x.id === id);
    if (a) {
      a.avatar = (st.activeId === id ? await toDataUrl(avatar).catch(() => avatar) : avatar) || null;
      a.manualAvatar = !!avatar;
    }
    await save({ accounts: st.accounts });
    return publicState();
  },

  async remove({ id }) {
    const st = await load();
    await save({
      accounts: st.accounts.filter((x) => x.id !== id),
      activeId: st.activeId === id ? null : st.activeId,
    });
    return publicState();
  },
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const fn = ops[msg?.op];
  if (!fn) return false;
  fn(msg, sender.tab?.id)
    .then((r) => reply({ ok: true, state: r }))
    .catch((e) => reply({ ok: false, error: String(e?.message || e) }));
  return true;
});
