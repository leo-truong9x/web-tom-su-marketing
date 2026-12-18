export async function onRequestGet({ env }) {
  const { results: products } = await env.DB.prepare("SELECT * FROM products ORDER BY id").all();
  const { results: prices } = await env.DB.prepare("SELECT * FROM prices ORDER BY product_id, id").all();
  const data = products.map(p => ({ ...p, prices: prices.filter(x => x.product_id === p.id) }));
  return Response.json(data, { headers: { "Cache-Control": "public, max-age=60" } });
}
