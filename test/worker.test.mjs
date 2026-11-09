// End-to-end tests of the Worker API, with Node's built-in SQLite standing in for D1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";
import * as G from "../engine/scoundrel.js";
import { dailySeed, utcDay } from "../engine/daily.js";
import { sha256, GENESIS } from "../src/ledger.js";

// a tiny D1 lookalike: prepare().bind().first()/all()/run(), and batch() as one transaction
export function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const prep = (sql, args = []) => ({
    sql, args,
    bind: (...a) => prep(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
  });
  const batch = async (stmts) => {
    db.exec("BEGIN");
    try {
      const out = stmts.map((st) => ({ meta: { changes: db.prepare(st.sql).run(...st.args).changes } }));
      db.exec("COMMIT");
      return out;
    } catch (e) { db.exec("ROLLBACK"); throw e; }
  };
  return { prepare: (sql) => prep(sql), batch, raw: db };
}

const SECRET = "test-secret";
// A stand-in for the shared accounts (the Accounts entrypoint of dungeon-items, tested there): same answers, kept in maps.
// Codes are random; a "passkey" is any credential { id, account } that was registered. 10 wrong codes per address, then 429.
export function fakeAccounts() {
  let n = 0; const codes = new Map(), keys = new Map(), links = new Map(), tries = new Map(), imported = [];
  const acct = new Set(), err = (error, status = 400) => ({ error, status });
  const own = (id) => [...codes].filter(([, v]) => v.acct === id);
  return {
    imported, codes, links,
    async createAccount() { acct.add(++n); return { accountId: n }; },
    async addCode(id) {
      if (own(id).length >= 5) return err("You have 5 save codes already. Forget one first.");
      const A31 = "23456789ABCDEFGHJKMNPQRSTUVWXYZ", code = Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => A31[Math.floor(Math.random() * 31)]).join("")).join("-");
      codes.set(code.replace(/-/g, ""), { acct: id, id: codes.size + 1 }); return { code };
    },
    async importCode(id, h) { imported.push([id, h]); return { ok: true }; },
    async removeCode(id, cid) { const e = [...codes].find(([, v]) => v.acct === id && v.id === cid); if (!e) return err("No such save code.", 404); codes.delete(e[0]); return { ok: true }; },
    async loginCode({ code, ip }) {
      const c = (tries.get(ip) || 0) + 1; tries.set(ip, c);
      if (c > 10) return err("Too many tries. Wait 15 minutes and try again.", 429);
      const v = codes.get(String(code).toUpperCase().replace(/[^A-Z0-9]/g, "")); return v ? { accountId: v.acct } : err("That save code didn't work. Check it and try again.", 404);
    },
    async info(id) { return { codes: own(id).map(([, v]) => ({ id: v.id, created_at: 1, last_used_at: null })), passkeys: [...keys].filter(([, v]) => v.acct === id).map(([k, v]) => ({ id: v.id, label: v.label })), games: [] }; },
    async waysIn(id) { return own(id).length + [...keys].filter(([, v]) => v.acct === id).length; },
    async playerFor(id, g) { return { playerId: links.get(id + "|" + g) ?? null }; },
    async link(id, g, p) {
      const taken = [...links].find(([k, v]) => k.endsWith("|" + g) && v === p);
      if (links.has(id + "|" + g)) return { playerId: links.get(id + "|" + g), linked: links.get(id + "|" + g) === p };
      if (taken) return { playerId: null, linked: false, taken: true };
      links.set(id + "|" + g, p); return { playerId: p, linked: true };
    },
    async accountOf(g, p) { const e = [...links].find(([k, v]) => k.endsWith("|" + g) && v === p); return { accountId: e ? Number(e[0].split("|")[0]) : null }; },
    async passkeyRegisterOptions({ accountId, origin }) { return { challenge: "c-" + accountId, origin }; },
    async passkeyRegister({ accountId, credential, label }) { keys.set(credential.id, { acct: accountId, id: keys.size + 1, label }); return { ok: true }; },
    async passkeyLoginOptions({ origin }) { return { challenge: "login", origin }; },
    async passkeyLogin({ credential }) { const k = keys.get(credential?.id); return k ? { accountId: k.acct } : err("That passkey isn't saved here.", 400); },
    async passkeyRemove(id, kid) { const e = [...keys].find(([, v]) => v.acct === id && v.id === kid); if (!e) return err("No such passkey.", 404); keys.delete(e[0]); return { ok: true }; },
  };
}
// A stand-in for the copy registry's checkpoint call (the Registry entrypoint of dungeon-items, tested there).
function fakeRegistry() { const checkpoints = []; return { checkpoints, async checkpoint(a) { checkpoints.push(a); return { ok: true, created: true }; } }; }
function makeEnv() { return { DB: fakeD1(), ACCOUNTS: fakeAccounts(), REGISTRY: fakeRegistry(), DAILY_SECRET: SECRET, LAUNCH_DAY: utcDay() }; }

// a browser: keeps its cookie
function browser(env) {
  let cookie = "";
  return async (path, body) => {
    const req = new Request("https://scoundrel.example" + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const res = await worker.fetch(req, env);
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, data: await res.json(), cookie: set };
  };
}

// play a whole run through the API with a simple bot (weapon when it can, potions, else bare)
async function playThrough(call, run) {
  let r = run;
  while (r.status === "playing") {
    const legal = r.view.legal;
    const pick = legal.find((a) => a.type === "take" && !a.bare && r.view.room[a.card].kind !== "monster")
      || legal.find((a) => a.type === "take" && !a.bare)
      || legal.find((a) => a.type === "take");
    const res = await call("/api/move", { day: r.day, n: r.n, action: pick });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    r = res.data;
  }
  return r;
}

// Names can't be typed (Nov 8, 2026), so a test that needs a known name makes the player with a reroll, then sets the
// name straight in the database. The browser's first call makes its player, so it's the newest row.
async function nameAs(env, call, name) {
  await call("/api/name", {});
  env.DB.raw.prepare("UPDATE players SET name = ?, name_key = ? WHERE id = (SELECT max(id) FROM players)").run(name, name.toLowerCase());
}

test("today without a cookie: day info, no player made", async () => {
  const env = makeEnv();
  const call = browser(env);
  const r = await call("/api/today");
  assert.equal(r.status, 200);
  assert.equal(r.data.day, utcDay());
  assert.equal(r.data.number, 1);
  assert.equal(r.data.run, null);
  assert.equal(r.cookie, null);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM players").get().n, 0);
});

test("start gives a cookie, a room of 4, and never the deck", async () => {
  const env = makeEnv();
  const call = browser(env);
  const r = await call("/api/start", {});
  assert.equal(r.status, 200);
  assert.match(r.cookie, /^sx=.+HttpOnly; Secure; SameSite=Lax/);
  assert.equal(r.data.run.view.room.length, 4);
  assert.equal(r.data.run.view.deckCount, 40);
  assert.ok(!JSON.stringify(r.data).includes('"deck"'));
  assert.ok(!JSON.stringify(r.data).includes("seed"));
  // the stored token is hashed, not the cookie itself
  const token = r.cookie.split(";")[0].slice(3);
  assert.notEqual(env.DB.raw.prepare("SELECT token_hash FROM players").get().token_hash, token);
});

test("everyone gets the same deck today", async () => {
  const env = makeEnv();
  const a = await browser(env)("/api/start", {});
  const b = await browser(env)("/api/start", {});
  assert.deepEqual(a.data.run.view.room, b.data.run.view.room);
  const expected = G.newGame(await dailySeed(SECRET, utcDay())).room;
  assert.deepEqual(a.data.run.view.room, expected);
});

test("one ranked run a day: starting again returns the same run", async () => {
  const env = makeEnv();
  const call = browser(env);
  const first = (await call("/api/start", {})).data.run;
  const m = await call("/api/move", { day: first.day, n: 0, action: first.view.legal.find((a) => a.type === "take") });
  assert.equal(m.status, 200);
  const again = (await call("/api/start", {})).data.run;
  assert.equal(again.n, 1);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM runs").get().n, 1);
});

test("moves are checked: illegal moves, double-sends and other days are refused", async () => {
  const env = makeEnv();
  const call = browser(env);
  const run = (await call("/api/start", {})).data.run;
  let r = await call("/api/move", { day: run.day, n: 0, action: { type: "take", card: 9 } });
  assert.equal(r.status, 422);
  r = await call("/api/move", { day: run.day, n: 5, action: { type: "skip" } });
  assert.equal(r.status, 409);
  r = await call("/api/move", { day: "2020-01-01", n: 0, action: { type: "skip" } });
  assert.equal(r.status, 400);
  r = await call("/api/move", { day: run.day, n: 0, action: { type: "teleport" } });
  assert.equal(r.status, 400);
  // the same move sent twice: only the first counts
  const a = run.view.legal.find((x) => x.type === "take");
  const [one, two] = await Promise.all([
    call("/api/move", { day: run.day, n: 0, action: a }),
    call("/api/move", { day: run.day, n: 0, action: a }),
  ]);
  assert.deepEqual([one.status, two.status].sort(), [200, 409]);
  // no cookie, no moves
  r = await browser(env)("/api/move", { day: run.day, n: 0, action: a });
  assert.equal(r.status, 401);
});

test("a full run: score matches the engine, leaderboard, share card, history", async () => {
  const env = makeEnv();
  const call = browser(env);
  await nameAs(env, call, "KURA");
  const run = (await call("/api/start", {})).data.run;
  const end = await playThrough(call, run);
  assert.ok(end.status === "won" || end.status === "dead");
  assert.ok(end.marks.length > 0);

  // the server's score is what the engine says for those moves
  const row = env.DB.raw.prepare("SELECT * FROM runs").get();
  const check = G.replay(await dailySeed(SECRET, row.day), JSON.parse(row.actions));
  assert.equal(row.score, check.score);
  assert.equal(end.score, check.score);

  // finished runs take no more moves
  const more = await call("/api/move", { day: end.day, n: end.n, action: { type: "skip" } });
  assert.equal(more.status, 409);

  const board = (await call("/api/leaderboard")).data;
  assert.equal(board.top[0].name, "KURA");
  assert.equal(board.top[0].score, end.score);
  assert.equal(board.you.rank, 1);
  assert.equal(board.seed, null);   // today's seed stays secret

  const share = (await call(`/api/share?day=${end.day}`)).data;
  assert.match(share.text, /^scoundrel\.exe #1\n/);
  assert.ok(share.text.includes(String(end.score)));

  const hist = (await call("/api/history")).data;
  assert.equal(hist.runs.length, 1);
  assert.equal(hist.runs[0].number, 1);

  const t = (await call("/api/today")).data;
  assert.equal(t.run.status, end.status);
  assert.equal(t.name, "KURA");
});

test("leaderboard: everyone is listed (a player who never picked a name has a random one); ties go to whoever finished first", async () => {
  const env = makeEnv();
  const named = browser(env);
  await nameAs(env, named, "First");
  await playThrough(named, (await named("/api/start", {})).data.run);
  const anon = browser(env);
  await playThrough(anon, (await anon("/api/start", {})).data.run);
  const second = browser(env);
  await nameAs(env, second, "Second");
  await playThrough(second, (await second("/api/start", {})).data.run);

  const random = env.DB.raw.prepare("SELECT name FROM players WHERE name NOT IN ('First', 'Second')").get().name;
  const b = (await anon("/api/leaderboard")).data;
  assert.equal(b.played, 3);
  assert.deepEqual(b.top.map((r) => r.name), ["First", random, "Second"]);   // same deck + same bot = same score
  assert.equal(b.you.named, true);
});

test("names: a new player gets a random two-word name; a nameless player from before gets one when next seen", async () => {
  const env = makeEnv(); const a = browser(env);
  const name = (await a("/api/start", {})).data.name;
  assert.match(name, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.ok(name.length <= 16);
  assert.equal(env.DB.raw.prepare("SELECT name_key FROM players").get().name_key, name.toLowerCase());
  env.DB.raw.prepare("UPDATE players SET name = NULL, name_key = NULL").run();
  const again = (await a("/api/today")).data.name;
  assert.match(again, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.equal(env.DB.raw.prepare("SELECT name FROM players").get().name, again);
});

test("names: reroll gives a different free two-word name", async () => {
  const env = makeEnv(); const a = browser(env);
  const first = (await a("/api/start", {})).data.name;
  const again = (await a("/api/name", { reroll: true })).data.name;
  assert.match(again, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.notEqual(again, first);
  assert.equal(env.DB.raw.prepare("SELECT name_key FROM players").get().name_key, again.toLowerCase());
});

test("names can't be typed: a name sent to /api/name is ignored and you get a new random one", async () => {
  const env = makeEnv(); const a = browser(env);
  const r = await a("/api/name", { name: "Pixie Dust" });
  assert.equal(r.status, 200);
  assert.notEqual(r.data.name, "Pixie Dust");
  assert.match(r.data.name, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.equal(env.DB.raw.prepare("SELECT count(*) AS n FROM players WHERE name = 'Pixie Dust'").get().n, 0);
});

test("past days reveal their seed; future days are refused", async () => {
  const env = makeEnv();
  const call = browser(env);
  const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const r = (await call(`/api/leaderboard?day=${y}`)).data;
  assert.equal(r.seed, await dailySeed(SECRET, y));
  assert.equal((await call("/api/leaderboard?day=2999-01-01")).status, 400);
  assert.equal((await call("/api/leaderboard?day=bogus")).status, 400);
});

test("a run started yesterday can still be finished today", async () => {
  const env = makeEnv();
  const call = browser(env);
  await call("/api/start", {});
  const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  env.DB.raw.prepare("UPDATE runs SET day = ?").run(y);
  const t = (await call("/api/today")).data;
  assert.equal(t.run, null);
  assert.equal(t.unfinished.day, y);
  const end = await playThrough(call, t.unfinished);
  assert.notEqual(end.status, "playing");
  // and today's run is still there to start
  const fresh = (await call("/api/start", {})).data.run;
  assert.equal(fresh.day, utcDay());
  assert.equal(fresh.n, 0);
});

test("no secret: the API says so instead of dealing a guessable deck", async () => {
  const env = { ...makeEnv(), DAILY_SECRET: "" };
  const r = await browser(env)("/api/today");
  assert.equal(r.status, 500);
  assert.match(r.data.error, /DAILY_SECRET/);
});

// ---------- the ledger ----------

function chainOk(db) {
  const rows = db.prepare("SELECT * FROM ledger ORDER BY id").all();
  return rows;
}
async function verify(rows) {
  let prev = GENESIS;
  for (const r of rows) {
    assert.equal(r.prev_hash, prev, `entry ${r.id} builds on the wrong head`);
    assert.equal(r.hash, await sha256(prev + "|" + r.record), `entry ${r.id} hash`);
    prev = r.hash;
  }
}

test("ledger: deal, every move and the run end are sealed, and the chain checks out", async () => {
  const env = makeEnv();
  const a = browser(env), b = browser(env);
  await nameAs(env, a, "KURA");
  const ra = (await a("/api/start", {})).data.run;
  const rb = (await b("/api/start", {})).data.run;
  // interleave two players' moves
  let x = ra, y = rb;
  for (let i = 0; i < 3; i++) {
    x = (await a("/api/move", { day: x.day, n: x.n, action: x.view.legal.find((q) => q.type === "take") })).data;
    y = (await b("/api/move", { day: y.day, n: y.n, action: y.view.legal[0] })).data;
  }
  const end = await playThrough(a, x);
  const rows = chainOk(env.DB.raw);
  await verify(rows);
  assert.equal(rows.filter((r) => r.kind === "deal").length, 1);
  const deal = JSON.parse(rows[0].record);
  assert.equal(deal.seed_hash, await sha256(await dailySeed(SECRET, utcDay())));
  const mine = rows.filter((r) => r.kind === "move" && r.run_id === 1);
  assert.equal(mine.length, end.n);
  assert.deepEqual(mine.map((r) => r.n), [...Array(end.n)].map((_, i) => i + 1));
  const last = rows.filter((r) => r.kind === "run");
  assert.equal(last.length, 1);
  assert.equal(JSON.parse(last[0].record).score, end.score);

  // the sealed story matches a replay of the moves
  const seed = await dailySeed(SECRET, utcDay());
  let s = G.newGame(seed);
  for (const r of mine) {
    const rec = JSON.parse(r.record);
    const act = rec.action === "skip" ? { type: "skip" } : { type: "take", card: s.room.findIndex((c) => G.cardCode(c) === rec.card), ...(rec.action === "take_bare" ? { bare: true } : {}) };
    assert.equal(rec.hp[0], s.health);
    s = G.apply(s, act).state;
    assert.equal(rec.hp[1], s.health);
  }
  assert.equal(s.score, end.score);
});

test("ledger: double-sent moves are sealed once, the chain never forks", async () => {
  const env = makeEnv();
  const call = browser(env);
  const run = (await call("/api/start", {})).data.run;
  const act = run.view.legal.find((q) => q.type === "take");
  const res = await Promise.all([1, 2, 3].map(() => call("/api/move", { day: run.day, n: 0, action: act })));
  assert.equal(res.filter((r) => r.status === 200).length, 1);
  const rows = chainOk(env.DB.raw);
  assert.equal(rows.filter((r) => r.kind === "move").length, 1);
  await verify(rows);
});

test("ledger: today's moves by others are hidden, yours and run ends are open; past days open up", async () => {
  const env = makeEnv();
  const a = browser(env), b = browser(env);
  await nameAs(env, a, "KURA"); await nameAs(env, b, "PIXIE");
  const ra = (await a("/api/start", {})).data.run;
  await a("/api/move", { day: ra.day, n: 0, action: ra.view.legal.find((q) => q.type === "take") });
  const rb = (await b("/api/start", {})).data.run;
  await playThrough(b, rb);

  const seen = (await a("/api/ledger?limit=100")).data;
  const mine = seen.entries.filter((e) => e.name === "KURA" && e.kind === "move");
  const theirs = seen.entries.filter((e) => e.name === "PIXIE" && e.kind === "move");
  assert.ok(mine.length && mine.every((e) => e.record && !e.hidden));
  assert.ok(theirs.length && theirs.every((e) => e.hidden && !e.record));
  assert.ok(!JSON.stringify(theirs).includes('"card"'));
  assert.ok(seen.entries.find((e) => e.kind === "run" && e.name === "PIXIE").record);
  assert.ok(seen.entries.find((e) => e.kind === "deal").record);
  // someone with no cookie sees everyone's moves hidden
  const anon = (await browser(env)("/api/ledger?limit=100")).data;
  assert.ok(anon.entries.filter((e) => e.kind === "move").every((e) => e.hidden));
  // paging
  const p1 = (await a("/api/ledger?limit=3")).data;
  const p2 = (await a(`/api/ledger?limit=3&before=${p1.entries[2].id}`)).data;
  assert.ok(p2.entries[0].id < p1.entries[2].id);
  // the day ends: everything opens
  env.DB.raw.prepare("UPDATE ledger SET day = '2020-01-01'").run();
  const later = (await browser(env)("/api/ledger?limit=100")).data;
  assert.ok(later.entries.every((e) => e.record));
});

// ---------- save codes and passkeys ----------

test("save codes: load your player on another device; codes are hashed, limited and removable", async () => {
  const env = makeEnv();
  const home = browser(env);
  await nameAs(env, home, "KURA");
  const run = (await home("/api/start", {})).data.run;
  await home("/api/move", { day: run.day, n: 0, action: run.view.legal.find((q) => q.type === "take") });
  const { code } = (await home("/api/codes", { action: "new" })).data;
  assert.match(code, /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){4}$/);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM save_codes WHERE code_hash LIKE ?").get("%" + code + "%").n, 0);

  // a phone: wrong code, then the right one typed sloppily
  const phone = browser(env);
  assert.equal((await phone("/api/load", { code: "AAAA-BBBB-CCCC-DDDD-EEEE" })).status, 404);
  const loaded = await phone("/api/load", { code: code.toLowerCase().replace(/-/g, " ") });
  assert.equal(loaded.status, 200);
  assert.equal(loaded.data.name, "KURA");
  const t = (await phone("/api/today")).data;
  assert.equal(t.name, "KURA");
  assert.equal(t.run.n, 1);                 // the same run, mid-game
  const m = await phone("/api/move", { day: t.run.day, n: 1, action: t.run.view.legal.find((q) => q.type === "take") });
  assert.equal(m.status, 200);
  assert.equal((await home("/api/today")).data.run.n, 2);   // both devices see it

  // the admin flag follows the player
  env.DB.raw.prepare("UPDATE players SET admin = 1").run();
  assert.equal((await phone("/api/today")).data.admin, true);

  const acc = (await phone("/api/account")).data;
  assert.equal(acc.devices, 2);
  assert.equal(acc.codes.length, 1);
  assert.ok(!JSON.stringify(acc).includes(code));
  for (let i = 0; i < 4; i++) assert.equal((await home("/api/codes", { action: "new" })).status, 200);
  assert.equal((await home("/api/codes", { action: "new" })).status, 400);
  assert.equal((await phone("/api/codes", { action: "remove", id: acc.codes[0].id })).status, 200);
  assert.equal((await browser(env)("/api/load", { code })).status, 404);   // forgotten codes stop working
});

test("save codes: guessing is rate limited", async () => {
  const env = makeEnv();
  const guesser = browser(env);
  const res = [];
  for (let i = 0; i < 12; i++) res.push((await guesser("/api/load", { code: "ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZ" + (i % 9 + 1) })).status);
  assert.deepEqual(res.slice(0, 10), Array(10).fill(404));
  assert.equal(res[10], 429);
});

// a software passkey (ES256), standing in for a phone's fingerprint / face / PIN
const b64u = (b) => Buffer.from(b).toString("base64url");
function cborEnc(v) {
  const head = (major, n) => n < 24 ? [major << 5 | n] : n < 256 ? [major << 5 | 24, n] : [major << 5 | 25, n >> 8, n & 255];
  if (typeof v === "number") return Uint8Array.from(v >= 0 ? head(0, v) : head(1, -1 - v));
  if (typeof v === "string") { const b = new TextEncoder().encode(v); return Uint8Array.from([...head(3, b.length), ...b]); }
  if (v instanceof Uint8Array) return Uint8Array.from([...head(2, v.length), ...v]);
  if (v instanceof Map) { const parts = [...v].flatMap(([k, x]) => [...cborEnc(k), ...cborEnc(x)]); return Uint8Array.from([...head(5, v.size), ...parts]); }
  throw new Error("cbor?");
}
async function softPasskey() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  const credId = crypto.getRandomValues(new Uint8Array(16));
  const rpHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("scoundrel.example")));
  let count = 0;
  const authData = (attested) => {
    const flags = 1 | 4 | (attested ? 64 : 0);
    const cnt = [0, 0, 0, count];
    if (!attested) return Uint8Array.from([...rpHash, flags, ...cnt]);
    const cose = cborEnc(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]));
    return Uint8Array.from([...rpHash, flags, ...cnt, ...new Uint8Array(16), 0, credId.length, ...credId, ...cose]);
  };
  const client = (type, challenge) => new TextEncoder().encode(JSON.stringify({ type, challenge, origin: "https://scoundrel.example" }));
  return {
    create(opts) {
      count++;
      const att = cborEnc(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", authData(true)]]));
      return { id: b64u(credId), response: { clientDataJSON: b64u(client("webauthn.create", opts.challenge)), attestationObject: b64u(att) } };
    },
    async get(opts) {
      count++;
      const ad = authData(false);
      const cd = client("webauthn.get", opts.challenge);
      const h = new Uint8Array(await crypto.subtle.digest("SHA-256", cd));
      const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, Uint8Array.from([...ad, ...h])));
      // WebAuthn sends ECDSA signatures DER-encoded
      const int = (x) => { let i = 0; while (i < 31 && x[i] === 0) i++; x = x.slice(i); return x[0] & 0x80 ? [0, ...x] : [...x]; };
      const r = int(raw.slice(0, 32)), s = int(raw.slice(32));
      const der = Uint8Array.from([0x30, r.length + s.length + 4, 2, r.length, ...r, 2, s.length, ...s]);
      return { id: b64u(credId), response: { clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(der) } };
    },
  };
}

test("passkeys: added on this device, load the player on another; the crypto is the Accounts service's job", async () => {
  const env = makeEnv(), home = browser(env);
  const ro = (await home("/api/passkey", { action: "register_options" })).data;
  assert.ok(ro.challenge && ro.origin.startsWith("https://"));          // the site rules (RP ID 88x31.app) belong to the service
  assert.equal((await home("/api/passkey", { action: "register", label: "test phone", credential: { id: "key1" } })).status, 200);
  assert.equal((await home("/api/account")).data.passkeys.length, 1);
  const laptop = browser(env);
  assert.equal((await laptop("/api/passkey", { action: "login", credential: { id: "nope" } })).status, 400);
  assert.equal((await laptop("/api/passkey", { action: "login", credential: { id: "key1" } })).status, 200);
  assert.equal((await laptop("/api/account")).data.passkeys.length, 1);
  assert.equal((await browser({ ...env, ACCOUNTS: undefined })("/api/codes", { action: "new" })).status, 503);
});

test("a save code from before accounts still works once, moves to the account, and the old rows go", async () => {
  const env = makeEnv(), home = browser(env);
  await home("/api/codes", { action: "new" });                           // makes player 1 and its account
  const hash = "ab".repeat(32);
  env.DB.raw.prepare("INSERT INTO save_codes (player_id, code_hash, created_at) VALUES (1, ?, 1)").run(hash);
  await home("/api/account");                                            // seeing the player moves the old code over
  assert.deepEqual(env.ACCOUNTS.imported, [[1, hash]]);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM save_codes").get().n, 0);
});

test("logging in reuses the account's player here, or links this browser's own", async () => {
  const env = makeEnv(), a = browser(env);
  const { code } = (await a("/api/codes", { action: "new" })).data;       // player 1, account 1
  const other = browser(env);
  await other("/api/passkey", { action: "register_options" });           // player 2, account 2
  assert.equal((await other("/api/load", { code })).status, 200);        // account 1 already has player 1 here
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM players").get().n, 2);
  assert.equal(env.ACCOUNTS.links.get("1|scoundrel"), 1);
});

test("admins can switch admin mode off (admin runs are thrown away) and back on before they play", async () => {
  const env = makeEnv(); const call = browser(env), other = browser(env);
  await nameAs(env, call, "KURA");
  assert.equal((await other("/api/admin", { on: false })).status, 403);
  env.DB.raw.prepare("UPDATE players SET admin = 1 WHERE name_key = 'kura'").run();
  await playThrough(call, (await call("/api/start", {})).data.run);          // an admin run
  assert.equal((await call("/api/admin", { on: false })).status, 200);
  assert.equal(env.DB.raw.prepare("SELECT admin FROM players WHERE name_key = 'kura'").get().admin, 2);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM runs").get().n, 0);
  assert.equal((await call("/api/today")).data.admin, false);
  assert.equal((await call("/api/account")).data.canAdmin, true);
  assert.equal((await call("/api/restart", {})).status, 403);
  await playThrough(call, (await call("/api/start", {})).data.run);          // counts now
  assert.deepEqual((await other("/api/leaderboard")).data.top.map((r) => r.name), ["KURA"]);
  assert.equal((await call("/api/admin", { on: true })).status, 400);       // played today
  env.DB.raw.prepare("DELETE FROM runs").run();
  assert.equal((await call("/api/admin", { on: true })).status, 200);
  assert.equal((await call("/api/today")).data.admin, true);
});

test("admins: unlimited fresh deals of today's deck; admin runs are never sealed and never ranked", async () => {
  const env = makeEnv();
  const call = browser(env), other = browser(env);
  await nameAs(env, call, "KURA"); await nameAs(env, other, "PIXIE");
  assert.equal((await call("/api/restart", {})).status, 403);   // not an admin yet
  env.DB.raw.prepare("UPDATE players SET admin = 1 WHERE name_key = 'kura'").run();
  assert.equal((await call("/api/today")).data.admin, true);
  const first = (await call("/api/start", {})).data.run;
  await playThrough(call, first);
  for (let i = 0; i < 3; i++) {
    const again = (await call("/api/restart", {})).data.run;
    assert.equal(again.n, 0);
    assert.deepEqual(again.view.room, first.view.room);   // same deck
    await call("/api/move", { day: again.day, n: 0, action: again.view.legal.find((q) => q.type === "take") });
  }
  assert.equal((await other("/api/restart", {})).status, 403);
  await playThrough(other, (await other("/api/start", {})).data.run);

  const rows = env.DB.raw.prepare("SELECT * FROM ledger ORDER BY id").all();
  await verify(rows);
  assert.equal(rows.filter((r) => r.player_id === 1).length, 0);   // nothing from the admin
  assert.ok(rows.filter((r) => r.player_id === 2).length > 0);
  const b = (await call("/api/leaderboard")).data;
  assert.deepEqual(b.top.map((r) => r.name), ["PIXIE"]);
  assert.equal(b.played, 1);
});

test("log out: needs a way back in first; then this browser is a guest and can log back in", async () => {
  const env = makeEnv();
  const home = browser(env);
  await nameAs(env, home, "KURA");
  assert.equal((await home("/api/logout", {})).status, 400);         // no save code or passkey yet
  assert.equal((await home("/api/today")).data.name, "KURA");
  const { code } = (await home("/api/codes", { action: "new" })).data;
  // a second device, then log out of the first (original) one
  const phone = browser(env);
  await phone("/api/load", { code });
  const out = await home("/api/logout", {});
  assert.equal(out.status, 200);
  assert.match(out.cookie, /Max-Age=0/);
  assert.equal((await home("/api/today")).data.name, null);         // guest now
  assert.equal((await phone("/api/today")).data.name, "KURA");      // the other device is still in
  // log out of the phone too, then back in on the first browser
  assert.equal((await phone("/api/logout", {})).status, 200);
  assert.equal((await phone("/api/today")).data.name, null);
  await home("/api/load", { code });
  assert.equal((await home("/api/today")).data.name, "KURA");
});

test("the old workers.dev address redirects to the real domain", async () => {
  const env = { ...makeEnv(), CANONICAL_HOST: "scoundrel.88x31.app" };
  const r = await worker.fetch(new Request("https://scoundrel-exe.someone.workers.dev/api/today?x=1"), env);
  assert.equal(r.status, 301);
  assert.equal(r.headers.get("location"), "https://scoundrel.88x31.app/api/today?x=1");
  const ok = await worker.fetch(new Request("https://scoundrel.88x31.app/api/today"), env);
  assert.equal(ok.status, 200);
});

test("every finished run checkpoints the ledger up to its end in the shared registry; moves before that don't", async () => {
  const env = makeEnv(); const a = browser(env);
  let r = (await a("/api/start", {})).data.run;
  r = (await a("/api/move", { day: r.day, n: r.n, action: r.view.legal[0] })).data;
  assert.equal(env.REGISTRY.checkpoints.length, 0);
  await playThrough(a, r);
  const rows = env.DB.raw.prepare("SELECT id, kind, hash FROM ledger ORDER BY id").all();
  const end = rows.findIndex((x) => x.kind === "run");
  const rec = JSON.parse(env.DB.raw.prepare("SELECT record FROM ledger WHERE kind = 'run'").get().record);
  assert.deepEqual(env.REGISTRY.checkpoints, [{ game: "scoundrel", entries: end + 1, head: rows[end].hash,
    detail: { day: 1, status: rec.status, score: rec.score, hp: rec.hp, room: rec.room, moves: rec.moves, demons_left: rec.demons_left }, name: env.DB.raw.prepare("SELECT name FROM players").get().name }]);
  assert.ok(!JSON.stringify(env.REGISTRY.checkpoints).includes('"player"'));
});

test("a named player's run checkpoint carries their leaderboard name beside the record", async () => {
  const env = makeEnv(); const a = browser(env);
  await nameAs(env, a, "KURA");
  const r = (await a("/api/start", {})).data.run;
  await playThrough(a, r);
  assert.equal(env.REGISTRY.checkpoints[0].name, "KURA");
  assert.ok(!JSON.stringify(env.REGISTRY.checkpoints[0].detail).includes("KURA"));
});

test("a finished run has a page by its ledger fingerprint: not until its day is over, then everything about it and nothing about the player", async () => {
  const env = makeEnv(); const a = browser(env), raw = env.DB.raw;
  await nameAs(env, a, "KURA");
  const r0 = (await a("/api/start", {})).data.run;
  await playThrough(a, r0);
  const end = raw.prepare("SELECT id, record, prev_hash, hash FROM ledger WHERE kind = 'run'").get();
  const page = (h) => a("/api/run?hash=" + h);
  assert.equal((await page("nothex")).status, 404, "not a fingerprint");
  assert.equal((await page("0".repeat(64))).status, 404, "no such run");
  const mv = raw.prepare("SELECT hash FROM ledger WHERE kind = 'move' LIMIT 1").get().hash;
  assert.equal((await page(mv)).status, 404, "a move's fingerprint isn't a run's page");
  const early = await page(end.hash);
  assert.equal(early.status, 404, "the run's day isn't over");
  assert.match(early.data.error, /when its day ends/);
  assert.equal(JSON.stringify(early.data).includes("seed"), false);

  const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  raw.prepare("UPDATE runs SET day = ?").run(y); raw.prepare("UPDATE ledger SET day = ?").run(y);
  const res = await page(end.hash.toUpperCase());
  assert.equal(res.status, 200);
  const p = res.data, run = raw.prepare("SELECT * FROM runs").get(), rec = JSON.parse(end.record), deal = raw.prepare("SELECT id, record FROM ledger WHERE kind = 'deal'").get();
  assert.deepEqual([p.day, p.number, p.name, p.status, p.score, p.hp, p.room, p.moves, p.demons_left], [y, 0, "KURA", run.status, run.score, run.health, rec.room, rec.moves, rec.demons_left]);
  assert.deepEqual([p.rank, p.of, p.startedAt, p.finishedAt, p.marks], [1, 1, run.started_at, run.finished_at, run.marks]);
  assert.equal(p.seed, await dailySeed(SECRET, y), "a day that is over shows its seed");
  assert.deepEqual(p.deal, { entry: deal.id, seed_hash: JSON.parse(deal.record).seed_hash });
  assert.deepEqual(p.ledger, { entry: end.id, record: end.record, prev: end.prev_hash, hash: end.hash });
  assert.equal("player" in p, false, "no player field beside the sealed record");
});

test("the carried copy: today shows your pinned copy until the run is over; a cleared deck marks it", async () => {
  const env = makeEnv(); const a = browser(env), marked = [];
  Object.assign(env.REGISTRY, {
    async pinned() { return { itemId: 4, copy: 2, item: { name: "a lamp" }, marks: [{ kind: "moon", value: "blessed" }] }; },
    async markCarried(m) { marked.push(m); return { ok: true, n: 2, created: true }; },
  });
  const r = (await a("/api/start", {})).data.run;
  assert.deepEqual((await a("/api/today")).data.carry, { name: "a lamp", copy: 2, blessed: 1 });
  const end = await playThrough(a, r);
  const id = env.DB.raw.prepare("SELECT id FROM runs").get().id, pid = env.DB.raw.prepare("SELECT id FROM players").get().id;
  assert.deepEqual(marked, end.status === "won" ? [{ itemId: 4, copy: 2, by: { game: "scoundrel", playerId: pid }, kind: "deed", value: "cleared_deck", key: "run:" + id }] : []);
  assert.equal((await a("/api/today")).data.carry, null);
});

test("the CARRY window: the registry's page for this player, and pinning one", async () => {
  const env = makeEnv(); const a = browser(env), pins = [], asked = [];
  Object.assign(env.REGISTRY, {
    async carryWindow(x) { asked.push(x); return "<!doctype html><p>window</p>"; },
    async pin(p) { pins.push(p); return { ok: true }; },
  });
  const start = await a("/api/start", {});
  const pid = env.DB.raw.prepare("SELECT id FROM players").get().id;
  const res = await worker.fetch(new Request("https://scoundrel.example/api/carry", { headers: { cookie: start.cookie.split(";")[0] } }), env);
  assert.equal(res.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(await res.text(), "<!doctype html><p>window</p>");
  assert.deepEqual([asked[0].game, asked[0].playerId, asked[0].pinUrl], ["scoundrel", pid, "/api/pin"]);
  assert.equal((await a("/api/pin", { itemId: 4, copy: 2 })).status, 200);
  assert.deepEqual(pins, [{ game: "scoundrel", playerId: pid, itemId: 4, copy: 2 }]);
});

test("the BBS signs a user in with the accounts key: same player as the account's, 404 without the key", async () => {
  const env = { ...makeEnv(), ACCOUNTS_KEY: "k".repeat(24) };
  const bbs = (key, body) => worker.fetch(new Request("https://scoundrel.example/api/bbs-enter", {
    method: "POST", headers: { "content-type": "application/json", ...(key ? { "x-accounts-key": key } : {}) }, body: JSON.stringify(body) }), env);
  const { accountId } = await env.ACCOUNTS.createAccount();
  assert.equal((await bbs(null, { accountId })).status, 404);
  assert.equal((await bbs("wrong".repeat(5), { accountId })).status, 404);
  const a = await (await bbs("k".repeat(24), { accountId })).json();
  assert.match(a.token, /^[A-Za-z0-9_-]{20,}$/);
  assert.ok(a.name);
  const b = await (await bbs("k".repeat(24), { accountId })).json();
  assert.equal(b.name, a.name);   // the same account gets the same player again
  const today = await worker.fetch(new Request("https://scoundrel.example/api/today", { headers: { cookie: "sx=" + a.token } }), env);
  assert.equal((await today.json()).name, a.name);
});

test("the BBS can sign a user in as a guest: no account, a new guest player each time it asks", async () => {
  const env = { ...makeEnv(), ACCOUNTS_KEY: "k".repeat(24) };
  const bbs = (key, body) => worker.fetch(new Request("https://scoundrel.example/api/bbs-enter", {
    method: "POST", headers: { "content-type": "application/json", ...(key ? { "x-accounts-key": key } : {}) }, body: JSON.stringify(body) }), env);
  assert.equal((await bbs(null, {})).status, 404);
  const a = await (await bbs("k".repeat(24), {})).json(), b = await (await bbs("k".repeat(24), {})).json();
  assert.match(a.token, /^[A-Za-z0-9_-]{20,}$/);
  assert.notEqual(a.token, b.token);
  const today = await worker.fetch(new Request("https://scoundrel.example/api/today", { headers: { cookie: "sx=" + a.token } }), env);
  assert.equal((await today.json()).name, a.name);
});
