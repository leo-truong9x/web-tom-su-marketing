import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
const root = path.resolve(import.meta.dirname, "..");
const cfg = await import(pathToFileURL(path.join(root, "functions/api/config.js")));
const o = await import(pathToFileURL(path.join(root, "functions/api/orders.js")));

const mkDb = (rows = []) => {
  const runs = [];
  return { runs, DB: { prepare: sql => ({
    bind: (...a) => ({ run: async () => runs.push([sql, a]) }),
    all: async () => ({ results: rows }) }) } };
};
const req = (body, headers = {}, method = "POST") =>
  new Request("http://x/api/orders", { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) });
async function place(env, body) {
  const calls = [], orig = globalThis.fetch, errs = [], oe = console.error;
  globalThis.fetch = async (url, opt) => {
    calls.push({ url, body: JSON.parse(opt.body), opt });
    if (env.REJECT) throw Object.assign(new Error("t"), { name: "TimeoutError" });
    if (env.REJECT === "") throw "x";
    return new Response("{}", { status: env.FAIL ? 500 : 200 });
  };
  console.error = (...a) => errs.push(a);
  let p;
  try {
    const res = await o.onRequestPost({ request: req(body), env, waitUntil: x => { p = x; } });
    if (p) await p;
    return { res, calls, errs };
  } finally { globalThis.fetch = orig; console.error = oe; }
}
const good = { customer_type: "b2b", name: "Nguyễn Văn Á", phone: "0901 234.567", product: "Tôm", quantity: "10", note: "n" };

test("config returns sanitized whitelist", async () => {
  const r = cfg.onRequestGet({ env: { HOTLINE: " 090-1<b>234567", ZALO_PHONE: "+84901234567890123", X: "s" } });
  assert.deepEqual(await r.json(), { hotline: "0901234567", zalo: "+84901234567890" });
  assert.equal(r.headers.get("Cache-Control"), "public, max-age=300");
  assert.deepEqual(await cfg.onRequestGet({ env: {} }).json(), { hotline: "", zalo: "" });
});

test("POST validation errors and honeypot", async () => {
  const env = mkDb();
  let r = await o.onRequestPost({ request: req("not json"), env, waitUntil() {} });
  assert.equal(r.status, 400);
  r = await o.onRequestPost({ request: req({ website: "x" }), env, waitUntil() {} });
  assert.deepEqual(await r.json(), { ok: true });
  assert.equal(env.runs.length, 0);
  r = await o.onRequestPost({ request: req({ name: "A", phone: "0901234567" }), env, waitUntil() {} });
  assert.equal(r.status, 400);
  r = await o.onRequestPost({ request: req({ name: "An", phone: "123" }), env, waitUntil() {} });
  assert.equal(r.status, 400);
});

test("POST saves order with b2c default and no channels", async () => {
  const env = mkDb();
  const { res, calls } = await place(env, { name: "An", phone: "0901234567" });
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(env.runs[0][1], ["b2c", "An", "0901234567", "", "", ""]);
  assert.equal(calls.length, 0);
});

test("telegram multi chat, default and custom shop name", async () => {
  const env = { ...mkDb(), TELEGRAM_BOT_TOKEN: "tok", TELEGRAM_CHAT_ID: "1, -1002,," };
  let r = await place(env, good);
  assert.equal(r.calls.length, 2);
  assert.deepEqual(r.calls.map(c => c.body.chat_id), ["1", "-1002"]);
  assert.match(r.calls[0].body.text, /Tôm Sú Kim Cương/);
  assert.match(r.calls[0].body.text, /Mua sỉ/);
  r = await place({ ...env, SHOP_NAME: "Shop Z" }, { ...good, customer_type: "b2c" });
  assert.match(r.calls[0].body.text, /Shop Z/);
  assert.match(r.calls[0].body.text, /Mua lẻ/);
});

test("sms ascii <=160, per number, with and without quantity", async () => {
  const env = { ...mkDb(), SMS_API_KEY: "k", SMS_SECRET_KEY: "s", SMS_BRANDNAME: "B", SMS_TO: "0911111111,0922222222" };
  let r = await place(env, { ...good, name: "Đặng Ðức 🦐" });
  assert.equal(r.calls.length, 2);
  const c = r.calls[0].body.Content;
  assert.match(c, /^Don moi \(Mua si\): Dang/);
  assert.match(c, /10kg/);
  assert.ok(/^[\x20-\x7E]+$/.test(c) && c.length <= 160);
  r = await place(env, { ...good, name: "A".repeat(100), product: "P".repeat(100), quantity: "" });
  assert.equal(r.calls[0].body.Content.length, 160);
  r = await place(env, { name: "Vy", phone: "0901234567" });
  assert.match(r.calls[0].body.Content, /Mua le\): Vy 0901234567 - -$/);
  r = await place({ ...env, SMS_BRANDNAME: "" }, good);
  assert.equal(r.calls.length, 0);
});

test("zalo channel", async () => {
  const env = { ...mkDb(), ZALO_OA_TOKEN: "zt", ZALO_USER_ID: "u1" };
  const r = await place(env, good);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].body.recipient.user_id, "u1");
  assert.equal(r.calls[0].opt.headers.access_token, "zt");
});

test("failures are logged without token; order still ok", async () => {
  const base = { ...mkDb(), TELEGRAM_BOT_TOKEN: "SECRETTOK", TELEGRAM_CHAT_ID: "1" };
  let r = await place({ ...base, FAIL: true }, good);
  assert.deepEqual(await r.res.json(), { ok: true });
  assert.deepEqual(r.errs, [["[notify] telegram failed", 500]]);
  r = await place({ ...base, REJECT: true }, good);
  assert.deepEqual(r.errs, [["[notify] telegram failed", "TimeoutError"]]);
  assert.ok(!JSON.stringify(r.errs).includes("SECRETTOK"));
  r = await place({ ...base, REJECT: "" }, good);
  assert.equal(r.errs.length, 1);
});

test("GET admin auth and list", async () => {
  const env = { ...mkDb([{ id: 1 }]), ADMIN_TOKEN: "pw" };
  let r = await o.onRequestGet({ request: new Request("http://x"), env });
  assert.equal(r.status, 401);
  r = await o.onRequestGet({ request: new Request("http://x", { headers: { Authorization: "Bearer pw" } }), env: { ...env, ADMIN_TOKEN: "" } });
  assert.equal(r.status, 401);
  r = await o.onRequestGet({ request: new Request("http://x", { headers: { Authorization: "Bearer pw" } }), env });
  assert.deepEqual(await r.json(), [{ id: 1 }]);
});

test("PATCH admin auth, validation, update", async () => {
  const env = { ...mkDb(), ADMIN_TOKEN: "pw" };
  const H = { Authorization: "Bearer pw" };
  const patch = (b, h = H) => o.onRequestPatch({ request: req(b, h, "PATCH"), env });
  assert.equal((await patch({ id: 1, status: "done" }, {})).status, 401);
  assert.equal((await patch("bad")).status, 400);
  assert.equal((await patch({ id: 1, status: "zzz" })).status, 400);
  assert.equal((await patch({ id: "1", status: "done" })).status, 400);
  assert.deepEqual(await (await patch({ id: 2, status: "done" })).json(), { ok: true });
  assert.deepEqual(env.runs.at(-1)[1], ["done", 2]);
});
