const clean = (v, n) => String(v ?? "").trim().slice(0, n);
const MAX_BODY = 10240;
const digest = async s => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s))));
// So sánh không phụ thuộc thời gian: băm SHA-256 hai phía rồi XOR từng byte
async function isAdmin(request, env) {
  if (!env.ADMIN_TOKEN) return false;
  const [a, b] = await Promise.all([digest(request.headers.get("Authorization") ?? ""), digest(`Bearer ${env.ADMIN_TOKEN}`)]);
  return a.reduce((d, x, i) => d | (x ^ b[i]), 0) === 0;
}

const list = v => String(v ?? "").split(",").map(s => s.trim()).filter(Boolean);
const toAscii = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\x20-\x7E]/g, "");
const post = (url, body, headers = {}) => fetch(url, {
  method: "POST", headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body), signal: AbortSignal.timeout(8000)
});

// Gửi thông báo đơn mới. Chỉ gửi kênh nào đã cấu hình biến môi trường.
async function notify(env, o) {
  const b2b = o.type === "b2b";
  const text = `🦐 ${env.SHOP_NAME || "Tôm Sú Kim Cương"}\nĐƠN MỚI (${b2b ? "Mua sỉ" : "Mua lẻ"})\n` +
    `Tên: ${o.name}\nSĐT: ${o.phone}\nSản phẩm: ${o.product || "-"}\nSố lượng: ${o.quantity || "-"} kg\nGhi chú: ${o.note || "-"}`;
  const sms = toAscii(`Don moi (${b2b ? "Mua si" : "Mua le"}): ${o.name} ${o.phone} - ${o.product || "-"}${o.quantity ? ` ${o.quantity}kg` : ""}`).slice(0, 160);
  const jobs = []; // [tên kênh, promise]
  if (env.TELEGRAM_BOT_TOKEN) for (const chat_id of list(env.TELEGRAM_CHAT_ID))
    jobs.push(["telegram", post(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { chat_id, text })]);
  if (env.SMS_API_KEY && env.SMS_SECRET_KEY && env.SMS_BRANDNAME) for (const Phone of list(env.SMS_TO))
    jobs.push(["sms", post("https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/",
      { ApiKey: env.SMS_API_KEY, SecretKey: env.SMS_SECRET_KEY, Phone, Content: sms, Brandname: env.SMS_BRANDNAME, SmsType: "2" })]);
  if (env.ZALO_OA_TOKEN && env.ZALO_USER_ID)
    jobs.push(["zalo", post("https://openapi.zalo.me/v3.0/oa/message/cs",
      { recipient: { user_id: env.ZALO_USER_ID }, message: { text } }, { access_token: env.ZALO_OA_TOKEN })]);
  const rs = await Promise.allSettled(jobs.map(j => j[1])); // lỗi thông báo không làm hỏng đơn hàng
  rs.forEach((r, i) => {
    if (r.status === "rejected") console.error(`[notify] ${jobs[i][0]} failed`, r.reason?.name || "error");
    else if (!r.value.ok) console.error(`[notify] ${jobs[i][0]} failed`, r.value.status);
  });
}

const tooBig = () => Response.json({ error: "Dữ liệu quá lớn" }, { status: 413 });
// Đọc body theo stream, dừng ngay khi vượt MAX_BODY byte. Trả về chuỗi, hoặc null nếu quá lớn.
async function readLimited(request) {
  if (Number(request.headers.get("Content-Length")) > MAX_BODY) return null;
  if (!request.body) return "";
  const reader = request.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { reader.cancel().catch(() => {}); return null; }
      chunks.push(value);
    }
  } catch { return ""; }
  return new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
}

export async function onRequestPost({ request, env, waitUntil }) {
  const raw = await readLimited(request);
  if (raw === null) return tooBig();
  let b;
  try { b = JSON.parse(raw); } catch { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return Response.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  if (b.website) return Response.json({ ok: true }); // honeypot chống spam
  const name = clean(b.name, 100), phone = clean(b.phone, 20).replace(/[\s.-]/g, "");
  if (name.length < 2) return Response.json({ error: "Vui lòng nhập họ tên" }, { status: 400 });
  if (!/^(\+84|0)\d{9,10}$/.test(phone)) return Response.json({ error: "Số điện thoại chưa đúng" }, { status: 400 });
  const o = { type: b.customer_type === "b2b" ? "b2b" : "b2c", name, phone,
    product: clean(b.product, 100), quantity: clean(b.quantity, 50), note: clean(b.note, 500) };
  await env.DB.prepare("INSERT INTO orders (customer_type,name,phone,product,quantity,note) VALUES (?,?,?,?,?,?)")
    .bind(o.type, o.name, o.phone, o.product, o.quantity, o.note).run();
  waitUntil(notify(env, o));
  return Response.json({ ok: true });
}

// Dashboard: xem danh sách đơn (cần ADMIN_TOKEN)
export async function onRequestGet({ request, env }) {
  if (!(await isAdmin(request, env))) return Response.json({ error: "Sai mật khẩu quản trị" }, { status: 401 });
  const { results } = await env.DB.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 500").all();
  return Response.json(results);
}

// Dashboard: đổi trạng thái đơn
export async function onRequestPatch({ request, env }) {
  if (!(await isAdmin(request, env))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const raw = await readLimited(request);
  if (raw === null) return tooBig();
  let b;
  try { b = JSON.parse(raw); } catch { b = null; }
  const { id, status } = b && typeof b === "object" ? b : {};
  if (!["new", "contacted", "done", "cancelled"].includes(status) || !Number.isInteger(id))
    return Response.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  await env.DB.prepare("UPDATE orders SET status=? WHERE id=?").bind(status, id).run();
  return Response.json({ ok: true });
}
