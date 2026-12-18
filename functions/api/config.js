// Chỉ trả whitelist 2 khoá public; tuyệt đối không thêm secret vào đây.
export function onRequestGet({ env }) {
  const pick = v => String(v ?? "").trim().replace(/[^\d+]/g, "").slice(0, 15);
  return Response.json({ hotline: pick(env.HOTLINE), zalo: pick(env.ZALO_PHONE) },
    { headers: { "Cache-Control": "public, max-age=300" } });
}
