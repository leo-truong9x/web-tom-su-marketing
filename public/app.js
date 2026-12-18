const vnd = n => new Intl.NumberFormat("vi-VN").format(n);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const zaloNum = s => { const d = String(s ?? "").replace(/\D/g, ""); return d.startsWith("84") ? "0" + d.slice(2) : d; };
let hotline = "";
const callNote = () => hotline ? ` hoặc gọi ${hotline}` : "";

async function loadProducts() {
  try {
    const res = await fetch("/api/products");
    const items = await res.json();
    $("#products").innerHTML = items.map(p => `
      <article class="card ${String(p.slug).includes("iqf") ? "hot" : ""}">
        <h3>${esc(p.name)}</h3><strong>${esc(p.short)}</strong><p>${esc(p.detail)}</p>
        <span class="aud">Phù hợp: ${esc(p.audience)}</span></article>`).join("");
    const sizes = [...new Set(items.flatMap(p => p.prices.map(x => x.size)))];
    $("#price-table").innerHTML =
      `<thead><tr><th>Sản phẩm</th>${sizes.map(s => `<th>${esc(s)}</th>`).join("")}</tr></thead><tbody>` +
      items.map(p => `<tr><td>${esc(p.name)}</td>${sizes.map(s => {
        const x = p.prices.find(y => y.size === s); return `<td>${x ? vnd(x.price) : "Liên hệ"}</td>`;
      }).join("")}</tr>`).join("") + "</tbody>";
    $("#product-select").innerHTML = items.map(p => `<option>${esc(p.name)}</option>`).join("");
  } catch {
    $("#products").innerHTML = `<p>Không tải được sản phẩm. Vui lòng tải lại trang${callNote() || " hoặc gọi trực tiếp cho chúng tôi"}.</p>`;
  }
}

$("#order-form").addEventListener("submit", async e => {
  e.preventDefault();
  const msg = $("#form-msg"), btn = e.target.querySelector("button");
  msg.className = ""; msg.textContent = "Đang gửi…"; btn.disabled = true;
  try {
    const res = await fetch("/api/orders", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gửi không thành công");
    msg.className = "ok"; msg.textContent = "Đã nhận yêu cầu. Chúng tôi sẽ gọi lại cho bạn sớm.";
    e.target.reset();
  } catch (err) { msg.className = "err"; msg.textContent = err.message + callNote(); }
  btn.disabled = false;
});
async function loadConfig() {
  try {
    const c = await (await fetch("/api/config")).json();
    if (c.hotline) {
      hotline = c.hotline;
      const tel = "tel:" + hotline;
      $("#hotline-top").textContent = "Gọi " + hotline; $("#call-fab").textContent = "Gọi " + hotline;
      $("#hotline-foot").innerHTML = `Hotline: <a href="${esc(tel)}">${esc(hotline)}</a>`;
      for (const id of ["#hotline-top", "#call-fab"]) $(id).href = tel;
      for (const id of ["#hotline-top", "#hotline-foot", "#call-fab"]) $(id).classList.remove("hidden");
    }
    if (c.zalo) { const z = $("#zalo-fab"); z.href = "https://zalo.me/" + zaloNum(c.zalo); z.classList.remove("hidden"); }
  } catch { /* lỗi cấu hình: giữ nguyên trạng thái ẩn */ }
}
loadProducts();
loadConfig();
