// Runs background.js against a fake chrome API: no browser, no network, no real logins.
//   node test/guard.test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");

function world() {
  let jar = [];
  let gate = null;
  const wipes = [];
  const store = {};
  const key = (c) => `${c.domain}|${c.path}|${c.name}`;
  const chrome = {
    storage: { local: {
      get: async (d) => (d && typeof d === "object" ? Object.fromEntries(Object.keys(d).map((k) => [k, k in store ? structuredClone(store[k]) : d[k]])) : structuredClone(store)),
      set: async (p) => { Object.assign(store, structuredClone(p)); },
    } },
    cookies: {
      getAll: async ({ domain }) => { if (gate) { const g = gate; gate = null; await g; } return jar.filter((c) => c.domain.replace(/^\./, "").endsWith(domain)).map((c) => ({ ...c })); },
      remove: async ({ url, name }) => { const h = new URL(url).hostname; jar = jar.filter((c) => !(c.name === name && c.domain.replace(/^\./, "") === h)); },
      set: async (d) => { const c = { domain: d.domain || new URL(d.url).hostname, hostOnly: !d.domain, path: d.path, name: d.name, value: d.value, secure: d.secure, httpOnly: d.httpOnly, sameSite: d.sameSite, expirationDate: d.expirationDate, session: !d.expirationDate }; jar = jar.filter((x) => key(x) !== key(c)); jar.push(c); },
    },
    browsingData: { remove: async (o, what) => { wipes.push([[...o.origins], { ...what }]); } },
    tabs: { update: async () => {} },
    runtime: { onMessage: { addListener: () => {} } },
  };
  const ctx = vm.createContext({ chrome, console: { warn() {}, log() {} }, crypto, setTimeout: (f, ms) => setTimeout(f, ms).unref(), fetch: async () => { throw new Error("no network"); }, URL });
  vm.runInContext(src + "\n;globalThis.ops = ops;", ctx);
  return { ops: ctx.ops, store, wipes, hold: () => { let open; gate = new Promise((r) => (open = r)); return open; }, signIn: (who) => { jar = jar.filter((c) => !/^sso/.test(c.name)); for (const n of ["sso", "sso-rw"]) jar.push({ domain: ".grok.com", hostOnly: false, path: "/", name: n, value: `${n}-of-${who}`, secure: true, httpOnly: true, sameSite: "lax", expirationDate: Date.now() / 1000 + 86400 }); jar.push({ domain: "grok.com", hostOnly: true, path: "/", name: "i18nextLng", value: "en", secure: false, httpOnly: false, sameSite: "lax", expirationDate: Date.now() / 1000 + 86400 }); },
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
await t("a slow status check cannot overwrite the login a switch just saved", async () => {
  const w = await twoAccounts();
  w.signOut(); await w.ops.state();                       // B is marked signed out
  w.signIn("B2");                                         // fresh sign-in on B
  const open = w.hold();                                  // the page asks for status; its cookie read is slow
  const p1 = w.ops.state();
  const p2 = w.ops.switch({ id: slot(w, "A").id }, 1);    // and the user switches meanwhile
  await new Promise((r) => setTimeout(r, 30));
  open(); await p1; await p2;
  assert.ok(slot(w, "B").cookies.some((c) => c.value === "sso-of-B2"), "B's fresh login was overwritten by a stale save");
  assert.equal(w.who(), "A");
});
await t("a switch that kept the assets never wipes grok.com's cache or service worker", async () => {
  const w = await twoAccounts(); w.wipes.length = 0;
  await w.ops.switch({ id: slot(w, "A").id, keptAssets: true }, 1);
  const grok = w.wipes.filter(([o]) => o.includes("https://grok.com"));
  assert.ok(grok.length && grok.every(([, k]) => k.localStorage && k.indexedDB && !k.cacheStorage && !k.serviceWorkers));
  assert.equal(w.who(), "A");
});

await t("without that promise from the page, everything is wiped as before", async () => {
  const w = await twoAccounts(); w.wipes.length = 0;
  await w.ops.switch({ id: slot(w, "A").id }, 1);
  assert.ok(w.wipes.some(([o, k]) => o.includes("https://grok.com") && k.cacheStorage && k.serviceWorkers && k.localStorage && k.indexedDB));
});
console.log(`${n} passed`);
