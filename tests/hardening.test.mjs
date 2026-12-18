import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const root = path.resolve(import.meta.dirname, "..");
const o = await import(pathToFileURL(path.join(root, "functions/api/orders.js")));
const mkDb = (rows = []) => { const runs = [];
  return { runs, DB: { prepare: sql => ({ bind: (...a) => ({ run: async () => runs.push([sql, a]) }), all: async () => ({ results: rows }) }) } }; };
const post = (body, headers = {}) => o.onRequestPost({ request: new Request("http://x/api/orders", { method: "POST", headers, body }), env: mkDb(), waitUntil() {} });
const good = { name: "Nguyễn Văn Á", phone: "0901234567" };

test("non-object JSON bodies return 400", async () => {
  for (const b of ["null", "[]", "5", '"s"', "{bad", ""]) {
    const r = await post(b); assert.equal(r.status, 400, b);
  }
});
test("oversized body returns 413 by Content-Length and by text length", async () => {
  assert.equal((await post("{}", { "Content-Length": "10241" })).status, 413);
  assert.equal((await post(JSON.stringify({ ...good, note: "x".repeat(10300) }))).status, 413);
  assert.equal((await post(JSON.stringify(good))).status, 200);
});
test("unreadable body falls back to 400", async () => {
  const request = { headers: new Headers(), text: async () => { throw new Error("x"); } };
  assert.equal((await o.onRequestPost({ request, env: mkDb(), waitUntil() {} })).status, 400);
});
test("admin token check", async () => {
  const get = (auth, env = { ...mkDb(), ADMIN_TOKEN: "s3cret" }) => o.onRequestGet({
    request: new Request("http://x", { headers: auth === undefined ? {} : { Authorization: auth } }), env });
  assert.equal((await get("Bearer s3cret")).status, 200);
  assert.equal((await get("Bearer s3creT")).status, 401);
  assert.equal((await get("Bearer s3cret2")).status, 401);
  assert.equal((await get(undefined)).status, 401);
  assert.equal((await get("Bearer ", { ...mkDb() })).status, 401);
  const r = await o.onRequestPatch({ request: new Request("http://x", { method: "PATCH", body: "{}" }), env: { ...mkDb(), ADMIN_TOKEN: "t" } });
  assert.equal(r.status, 401);
});
const fn = (file, re) => new Function("return " + fs.readFileSync(path.join(root, file), "utf8").match(re)[0].replace(/^const zaloNum\s*=\s*/, "").replace(/;$/, ""))();
for (const [file, re] of [["public/app.js", /const zaloNum = .*$/m], ["public/admin.js", /const zaloNum=.*$/m]]) {
  test(`zaloNum normalizes in ${file}`, () => {
    const z = fn(file, re);
    assert.equal(z("+84901234567"), "0901234567");
    assert.equal(z("0901 234.567"), "0901234567");
    assert.equal(z(null), "");
  });
}
test("_headers has required security headers", () => {
  const h = fs.readFileSync(path.join(root, "public/_headers"), "utf8");
  for (const k of ["nosniff", "X-Frame-Options: DENY", "frame-ancestors 'none'", "fonts.googleapis.com", "fonts.gstatic.com", "Referrer-Policy"]) assert.ok(h.includes(k), k);
});

test("admin page has no inline script and CSP drops unsafe-inline for scripts", () => {
  const html = fs.readFileSync(path.join(root, "public/admin.html"), "utf8");
  assert.ok(html.includes('<script src="/admin.js"></script>'));
  assert.ok(!/<script(?![^>]*\bsrc=)/i.test(html));
  assert.ok(!/\son[a-z]+\s*=/i.test(html));
  const h = fs.readFileSync(path.join(root, "public/_headers"), "utf8");
  assert.match(h, /script-src 'self';/);
});
const streamReq = (method, chunks, headers = {}) => {
  const it = chunks[Symbol.iterator]();
  const body = new ReadableStream({ pull(c) { const n = it.next(); n.done ? c.close() : c.enqueue(n.value); } });
  return new Request("http://x", { method, body, headers, duplex: "half" });
};
test("streamed body without Content-Length is cut off at limit (POST and PATCH)", async () => {
  const enc = new TextEncoder(), big = [enc.encode('{"a":"'), enc.encode("x".repeat(6000)), enc.encode("x".repeat(6000))];
  assert.equal((await o.onRequestPost({ request: streamReq("POST", big), env: mkDb(), waitUntil() {} })).status, 413);
  const env = { ...mkDb(), ADMIN_TOKEN: "t" }, H = { Authorization: "Bearer t" };
  assert.equal((await o.onRequestPatch({ request: streamReq("PATCH", big, H), env })).status, 413);
  assert.equal((await o.onRequestPatch({ request: new Request("http://x", { method: "PATCH", body: "{}", headers: { ...H, "Content-Length": "99999" } }), env })).status, 413);
  assert.equal((await o.onRequestPatch({ request: streamReq("PATCH", [enc.encode('{"id":1,'), enc.encode('"status":"done"}')], H), env })).status, 200);
  assert.equal((await o.onRequestPatch({ request: new Request("http://x", { method: "PATCH", body: "nope", headers: H }), env })).status, 400);
  assert.equal((await o.onRequestPatch({ request: new Request("http://x", { method: "PATCH", headers: H }), env })).status, 400);
});
test("stream read error yields 400", async () => {
  const body = new ReadableStream({ pull(c) { c.error(new Error("x")); } });
  const request = new Request("http://x", { method: "POST", body, duplex: "half" });
  assert.equal((await o.onRequestPost({ request, env: mkDb(), waitUntil() {} })).status, 400);
});
