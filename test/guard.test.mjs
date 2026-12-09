// Runs background.js against a fake chrome API: no browser, no network, no real logins.
//   node test/guard.test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");

function world() {
  let jar = [];
  const store = {};
  const key = (c) => `${c.domain}|${c.path}|${c.name}`;
  const chrome = {
    storage: { local: {
      get: async (d) => (d && typeof d === "object" ? Object.fromEntries(Object.keys(d).map((k) => [k, k in store ? structuredClone(store[k]) : d[k]])) : structuredClone(store)),
      set: async (p) => { Object.assign(store, structuredClone(p)); },
    } },
    cookies: {
      getAll: async ({ domain }) => jar.filter((c) => c.domain.replace(/^\./, "").endsWith(domain)).map((c) => ({ ...c })),
      remove: async ({ url, name }) => { const h = new URL(url).hostname; jar = jar.filter((c) => !(c.name === name && c.domain.replace(/^\./, "") === h)); },
      set: async (d) => { const c = { domain: d.domain || new URL(d.url).hostname, hostOnly: !d.domain, path: d.path, name: d.name, value: d.value, secure: d.secure, httpOnly: d.httpOnly, sameSite: d.sameSite, expirationDate: d.expirationDate, session: !d.expirationDate }; jar = jar.filter((x) => key(x) !== key(c)); jar.push(c); },
    },
    browsingData: { remove: async () => {} },
    // one Grok tab; `log` records, in order, where the tab is and when cookies change
    tabs: {
      query: async () => (tab.url.startsWith("https://grok.com/") ? [{ id: 1, url: tab.url }] : []),
      update: async (id, { url }) => { tab.url = url; log.push("tab:" + (url.startsWith("https://grok.com/") ? "grok" : "parked")); },
    },
    runtime: { onMessage: { addListener: () => {} }, getURL: (p) => "chrome-extension://test/" + p },
  };
  const tab = { url: "https://grok.com/" }; const log = [];
  for (const k of ["remove", "set"]) { const f = chrome.cookies[k]; chrome.cookies[k] = async (d) => { log.push(tab.url.startsWith("https://grok.com/") ? "cookie-change-with-grok-open" : "cookie-change"); return f(d); }; }
  const ctx = vm.createContext({ chrome, setTimeout, console: { warn() {}, log() {} }, crypto, fetch: async () => { throw new Error("no network"); }, URL });
  vm.runInContext(src + "\n;globalThis.ops = ops;", ctx);
  return { ops: ctx.ops, store, log, signIn: (who) => { jar = jar.filter((c) => !/^sso/.test(c.name)); for (const n of ["sso", "sso-rw"]) jar.push({ domain: ".grok.com", hostOnly: false, path: "/", name: n, value: `${n}-of-${who}`, secure: true, httpOnly: true, sameSite: "lax", expirationDate: Date.now() / 1000 + 86400 }); jar.push({ domain: "grok.com", hostOnly: true, path: "/", name: "i18nextLng", value: "en", secure: false, httpOnly: false, sameSite: "lax", expirationDate: Date.now() / 1000 + 86400 }); },
    signOut: () => { jar = jar.filter((c) => !/^sso/.test(c.name)); }, who: () => (jar.find((c) => c.name === "sso")?.value || "nobody").replace("sso-of-", "") };
}
const slot = (w, name) => w.store.accounts.find((a) => a.name === name);
const pub = (s, name) => s.accounts.find((a) => a.name === name);
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log("ok   ", name); };

// Two saved accounts, A then B; B ends up active.
async function twoAccounts() {
  const w = world();
  w.signIn("A"); await w.ops.saveCurrent({ name: "A" });
  await w.ops.addAnother({}, 1);
  w.signIn("B"); await w.ops.saveCurrent({ name: "B" });
  return w;
}

await t("a normal round trip keeps both logins", async () => {
  const w = await twoAccounts();
  await w.ops.switch({ id: slot(w, "A").id }, 1); assert.equal(w.who(), "A");
  const s = await w.ops.switch({ id: slot(w, "B").id }, 1); assert.equal(w.who(), "B");
  assert.equal(pub(s, "A").signedOut, false); assert.equal(pub(s, "B").signedOut, false);
});

await t("switching away from a signed-out slot keeps its saved login and marks it", async () => {
  const w = await twoAccounts();
  w.signOut();                                            // B's session ended while it was active
  const s = await w.ops.switch({ id: slot(w, "A").id }, 1);
  assert.ok(slot(w, "B").cookies.some((c) => c.value === "sso-of-B"), "B's saved login was overwritten");
  assert.equal(pub(s, "B").signedOut, true);
  assert.equal(pub(s, "A").signedOut, false); assert.equal(w.who(), "A");
});

await t("the mark shows while the signed-out slot is still the active one", async () => {
  const w = await twoAccounts();
  w.signOut();
  assert.equal(pub(await w.ops.state(), "B").signedOut, true);
});

await t("signing in again on the marked slot clears the mark and saves the new login", async () => {
  const w = await twoAccounts();
  w.signOut(); await w.ops.switch({ id: slot(w, "A").id }, 1);
  await w.ops.switch({ id: slot(w, "B").id }, 1);         // old login put back; say xAI no longer honours it
  w.signIn("B2");                                         // a fresh sign-in on that slot
  assert.equal(pub(await w.ops.state(), "B").signedOut, false);
  const s = await w.ops.switch({ id: slot(w, "A").id }, 1);
  assert.ok(slot(w, "B").cookies.some((c) => c.value === "sso-of-B2"));
  assert.equal(pub(s, "B").signedOut, false);
});

await t("adding another account from a signed-out slot does not wipe it either", async () => {
  const w = await twoAccounts();
  w.signOut(); await w.ops.addAnother({}, 1);
  assert.ok(slot(w, "B").cookies.some((c) => c.value === "sso-of-B"));
  assert.equal(slot(w, "B").signedOut, true);
});
await t("no cookie is touched while a Grok page is open: the tab is parked first, then sent back", async () => {
  const w = await twoAccounts();
  w.log.length = 0;
  await w.ops.switch({ id: slot(w, "A").id }, 1);
  assert.equal(w.log[0], "tab:parked");
  assert.ok(w.log.includes("cookie-change"));
  assert.ok(!w.log.includes("cookie-change-with-grok-open"), "cookies changed under a live Grok page");
  assert.equal(w.log.at(-1), "tab:grok");
  w.log.length = 0;
  await w.ops.addAnother({}, 1);
  assert.equal(w.log[0], "tab:parked");
  assert.ok(!w.log.includes("cookie-change-with-grok-open"));
  assert.equal(w.log.at(-1), "tab:grok");
});
console.log(`${n} passed`);
