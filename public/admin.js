const $=s=>document.querySelector(s);
const zaloNum=s=>{const d=String(s??"").replace(/\D/g,"");return d.startsWith("84")?"0"+d.slice(2):d};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const utc=s=>new Date(String(s||"").replace(" ","T")+"Z");
const vnDay=d=>isNaN(d)?"":new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh"}).format(d);
const vnTime=s=>{const d=utc(s);return isNaN(d)?(s??""):d.toLocaleString("en-GB",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).replace(",","")}
const ST={new:"Mới",contacted:"Đã liên hệ",done:"Hoàn tất",cancelled:"Huỷ"};
let TOKEN="",DATA=[];
const store={get(){try{return sessionStorage.getItem("tk")||""}catch{return""}},set(v){try{v?sessionStorage.setItem("tk",v):sessionStorage.removeItem("tk")}catch{}}};
const api=(m,b)=>fetch("/api/orders",{method:m,headers:{Authorization:"Bearer "+TOKEN,"Content-Type":"application/json"},body:b?JSON.stringify(b):undefined});

async function load(){
  const r=await api("GET");
  if(!r.ok){store.set("");$("#app").classList.add("hidden");$("#login").classList.remove("hidden");$("#lmsg").textContent="Sai mật khẩu";return false}
  DATA=await r.json();render();return true;
}
async function start(t){TOKEN=t;if(await load()){store.set(t);$("#login").classList.add("hidden");$("#app").classList.remove("hidden")}}
function render(){
  const q=$("#q").value.toLowerCase(),ft=$("#ft").value,fs=$("#fs").value;
  const today=vnDay(new Date());
  $("#stats").innerHTML=[["Tổng đơn",DATA.length],["Hôm nay",DATA.filter(o=>vnDay(utc(o.created_at))===today).length],
    ["Chưa xử lý",DATA.filter(o=>o.status==="new").length],["Mua sỉ",DATA.filter(o=>o.customer_type==="b2b").length],
    ["Mua lẻ",DATA.filter(o=>o.customer_type==="b2c").length]].map(([l,n])=>`<div class="stat"><b>${n}</b><span>${l}</span></div>`).join("");
  const list=DATA.filter(o=>(!ft||o.customer_type===ft)&&(!fs||o.status===fs)&&(!q||[o.name,o.phone,o.product,o.note].join(" ").toLowerCase().includes(q)));
  $("#empty").classList.toggle("hidden",list.length>0);
  $("#rows").innerHTML=list.map(o=>`<tr class="${esc(o.status)}"><td>${esc(vnTime(o.created_at))}</td>
   <td><b>${esc(o.name)}</b><br><span class="tag ${esc(o.customer_type)}">${o.customer_type==="b2b"?"Mua sỉ":"Mua lẻ"}</span></td>
   <td><a href="tel:${esc(o.phone)}">${esc(o.phone)}</a><br><a href="https://zalo.me/${zaloNum(o.phone)}" target="_blank" rel="noopener">Zalo</a></td>
   <td>${esc(o.product)}${o.quantity?` · ${esc(o.quantity)} kg`:""}<br><span class="muted">${esc(o.note)}</span></td>
   <td><select data-id="${o.id}" aria-label="Trạng thái">${Object.entries(ST).map(([k,v])=>`<option value="${k}"${k===o.status?" selected":""}>${v}</option>`).join("")}</select></td></tr>`).join("");
}
$("#login").addEventListener("submit",e=>{e.preventDefault();$("#lmsg").textContent="";start($("#tok").value)});
["q","ft","fs"].forEach(i=>$("#"+i).addEventListener("input",render));
$("#reload").onclick=load;
$("#out").onclick=()=>{store.set("");location.reload()};
$("#rows").addEventListener("change",async e=>{
  const id=+e.target.dataset.id;if(!id)return;
  const r=await api("PATCH",{id,status:e.target.value});
  if(r.ok){DATA.find(o=>o.id===id).status=e.target.value;render()}else alert("Không cập nhật được");
});
$("#csv").onclick=()=>{
  const safe=v=>{v=String(v??"");return /^[=+\-@\t\r]/.test(v)?"'"+v:v};
  const cell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
  const rows=[["Thời gian","Loại","Tên","SĐT","Sản phẩm","Số lượng","Ghi chú","Trạng thái"],
    ...DATA.map(o=>[...[vnTime(o.created_at),o.customer_type,o.name].map(safe),o.phone,...[o.product,o.quantity,o.note,ST[o.status]||o.status].map(safe)])];
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+rows.map(r=>r.map(cell).join(",")).join("\n")],{type:"text/csv"}));
  a.download="don-hang.csv";a.click();
};
if(store.get())start(store.get());
