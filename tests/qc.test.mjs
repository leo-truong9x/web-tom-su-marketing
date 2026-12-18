import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const { onRequestGet: cfg } = await import(pathToFileURL(path.join(root, "functions/api/config.js")));
const orders = await import(pathToFileURL(path.join(root, "functions/api/orders.js")));
const admin = fs.readFileSync(path.join(root, "public/admin.html"), "utf8");
const adminjs = fs.readFileSync(path.join(root, "public/admin.js"), "utf8");
const css = fs.readFileSync(path.join(root, "public/style.css"), "utf8");
const appjs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");

test("AC-3 config whitelist", async () => {
  const r = cfg({ env: { HOTLINE: "0901234567", ZALO_PHONE: "0901234567", TELEGRAM_BOT_TOKEN: "x", ADMIN_TOKEN: "y" } });
  assert.deepEqual(await r.json(), { hotline: "0901234567", zalo: "0901234567" });
});
test("AC-5 config empty", async () => {
  assert.deepEqual(await cfg({ env: {} }).json(), { hotline: "", zalo: "" });
});
test("config sanitizes", async () => {
  assert.equal((await cfg({ env: { HOTLINE: " 0901 <b>234567" } }).json()).hotline, "0901234567");
});

function mkEnv(extra) {
  const runs = [];
  return { runs, DB: { prepare: sql => ({ bind: (...a) => ({ run: async () => runs.push([sql, a]) }) }) }, ...extra };
}
async function place(env, body, calls) {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opt) => { calls.push({ url, body: JSON.parse(opt.body), opt }); return calls.fail ? new Response("x", { status: 500 }) : new Response("{}", { status: 200 }); };
  let p; const waitUntil = x => { p = x; };
  try {
    const res = await orders.onRequestPost({ request: new Request("http://x/api/orders", { method: "POST", body: JSON.stringify(body) }), env, waitUntil });
    if (p) await p;
    return res;
  } finally { globalThis.fetch = orig; }
}
const good = { customer_type: "b2b", name: "Nguyễn Văn Á", phone: "0901234567", product: "Tôm sú sống", quantity: "10" };

test("AC-6 telegram multiple chats", async () => {
  const calls = [];
  const res = await place(mkEnv({ TELEGRAM_BOT_TOKEN: "TOK", TELEGRAM_CHAT_ID: "111, -100222," }), good, calls);
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(calls.map(c => c.body.chat_id), ["111", "-100222"]);
  assert.ok(calls.every(c => c.url.includes("botTOK")));
});
test("AC-7 SMS ascii <=160, multiple numbers", async () => {
  const calls = [];
  await place(mkEnv({ SMS_API_KEY: "a", SMS_SECRET_KEY: "s", SMS_BRANDNAME: "B", SMS_TO: "0911111111,0922222222" }), { ...good, name: "Nguyễn Đức 🦐 " + "x".repeat(300) }, calls);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(c => c.body.Phone), ["0911111111", "0922222222"]);
  const c = calls[0].body.Content;
  assert.ok(c.length <= 160 && /^[\x20-\x7E]+$/.test(c));
  assert.match(c, /^Don moi \(Mua si\): Nguyen Duc/);
  const short = []; await place(mkEnv({ SMS_API_KEY: "a", SMS_SECRET_KEY: "s", SMS_BRANDNAME: "B", SMS_TO: "09" }), good, short);
  assert.equal(short[0].body.Content, "Don moi (Mua si): Nguyen Van A 0901234567 - Tom su song 10kg");
});
test("AC-8 missing vars skip channels", async () => {
  for (const env of [{}, { TELEGRAM_BOT_TOKEN: "t" }, { SMS_API_KEY: "a", SMS_TO: "09" }, { ZALO_OA_TOKEN: "z" }]) {
    const calls = [];
    const res = await place(mkEnv(env), good, calls);
    assert.equal(calls.length, 0); assert.deepEqual(await res.json(), { ok: true });
  }
});
test("AC-8 failures logged without token, order still ok", async () => {
  const calls = []; calls.fail = true;
  const errs = []; const orig = console.error; console.error = (...a) => errs.push(a.join(" "));
  const env = mkEnv({ TELEGRAM_BOT_TOKEN: "SECRETTOK", TELEGRAM_CHAT_ID: "1", SMS_API_KEY: "KEY", SMS_SECRET_KEY: "SEC", SMS_BRANDNAME: "B", SMS_TO: "09" });
  let res; try { res = await place(env, good, calls); } finally { console.error = orig; }
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(env.runs.length, 1);
  assert.ok(errs.some(e => e.includes("telegram") && e.includes("500")));
  assert.ok(errs.some(e => e.includes("sms") && e.includes("500")));
  assert.ok(!errs.join().match(/SECRETTOK|KEY|SEC\b/));
});
test("AC-8 fetch reject (timeout) logged", async () => {
  const errs = []; const orig = console.error, of = globalThis.fetch; console.error = (...a) => errs.push(a.join(" "));
  globalThis.fetch = async () => { throw new DOMException("t", "TimeoutError"); };
  let p; const env = mkEnv({ TELEGRAM_BOT_TOKEN: "T", TELEGRAM_CHAT_ID: "1" });
  try { await orders.onRequestPost({ request: new Request("http://x", { method: "POST", body: JSON.stringify(good) }), env, waitUntil: x => { p = x; } }); await p; }
  finally { console.error = orig; globalThis.fetch = of; }
  assert.ok(errs.some(e => e.includes("telegram")));
});
test("validation still works", async () => {
  const r = await place(mkEnv({}), { ...good, phone: "123" }, []);
  assert.equal(r.status, 400);
});

// Load admin inline functions
const m = adminjs.match(/const utc=[\s\S]*?\n(?=const ST)/)[0];
const { vnDay, vnTime } = new Function(m + "; return {utc,vnDay,vnTime}")();
test("AC-10 VN time", () => {
  assert.equal(vnTime("2024-12-01 18:30:00"), "02/12/2024 01:30");
  assert.equal(vnDay(new Date("2024-12-01T18:30:00Z")), "2024-12-02");
  assert.equal(vnTime(null), ""); assert.equal(vnTime("garbage"), "garbage");
});
test("AC-9 CSV safe", () => {
  const src = adminjs.match(/const safe=[^\n]*?\};?(?=\n)/)[0];
  const safe = new Function(src + "; return safe")();
  for (const v of ['=HYPERLINK("x")', "+1", "-1", "@a", "\tx", "\rx"]) assert.equal(safe(v), "'" + v);
  assert.equal(safe("abc"), "abc"); assert.equal(safe(null), "");
  assert.match(adminjs, /o\.phone,\.\.\./); // phone not passed through safe
});
test("AC-11 lmsg red", () => { assert.match(css, /#lmsg\.err[^}]*#C0301A|#lmsg\.err\{color:#C0301A\}/); assert.match(admin, /id="lmsg" class="err"/); });
test("AC-12 app.js escapes", () => {
  const esc = new Function(appjs.match(/const esc = [^\n]*/)[0] + ";return esc")();
  assert.equal(esc("<img src=x onerror=alert(1)>"), "&lt;img src=x onerror=alert(1)&gt;");
  for (const f of ["name", "short", "detail", "audience"]) assert.match(appjs, new RegExp(`esc\\(p\\.${f}\\)`));
  assert.match(appjs, /<option>\$\{esc\(p\.name\)\}/); assert.match(appjs, /<th>\$\{esc\(s\)\}/);
});
test("AC-4/5 FE hotline wiring", () => {
  const idx = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
  for (const id of ["hotline-top", "hotline-foot", "call-fab", "zalo-fab"]) assert.match(idx, new RegExp(`id="${id}" class="[^"]*hidden|class="[^"]*hidden[^"]*" id="${id}"`));
  assert.doesNotMatch(idx, /\b0\d{9}\b/);
  assert.match(appjs, /tel:/); assert.match(appjs, /https:\/\/zalo\.me\//);
});
test("AC-1/2 SQL static", () => {
  const s = fs.readFileSync(path.join(root, "schema.sql"), "utf8"), d = fs.readFileSync(path.join(root, "seed.sql"), "utf8");
  assert.doesNotMatch(s, /DROP|INSERT|DELETE/i);
  assert.equal((s.match(/CREATE TABLE IF NOT EXISTS/g) || []).length, 3);
  assert.doesNotMatch(d.replace(/--.*$/gm, ""), /orders/);
  assert.equal((d.match(/^\(\d+,'tom/gm) || []).length, 4);
  assert.equal((d.match(/\(\d+,\d+,.\d+ con\/kg/g) || []).length, 12);
});
test("AC-13 files", () => {
  const v = fs.readFileSync(path.join(root, ".dev.vars.example"), "utf8");
  for (const k of "ADMIN_TOKEN HOTLINE ZALO_PHONE SHOP_NAME TELEGRAM_BOT_TOKEN TELEGRAM_CHAT_ID SMS_API_KEY SMS_SECRET_KEY SMS_BRANDNAME SMS_TO ZALO_OA_TOKEN ZALO_USER_ID".split(" ")) assert.match(v, new RegExp("^" + k + "=", "m"));
  assert.doesNotMatch(fs.readFileSync(path.join(root, "wrangler.toml"), "utf8"), /^\[vars\]/m);
  assert.match(fs.readFileSync(path.join(root, ".gitignore"), "utf8"), /\.dev\.vars/);
});
