const SUPABASE_URL = "https://fafryvpzvewbwjgznzsg.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_l4iQHwmQpCOPnoe7JBcK4w_soduEaIy";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
window.supabaseClient = supabaseClient;



// ===== Estadísticas anónimas de JS Trendy Shop =====
const JS_ANALYTICS_TABLE = "tienda_analytics_eventos";
function analyticsId(key){
  try { let v=localStorage.getItem(key); if(!v){v=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2));localStorage.setItem(key,v);} return v; }
  catch(_){ return (crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2)); }
}
const jsAnalyticsVisitorId=analyticsId("jsTrendyAnalyticsVisitor");
function jsAnalyticsSessionId(){
  try { let v=sessionStorage.getItem("jsTrendyAnalyticsSession"); if(!v){v=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2));sessionStorage.setItem("jsTrendyAnalyticsSession",v);} return v; }
  catch(_){ return analyticsId("jsTrendyAnalyticsSessionFallback"); }
}
let jsAnalyticsLastRoute="";
function trackShopEvent(tipo, pagina, ruta, product=null){
  if(!window.supabase || !window.supabase.createClient || !window.supabaseClient) return;
  const payload={tipo,pagina:String(pagina||"Tienda").slice(0,120),ruta:String(ruta||"/").slice(0,180),visitor_id:jsAnalyticsVisitorId,session_id:jsAnalyticsSessionId(),producto_id:product?.id??null,producto_nombre:product?.name?String(product.name).slice(0,180):null};
  window.supabaseClient.from(JS_ANALYTICS_TABLE).insert(payload).then(({error})=>{if(error) console.warn("No se pudo guardar la estadística de la tienda:",error.message);}).catch(e=>console.warn("Estadísticas no disponibles:",e.message));
}
function trackShopPage(){const route=location.hash||"/";if(route===jsAnalyticsLastRoute)return;jsAnalyticsLastRoute=route;const labels={"#inicio":"Inicio","#categorias":"Categorías","#catalogo":"Catálogo","#ofertas":"Ofertas"};trackShopEvent("pagina",labels[route]||"Tienda",route);}

function money(n){ return n ? "$" + Number(n).toLocaleString("es-MX") : "Consultar"; }
function offerPriceMarkup(p, cls="") {
  const oldPrice=Number(p.previousPrice)||0;
  const current=Number(p.price)||0;
  if(p.offer && oldPrice>current && current>0){
    const discount=Math.round((1-(current/oldPrice))*100);
    return `<div class="offer-price-wrap ${cls}"><span class="price-old">${money(oldPrice)}</span><strong class="price-current">${money(current)}</strong><span class="discount-badge">${discount}% OFF</span></div>`;
  }
  return `<div class="price">${money(p.price)}</div>`;
}
function esc(v){ return String(v ?? "").replace(/[&<>\"']/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#039;"}[m])); }
function sizesOf(value){ return String(value || "").split(/[,/|]+/).map(x=>x.trim()).filter(Boolean); }

function fromDb(row){
  return {
    id: row.id,
    name: row.nombre || "",
    price: Number(row.precio) || 0,
    previousPrice: Number(row.precio_anterior) || 0,
    category: row.categoria || "",
    subcategory: row.subcategoria || "",
    brand: row.marca || "",
    model: row.modelo || "",
    desc: row.descripcion || "",
    offer: !!row.oferta,
    image: row.imagen || "",
    images: Array.isArray(row.imagenes) ? row.imagenes.filter(Boolean).slice(0,3) : (row.imagen ? [row.imagen] : []),
    talla: row.talla || "",
    stock: Number(row.stock) || 0
  };
}

let products = [];
let activeCategory = "Todos";
let activeBrand = "Todas";
let activeSize = "Todas";
let detailId = null;
let detailSelectedSize = "";
let detailQuantity = 1;
// Guarda la posición y los estilos originales para inmovilizar la página de atrás
// sin provocar una animación al cerrar el detalle.
let detailScrollPosition = null;
let detailLockActive = false;
let detailOriginalBodyStyles = null;
let detailOriginalHtmlScrollBehavior = "";
let sizeInventory = new Map();
let sizeInventoryReady = false;
let catalogSort="default";
let categoryBrandRules = {};
let favorites = JSON.parse(localStorage.getItem("jsFavorites") || "[]").map(String);

// Respaldo inicial para que el filtro público nunca desaparezca si Supabase
// tarda en responder o la tabla de configuración no devuelve filas.
// Cuando la tabla categoria_marcas responde correctamente, sus datos tienen prioridad.
const FALLBACK_CATEGORY_BRANDS = {
  "carteras": ["Guess", "Steve Madden", "Michael Kors"],
  "ropa": ["Nike", "Adidas", "Puma"],
  "calzado": ["Nike", "Adidas", "New Balance"]
};

const FALLBACK_VISUAL_CATEGORIES = [
  {label:"Bolsas", key:"bolsas", icon:"👜", image:"assets/categoria-bolsas.jpg"},
  {label:"Tenis", key:"calzado", icon:"👟", image:"assets/categoria-tenis.jpg", dbCategory:"Calzado"},
  {label:"Ropa", key:"ropa", icon:"👕", image:"assets/categoria-ropa.jpg"},
  {label:"Perfumes", key:"perfumes", icon:"🧴", image:"assets/categoria-perfumes.jpg"},
  {label:"Accesorios", key:"accesorios", icon:"🎧", image:"assets/categoria-accesorios.jpg"},
  {label:"Relojes", key:"relojes", icon:"⌚", image:"assets/categoria-relojes.jpg"},
  {label:"Gorras", key:"gorras", icon:"🧢", image:"assets/categoria-gorras.jpg"},
  {label:"Lentes", key:"lentes", icon:"🕶️", image:"assets/categoria-lentes.jpg"},
  {label:"Carteras", key:"carteras", icon:"👝", image:"assets/categoria-carteras.jpg"},
  {label:"Ropa interior", key:"ropa-interior", icon:"🩲", image:"assets/categoria-ropa-interior.jpg"},
  {label:"Calcetas", key:"calcetas", icon:"🧦", image:"assets/categoria-calcetas.jpg"},
  {label:"Tecnología", key:"tecnologia", icon:"🎧", image:"assets/categoria-tecnologia.jpg"}
];

const FALLBACK_FEATURED_BRANDS = [
  {name:"Nike", image:"assets/marca-nike.jpg"},
  {name:"Adidas", image:"assets/marca-adidas.jpg"},
  {name:"Guess", image:"assets/marca-guess.jpg"},
  {name:"Michael Kors", image:"assets/marca-michael-kors.jpg"},
  {name:"Tommy Hilfiger", image:"assets/marca-tommy-hilfiger.jpg"},
  {name:"Calvin Klein", image:"assets/marca-calvin-klein.jpg"},
  {name:"Levi's", image:"assets/marca-levis.jpg"},
  {name:"Puma", image:"assets/marca-puma.jpg"}
];

let visualCategories = [...FALLBACK_VISUAL_CATEGORIES];
let featuredBrands = [...FALLBACK_FEATURED_BRANDS];

async function loadVisualCatalogConfig(){
  try{
    const [catRes, brandRes] = await Promise.all([
      supabaseClient.from("tienda_categorias").select("id,nombre,etiqueta,imagen,orden").eq("activo",true).order("orden",{ascending:true}).order("id",{ascending:true}),
      supabaseClient.from("tienda_marcas").select("id,nombre,imagen,destacada,orden").eq("activo",true).eq("destacada",true).order("orden",{ascending:true}).order("id",{ascending:true})
    ]);

    // Supabase es la fuente oficial de categorías. No agregar categorías de respaldo:
    // si una categoría fue eliminada o desactivada en el administrador, no debe reaparecer.
    if(catRes.error) throw catRes.error;
    const configured = (Array.isArray(catRes.data) ? catRes.data : []).map(row=>{
      const label=String(row.etiqueta||row.nombre||"").trim();
      const dbCategory=String(row.nombre||label).trim();
      const fallback=FALLBACK_VISUAL_CATEGORIES.find(x=>x.label.toLowerCase()===label.toLowerCase() || x.key===dbCategory.toLowerCase());
      return {label,key:dbCategory.toLowerCase(),dbCategory,image:String(row.imagen||fallback?.image||"").trim(),icon:fallback?.icon||"✦"};
    }).filter(x=>x.label && x.dbCategory);
    visualCategories = configured;

    // Una respuesta vacía es válida: no conservar marcas antiguas desde el respaldo.
    if(brandRes.error) throw brandRes.error;
    featuredBrands = (Array.isArray(brandRes.data) ? brandRes.data : [])
      .map(row=>({name:String(row.nombre||"").trim(),image:String(row.imagen||"").trim()}))
      .filter(x=>x.name);
  }catch(error){
    // Si falla la lectura, no inventar categorías que podrían haber sido eliminadas.
    visualCategories = [];
    console.warn("No se pudo cargar la configuración visual desde Supabase.", error);
  }
}

async function loadProducts(){
  const { data, error } = await supabaseClient.from("productos").select("*").eq("activo", true).order("id", {ascending:false});
  if(error){ console.error("Supabase:", error); products=[]; return; }
  products = (data || []).map(fromDb);
}

async function loadCategoryBrandRules(){
  const { data, error } = await supabaseClient
    .from("categoria_marcas")
    .select("categoria,marca")
    .eq("activo", true);
  if(error){
    console.warn("No se pudieron cargar las marcas configuradas por categoría. Se usa la configuración de respaldo:", error.message);
    categoryBrandRules = {...FALLBACK_CATEGORY_BRANDS};
    return;
  }
  const rules = {};
  (data || []).forEach(row=>{
    const category = String(row.categoria || "").trim();
    const brand = String(row.marca || "").trim();
    if(!category || !brand) return;
    const key = category.toLowerCase();
    if(!rules[key]) rules[key] = [];
    if(!rules[key].some(x=>x.toLowerCase()===brand.toLowerCase())) rules[key].push(brand);
  });
  // Combina lo que exista en Supabase con el respaldo por categoría.
  // Esto evita el error anterior: si Supabase devuelve Ropa/Calzado pero
  // Carteras falta o está inactiva, Carteras NO debe quedar sin filtro.
  categoryBrandRules = {...FALLBACK_CATEGORY_BRANDS, ...rules};
}

function allowedBrandsForCategory(category){
  const key = String(category || "").trim().toLowerCase();
  const configured = categoryBrandRules[key];
  return configured && configured.length ? configured : (FALLBACK_CATEGORY_BRANDS[key] || []);
}

function hasConfiguredBrands(category){
  return allowedBrandsForCategory(category).length > 0;
}

function uniqueNormalized(values){
  const seen=new Map();
  values.forEach(value=>{
    const label=String(value||"").trim();
    if(!label) return;
    const key=label.toLowerCase();
    if(!seen.has(key)) seen.set(key,label);
  });
  return [...seen.values()];
}

function getCats(){
  const configured=visualCategories.map(x=>x.dbCategory || x.label);
  const extras=uniqueNormalized(products.map(p=>p.category)).filter(c=>!configured.some(x=>x.toLowerCase()===c.toLowerCase()));
  return ["Todos", ...configured, ...extras];
}
function categoryConfigLabel(category){
  const key=String(category||"").trim().toLowerCase();
  const item=visualCategories.find(x=>String(x.dbCategory||x.label).trim().toLowerCase()===key || String(x.label).trim().toLowerCase()===key);
  return item?.label || category;
}
function renderVisualCategories(){
  const wrap=document.getElementById("cats");
  if(!wrap) return;
  wrap.innerHTML=visualCategories.map(item=>{
    const actual=item.dbCategory || item.label;
    const selected=(String(activeCategory).toLowerCase()===String(actual).toLowerCase()) || (item.label==="Tenis" && activeCategory==="Calzado");
    const src=item.image || "";
    return `<div class="visual-cat ${selected?"selected":""}">
      <button type="button" class="visual-cat-image" data-visual-category="${esc(actual)}" aria-label="Ver ${esc(item.label)} en el catálogo">${src?`<img src="${esc(src)}" alt="${esc(item.label)}" loading="lazy" decoding="async" fetchpriority="low" onerror="this.style.display='none';this.parentElement.classList.add('image-missing')">`:`<span class="visual-cat-icon">${esc(item.icon||"✦")}</span>`}</button>
      <button type="button" class="visual-cat-name" data-visual-category="${esc(actual)}">${esc(item.label)}</button>
    </div>`;
  }).join("");
  wrap.querySelectorAll("[data-visual-category]").forEach(btn=>btn.addEventListener("click",()=>chooseCategory(btn.dataset.visualCategory)));
}
function renderFeaturedBrands(){
  const wrap=document.getElementById("featuredBrands");
  if(!wrap) return;
  wrap.innerHTML=featuredBrands.map(brand=>{
    const asset=brand.image||"";
    return `<button type="button" class="featured-brand" data-featured-brand="${esc(brand.name)}" title="Ver ${esc(brand.name)}">
      ${asset?`<img src="${esc(asset)}" alt="${esc(brand.name)}" loading="lazy" decoding="async" fetchpriority="low" onerror="this.style.display='none';this.parentElement.classList.add('image-missing')">`:`<span class="featured-brand-name">${esc(brand.name)}</span>`}
    </button>`;
  }).join("");
  wrap.querySelectorAll("[data-featured-brand]").forEach(btn=>btn.addEventListener("click",()=>{
    activeCategory="Todos";
    activeBrand=btn.dataset.featuredBrand;
    activeSize="Todas";
    renderStore();
    document.getElementById("catalogo")?.scrollIntoView({behavior:"smooth"});
  }));
}

function getBrands(){
  // IMPORTANTE: las marcas públicas son independientes de las tallas y de los productos.
  // Estas son las marcas configuradas para cada categoría. Supabase puede agregar otras,
  // pero nunca puede dejar una categoría sin sus marcas base.
  const base = {
    carteras: ["Guess", "Steve Madden", "Michael Kors"],
    ropa: ["Nike", "Adidas", "Puma"],
    calzado: ["Nike", "Adidas", "New Balance"]
  };
  if(activeCategory === "Todos"){
    const all=[...Object.values(base).flat(), ...Object.values(categoryBrandRules).flat()];
    return ["Todas", ...uniqueNormalized(all).sort((a,b)=>a.localeCompare(b,"es"))];
  }
  const key=String(activeCategory||"").trim().toLowerCase();
  const all=[...(base[key]||[]), ...(categoryBrandRules[key]||[])];
  return ["Todas", ...uniqueNormalized(all).sort((a,b)=>a.localeCompare(b,"es"))];
}
function getSizes(){
  // Las tallas son independientes de la configuración de marcas, pero sus
  // opciones se calculan sobre la combinación de filtros que ya eligió el cliente.
  // Así, por ejemplo, Calzado → Nike solo muestra las tallas que realmente
  // existen para Nike, sin inventar tallas ni mezclar otras marcas.
  const categoryKey = String(activeCategory || "").trim().toLowerCase();
  const brandKey = String(activeBrand || "").trim().toLowerCase();
  const scoped = products.filter(p => {
    const sameCategory = activeCategory === "Todos" ||
      String(p.category || "").trim().toLowerCase() === categoryKey;
    const sameBrand = activeBrand === "Todas" ||
      String(p.brand || "").trim().toLowerCase() === brandKey;
    return sameCategory && sameBrand;
  });
  const sizes = uniqueNormalized(scoped.flatMap(p=>sizesOf(p.talla)))
    .sort((a,b)=>a.localeCompare(b,"es",{numeric:true,sensitivity:"base"}));
  return sizes.length ? ["Todas", ...sizes] : [];
}

let cart = JSON.parse(localStorage.getItem("jsCart") || "[]");
function saveCart(){ localStorage.setItem("jsCart", JSON.stringify(cart)); }
function saveFavorites(){ localStorage.setItem("jsFavorites", JSON.stringify(favorites)); }
function favoriteCount(){ return favorites.length; }
function updateFavoriteCount(){ const el=document.getElementById("favoriteCount"); if(el) el.textContent=favoriteCount(); }
function toggleFavorite(id){
  const key=String(id);
  if(favorites.includes(key)) favorites=favorites.filter(x=>String(x)!==key);
  else favorites.push(key);
  saveFavorites(); updateFavoriteCount(); renderFavorites(); renderStore();
}
function openFavorites(){ const panel=document.getElementById("favorites"); if(!panel)return; renderFavorites(); panel.classList.add("open"); document.getElementById("shade")?.classList.add("open"); }
function closeFavorites(){ document.getElementById("favorites")?.classList.remove("open"); if(!document.getElementById("cart")?.classList.contains("open")) document.getElementById("shade")?.classList.remove("open"); }
function renderFavorites(){
  favorites=favorites.filter(id=>products.some(p=>String(p.id)===String(id))); saveFavorites(); updateFavoriteCount();
  const el=document.getElementById("favoriteItems"); if(!el)return;
  if(!favorites.length){ el.innerHTML='<p class="empty">Aún no tienes productos favoritos.</p>'; return; }
  el.innerHTML=favorites.map(id=>{
    const p=products.find(x=>String(x.id)===String(id)); if(!p)return '';
    return `<div class="favorite-line"><div class="favorite-line-image">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async">`:'<span>Sin foto</span>'}</div><div class="favorite-line-info"><b>${esc(p.name)}</b><small>${money(p.price)} · ${stockLabel(p)}</small><div class="favorite-line-actions"><button type="button" class="favorite-add" onclick="add(${p.id})" ${(!sizesForProduct(p).length && p.stock<=0)?'disabled':''}>Agregar al carrito</button><button class="favorite-remove" onclick="toggleFavorite(${p.id})">Quitar</button></div></div></div>`;
  }).join('');
}
function cartKey(item){ return `${String(item.id)}::${String(item.size||"").toLowerCase()}`; }
function sizesForProduct(p){ return sizesOf(p?.talla); }
function sizeStockFor(id,size){ const row=sizeInventory.get(`${String(id)}::${String(size||"").toLowerCase()}`); return row ? Number(row.stock)||0 : 0; }
async function refreshSizeInventory(){
  const {data,error}=await supabaseClient.from("inventario_tallas").select("producto_id,talla,stock,vendidas");
  if(error){ console.warn("No se pudo validar inventario por talla:",error.message); sizeInventoryReady=false; return false; }
  sizeInventory=new Map((data||[]).map(r=>[`${String(r.producto_id)}::${String(r.talla||"").toLowerCase()}`,{stock:Number(r.stock)||0,vendidas:Number(r.vendidas)||0,talla:r.talla}]));
  sizeInventoryReady=true;
  return true;
}
function productAvailable(p,size=""){
  if(!p) return 0;
  if(sizesForProduct(p).length) return size ? sizeStockFor(p.id,size) : 0;
  return Math.max(0,Number(p.stock)||0);
}
function stockLabel(p){
  if(sizesForProduct(p).length){
    const total=sizesForProduct(p).reduce((sum,size)=>sum+sizeStockFor(p.id,size),0);
    return total>0?`${total} disponibles en tallas`:'Agotado';
  }
  return Number(p.stock)>0?`${Number(p.stock)} disponibles`:'Agotado';
}
async function add(id,size="",quantity=1,replaceExisting=false){
  const p=products.find(x=>String(x.id)===String(id)); if(!p) return;
  const sizes=sizesForProduct(p);
  if(sizes.length && !size){ openDetail(id); return; }
  if(sizes.length){
    if(!await refreshSizeInventory()) return alert("No se pudo comprobar el inventario. Intenta de nuevo.");
    if(!sizes.some(s=>s.toLowerCase()===String(size).toLowerCase())) return alert("Selecciona una talla válida.");
  }
  const key=`${String(p.id)}::${String(size||"").toLowerCase()}`;
  const existing=cart.find(i=>cartKey(i)===key);
  const requested=Math.max(1,Number(quantity)||1);
  // Desde el detalle, la cantidad elegida representa el total deseado para esa talla;
  // no se vuelve a sumar la cantidad que ya estuviera en el carrito.
  const wanted=replaceExisting ? requested : (existing?.qty||0)+requested;
  const available=productAvailable(p,size);
  if(available<=0) return alert(size?`La talla ${size} está agotada.`:"Este producto está agotado.");
  if(wanted>available) return alert(`Solo hay ${available} ${size?`pieza(s) de talla ${size}`:'unidad(es)'} disponibles. Ajusta la cantidad.`);
  if(existing) existing.qty=wanted; else cart.push({id:p.id,size:size||"",qty:requested});
  saveCart(); renderCart(); closeDetail(); openCart();
}
async function qty(id,d,size=""){
  const key=`${String(id)}::${String(size||"").toLowerCase()}`;
  const item=cart.find(i=>cartKey(i)===key); if(!item)return;
  if(d>0){
    if(sizesForProduct(products.find(p=>String(p.id)===String(id))).length && !await refreshSizeInventory()) return alert("No se pudo comprobar el inventario. Intenta de nuevo.");
    const p=products.find(x=>String(x.id)===String(id));
    const available=productAvailable(p,size);
    if(item.qty+1>available) return alert(`No puedes agregar más. Disponibles: ${available} ${size?`de talla ${size}`:"unidades"}.`);
  }
  item.qty+=d; if(item.qty<1)cart=cart.filter(i=>cartKey(i)!==key); saveCart(); renderCart();
}
function removeFromCart(id,size=""){
  const normalizedId=String(id);
  const normalizedSize=String(size||"").trim().toLowerCase();
  const before=cart.length;
  cart=cart.filter(i=>!(String(i.id)===normalizedId && String(i.size||"").trim().toLowerCase()===normalizedSize));
  saveCart();
  renderCart();
  return cart.length < before;
}
window.qty = qty;
window.removeFromCart = removeFromCart;
function openCart(){ document.getElementById("cart").classList.add("open"); document.getElementById("shade").classList.add("open"); showCheckoutStep(1); renderCart(); }
function closeCart(){ document.getElementById("cart").classList.remove("open"); document.getElementById("shade").classList.remove("open"); }
function renderCart(){
  const el=document.getElementById("cartItems"); if(!el)return;
  cart=cart.filter(i=>products.some(p=>String(p.id)===String(i.id)));
  // Los artículos antiguos sin talla no pueden seguir en el carrito si el producto requiere talla.
  cart=cart.filter(i=>!sizesForProduct(products.find(p=>String(p.id)===String(i.id))).length || !!i.size);
  el.innerHTML=cart.length?cart.map(i=>{const p=products.find(x=>String(x.id)===String(i.id));const available=productAvailable(p,i.size);const sizeLabel=i.size?`<br><small>Talla: <b>${esc(i.size)}</b> · ${available} disponibles</small>`:"";const disabled=i.qty>=available?"disabled":"";return `<div class="cart-line"><div class="cart-line-image">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async">`:'<span>Sin foto</span>'}</div><div class="cart-line-info"><b>${esc(p.name)}</b>${sizeLabel}<br><small>${money(p.price)} c/u</small>${i.qty>available?'<small class="stock-note stock-error">Cantidad mayor a la existencia; reduce tu pedido.</small>':''}</div><div class="cart-line-actions"><div class="qty"><button type="button" data-cart-action="decrease" data-product-id="${esc(p.id)}" data-size="${esc(i.size||"")}" aria-label="Disminuir cantidad">−</button><b>${i.qty}</b><button type="button" data-cart-action="increase" data-product-id="${esc(p.id)}" data-size="${esc(i.size||"")}" aria-label="Aumentar cantidad" ${disabled}>+</button></div><button type="button" class="cart-remove" data-cart-action="remove" data-product-id="${esc(p.id)}" data-size="${esc(i.size||"")}" aria-label="Eliminar ${esc(p.name)} del carrito">Eliminar</button></div></div>`}).join(""):'<p class="empty">Tu carrito está vacío.</p>';
  const total=cart.reduce((s,i)=>{const p=products.find(x=>String(x.id)===String(i.id));return p?s+p.price*i.qty:s},0);
  document.getElementById("total").textContent=money(total); document.getElementById("count").textContent=cart.reduce((s,i)=>s+i.qty,0); saveCart();
}
function showCheckoutStep(step){
  const cartStep=document.getElementById("cartStep");
  const panel=document.getElementById("checkoutPanel");
  const title=document.getElementById("cartTitle");
  const foot=document.getElementById("cartFootnote");
  const payment=document.getElementById("paymentStep");
  const confirm=document.getElementById("confirmStep");
  if(!cartStep||!panel)return;
  const n=Number(step)||1;
  cartStep.classList.toggle("hidden",n!==1);
  panel.classList.toggle("hidden",n===1);
  payment?.classList.toggle("hidden",n!==2);
  confirm?.classList.toggle("hidden",n!==3);
  if(title)title.textContent=n===1?"Carrito":n===2?"Método de pago":"Confirmación";
  if(foot)foot.classList.toggle("hidden",n!==1);
  document.querySelectorAll(".checkout-stepper .step-node").forEach(node=>{
    const k=Number(node.dataset.step);
    node.classList.toggle("active",k<=n);
    node.classList.toggle("current",k===n);
  });
  panel.scrollTop=0;
}
function openCheckout(){
  if(!cart.length)return alert("Agrega productos al carrito.");
  showCheckoutStep(2);
}
function showConfirmation(){
  const payment=document.querySelector('input[name="paymentMethod"]:checked')?.value||"";
  if(!payment)return alert("Selecciona un método de pago.");
  const summary=document.getElementById("confirmSummary");
  if(!summary)return;
  let total=0;
  const rows=cart.map(i=>{const p=products.find(x=>String(x.id)===String(i.id));if(!p)return "";const line=p.price*i.qty;total+=line;return `<div class="confirm-line"><span>${esc(p.name)}${i.size?` · Talla ${esc(i.size)}`:""} × ${i.qty}</span><b>${money(line)}</b></div>`;}).join("");
  summary.innerHTML=`${rows}<div class="confirm-total"><span>Total</span><b>${money(total)}</b></div><div class="confirm-method"><span>Método de pago</span><b>${esc(payment.replace(" al recibir (terminal bancaria)"," · terminal al recibir"))}</b></div>`;
  showCheckoutStep(3);
}
async function sendOrder(){
  if(!cart.length)return alert("Agrega productos al carrito.");
  const payment=document.querySelector('input[name="paymentMethod"]:checked')?.value||"";
  if(!payment)return alert("Selecciona un método de pago.");
  if(cart.some(i=>sizesForProduct(products.find(p=>String(p.id)===String(i.id))).length)){
    if(!await refreshSizeInventory()) return alert("No pudimos comprobar las existencias actuales. No se envió el pedido; intenta de nuevo.");
  }
  const issues=[];
  for(const i of cart){const p=products.find(x=>String(x.id)===String(i.id));if(!p)continue;const available=productAvailable(p,i.size);if(sizesForProduct(p).length&&!i.size)issues.push(`${p.name}: falta seleccionar talla.`);else if(available<i.qty)issues.push(`${p.name}${i.size?` (talla ${i.size})`:""}: solicitaste ${i.qty}, pero solo quedan ${available}.`);}
  renderCart();
  if(issues.length){alert("Actualizamos la validación del inventario. Corrige tu carrito antes de enviar:\n\n"+issues.join("\n"));return;}
  let total=0,msg="Hola, JS Trendy Shop. Quiero realizar el siguiente pedido:\n\n";
  cart.forEach(i=>{
    const p=products.find(x=>String(x.id)===String(i.id)); if(!p)return;
    total+=p.price*i.qty;
    msg+=`• ${p.name}${i.size?` — Talla ${i.size}`:""} x${i.qty} — ${money(p.price*i.qty)}\n`;
    msg+=`📸 Foto del producto: https://jstrendyshop.com/f.html?id=${encodeURIComponent(p.id)}\n`;
  });
  msg+=`\nSubtotal: ${money(total)}\nTotal: ${money(total)}\n\nMÉTODO DE PAGO: ${payment}`;
  if(payment==="Transferencia bancaria")msg+="\nSolicito que me compartan los datos para realizar la transferencia.";
  msg+="\n\nMe comunico para confirmar disponibilidad y coordinar directamente los detalles de entrega. ¡Gracias!";
  const wa=localStorage.getItem("jsWhatsApp")||"526624262742";
  window.open("https://wa.me/"+wa+"?text="+encodeURIComponent(msg),"_blank");
}
function chooseBrand(name){
  const target = String(name || "").trim().toLowerCase();
  if(target === "todas") {
    activeBrand = "Todas";
    activeSize = "Todas";
    renderStore();
    return;
  }
  // Primero usamos la etiqueta configurada para la categoría actual.
  // Si no existe, conservamos el nombre elegido por el usuario.
  const configured = getBrands().find(b => String(b).trim().toLowerCase() === target);
  activeBrand = configured || name;
  activeSize = "Todas";
  renderStore();
}
function chooseAll(){
  // Restablece todos los filtros del catálogo, sin tocar carrito, favoritos ni ofertas.
  activeCategory = "Todos";
  activeBrand = "Todas";
  activeSize = "Todas";
  catalogSort = "default";
  const search = document.getElementById("search");
  if(search) search.value = "";
  const sort = document.getElementById("catalogSort");
  if(sort) sort.value = "default";
  renderStore();
  // Lleva al área de productos para que el cliente vea el catálogo completo.
  const catalog = document.getElementById("catalogo");
  if(catalog) catalog.scrollIntoView({behavior:"smooth", block:"start"});
}
function chooseCategory(name){
  const normalized=String(name||"").trim().toLowerCase();
  if(normalized === "todos"){
    chooseAll();
    return;
  }
  const visual = visualCategories.find(x => String(x.label).trim().toLowerCase()===normalized);
  activeCategory = visual?.dbCategory || (normalized === "tenis" ? "Calzado" : name);
  // Al cambiar de categoría, reiniciamos marca y talla para no arrastrar filtros anteriores.
  activeBrand = "Todas";
  activeSize = "Todas";
  renderStore();
  document.getElementById("catalogo")?.scrollIntoView({behavior:"smooth", block:"start"});
}
function chooseSize(name){
  activeSize = name;
  renderStore();
}

function matches(p,query){
  const text=[p.name,p.desc,p.category,p.subcategory,p.brand,p.model,p.talla].join(" ").toLowerCase();
  return !query || text.includes(query);
}

function renderCatalogCategoryTabs(){
  const wrap=document.getElementById("catalogCategoryTabs");
  if(!wrap) return;
  const items=[{label:"Todos", dbCategory:"Todos"}, ...visualCategories.map(x=>({label:String(x.label||x.dbCategory||"").trim(), dbCategory:x.dbCategory||x.label}))];
  const seen=new Set();
  wrap.innerHTML=items.filter(item=>{
    const key=item.label.toLowerCase();
    if(!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(item=>{
    const active = String(activeCategory).trim().toLowerCase()===String(item.dbCategory).trim().toLowerCase() ||
      (item.dbCategory!=="Todos" && String(activeCategory).trim().toLowerCase()===String(item.label).trim().toLowerCase());
    return `<button type="button" class="catalog-category-tab${active?' active':''}" data-catalog-category="${esc(item.label)}">${esc(item.label)}</button>`;
  }).join("");
  wrap.querySelectorAll("[data-catalog-category]").forEach(btn=>{
    btn.addEventListener("click",()=>chooseCategory(btn.dataset.catalogCategory));
  });
}

function renderStore(){
  const query=(document.getElementById("search")?.value||"").trim().toLowerCase();
  let visible=products.filter(p=>
    (activeCategory==="Todos"||String(p.category||"").trim().toLowerCase()===String(activeCategory||"").trim().toLowerCase()) &&
    (activeBrand==="Todas"||String(p.brand||"").trim().toLowerCase()===String(activeBrand).trim().toLowerCase()) &&
    (activeSize==="Todas"||sizesOf(p.talla).some(size => String(size).trim().toLowerCase()===String(activeSize).trim().toLowerCase())) && matches(p,query)
  );
  if(catalogSort==="price-asc") visible.sort((a,b)=>(Number(a.price)||0)-(Number(b.price)||0));
  if(catalogSort==="price-desc") visible.sort((a,b)=>(Number(b.price)||0)-(Number(a.price)||0));

  renderCatalogCategoryTabs();
  renderVisualCategories();
  renderFeaturedBrands();
  const sizeWrap=document.getElementById("sizes");
  const sizes=getSizes();
  sizeWrap.innerHTML=sizes.map(s=>`<button type="button" class="${s===activeSize?"selected":""}" data-size="${esc(s)}">${esc(s)}</button>`).join("");
  sizeWrap.querySelectorAll("[data-size]").forEach(btn=>btn.addEventListener("click",()=>chooseSize(btn.dataset.size)));
  const sizeSection=document.getElementById("sizeFilterBlock");
  if(sizeSection) sizeSection.style.display=sizes.length ? "" : "none";
  renderOffers();

  const title=document.getElementById("catalogResultsTitle");
  const count=document.getElementById("catalogResultsCount");
  if(title){
    const activeLabel=activeCategory==="Todos"?"Todos los productos":(visualCategories.find(x=>String(x.dbCategory).toLowerCase()===String(activeCategory).toLowerCase())?.label || activeCategory);
    title.textContent=activeLabel;
  }
  if(count) count.textContent=`${visible.length} ${visible.length===1?'producto':'productos'}`;
  document.getElementById("products").innerHTML=visible.map((p,index)=>{
    const sizes=sizesOf(p.talla);
    // Prioriza unas pocas imágenes iniciales y deja que el navegador difiera las demás.
    const imageLoading=index<4?"eager":"lazy";
    const imagePriority=index===0?"high":"low";
    return `<article class="product catalog-product-card product-card-clickable" data-product-card data-product-id="${esc(p.id)}" role="group" tabindex="0" aria-label="Ver detalles de ${esc(p.name)}"><div class="pic">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="${imageLoading}" decoding="async" fetchpriority="${imagePriority}" onload="this.classList.add('image-loaded')">`:'Foto del producto'}${p.offer?'<span class="offer-badge">OFERTA</span>':''}<button type="button" class="product-heart ${favorites.includes(String(p.id))?'is-favorite':''}" aria-label="${favorites.includes(String(p.id))?'Quitar de favoritos':'Agregar a favoritos'}" title="${favorites.includes(String(p.id))?'Quitar de favoritos':'Favorito'}" data-favorite-product="${esc(p.id)}">${favorites.includes(String(p.id))?'♥':'♡'}</button></div><div class="product-body"><div class="tag">${esc(p.brand||p.category)}${p.category&&p.brand?' · '+esc(p.category):''}</div><h3>${esc(p.name)}</h3>${p.model?`<p class="model-line">Modelo: <b>${esc(p.model)}</b></p>`:''}${sizes.length?`<div class="size-list"><span>Tallas:</span>${sizes.slice(0,5).map(s=>`<b>${esc(s)}</b>`).join('')}</div>`:''}<div class="product-bottom"><div class="price">${money(p.price)}</div><small>${stockLabel(p)}</small></div><button class="secondary catalog-add" data-open-product="${esc(p.id)}">Ver producto</button></div></article>`;
  }).join("")||'<p class="empty">No encontramos productos con esos filtros.</p>';
  renderCart();
}

let activeOfferCategory = "Todos";

function renderOfferCategoryTabs(offers){
  const wrap=document.getElementById("offerCategoryTabs");
  if(!wrap) return;
  const standard=["Todos","Calzado","Bolsas","Perfumes","Accesorios","Ropa"];
  const extra=Array.from(new Set(offers.map(p=>String(p.category||"").trim()).filter(Boolean)))
    .filter(cat=>!standard.some(x=>x.toLowerCase()===cat.toLowerCase()));
  const categories=[...standard,...extra];
  const current=categories.some(x=>x.toLowerCase()===String(activeOfferCategory).toLowerCase()) ? activeOfferCategory : "Todos";
  activeOfferCategory=current;
  wrap.innerHTML=categories.map(cat=>{
    const active=String(cat).toLowerCase()===String(activeOfferCategory).toLowerCase();
    return `<button type="button" class="offer-category-tab${active?' active':''}" data-offer-category="${esc(cat)}">${esc(cat)}</button>`;
  }).join("");
  wrap.querySelectorAll("[data-offer-category]").forEach(btn=>{
    btn.addEventListener("click",()=>{
      activeOfferCategory=btn.dataset.offerCategory||"Todos";
      renderOffers();
    });
  });
}

function renderOffers(){
  const el=document.getElementById("offerProducts");
  if(!el) return;
  const allOffers=products.filter(p=>p.offer);
  renderOfferCategoryTabs(allOffers);
  const categoryKey=String(activeOfferCategory||"Todos").trim().toLowerCase();
  const offers=categoryKey==="todos" ? allOffers : allOffers.filter(p=>String(p.category||"").trim().toLowerCase()===categoryKey);
  if(!allOffers.length){
    el.innerHTML='<div class="offers-empty"><div><p class="offers-kicker">PROMOCIONES</p><h3>Aún no hay ofertas</h3><p>Cuando marques productos como oferta desde el panel de administración, aparecerán aquí automáticamente.</p></div></div>';
    return;
  }
  if(!offers.length){
    el.innerHTML='<div class="offers-empty"><div><p class="offers-kicker">SIN RESULTADOS</p><h3>No hay ofertas en esta categoría</h3><p>Prueba con otra categoría para ver los productos disponibles.</p></div></div>';
    return;
  }
  el.innerHTML=offers.map(p=>{
    const sizes=sizesOf(p.talla);
    const categoryLabel=p.category||"Producto";
    return `<article class="product offer-product-card product-card-clickable" data-product-card data-product-id="${esc(p.id)}" role="group" tabindex="0" aria-label="Ver detalles de ${esc(p.name)}"><div class="pic">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async" fetchpriority="low" onload="this.classList.add('image-loaded')">`:'Foto del producto'}<span class="offer-badge">OFERTA</span></div><div class="product-body"><div class="tag">${esc(p.brand||categoryLabel)}${p.category&&p.brand?' · '+esc(p.category):''}</div><h3>${esc(p.name)}</h3>${p.model?`<p class="model-line">Modelo: <b>${esc(p.model)}</b></p>`:''}${sizes.length?`<div class="size-list"><span>Tallas:</span>${sizes.slice(0,5).map(x=>`<b>${esc(x)}</b>`).join('')}</div>`:''}<div class="product-bottom"><div>${offerPriceMarkup(p)}</div><small>${stockLabel(p)}</small></div><div class="product-actions"><button class="secondary" data-open-product="${esc(p.id)}">Ver producto</button><button class="add" data-open-product="${esc(p.id)}">Elegir talla / agregar</button></div></div></article>`;
  }).join('');
}

function lockPageForDetail(){
  if(detailLockActive) return;
  detailScrollPosition = window.scrollY || window.pageYOffset || 0;
  const body = document.body;
  const html = document.documentElement;
  detailOriginalBodyStyles = {
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width,
    overflow: body.style.overflow,
  };
  detailOriginalHtmlScrollBehavior = html.style.scrollBehavior;
  html.classList.add("detail-scroll-locked");
  body.classList.add("detail-scroll-locked");
  body.style.position = "fixed";
  body.style.top = `-${detailScrollPosition}px`;
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";
  body.style.overflow = "hidden";
  detailLockActive = true;
}

function unlockPageAfterDetail(){
  if(!detailLockActive) return;
  const y = Number(detailScrollPosition) || 0;
  const body = document.body;
  const html = document.documentElement;
  const original = detailOriginalBodyStyles || {};
  // Desactiva temporalmente el scroll suave global para que no se vea
  // el recorrido por el inicio de la página al cerrar el producto.
  html.style.scrollBehavior = "auto";
  body.style.position = original.position || "";
  body.style.top = original.top || "";
  body.style.left = original.left || "";
  body.style.right = original.right || "";
  body.style.width = original.width || "";
  body.style.overflow = original.overflow || "";
  body.classList.remove("detail-scroll-locked");
  html.classList.remove("detail-scroll-locked");
  detailLockActive = false;
  detailScrollPosition = null;
  detailOriginalBodyStyles = null;
  window.scrollTo(0, y);
  const priorBehavior = detailOriginalHtmlScrollBehavior;
  detailOriginalHtmlScrollBehavior = "";
  requestAnimationFrame(() => {
    html.style.scrollBehavior = priorBehavior || "";
  });
}

async function openDetail(id){
  detailId=id;
  // No seleccionar ninguna talla por defecto: la selección visual siempre
  // corresponde a la talla que el cliente tocó explícitamente.
  detailSelectedSize="";
  detailQuantity=1;
  const p=products.find(x=>String(x.id)===String(id));
  if(!p)return;
  trackShopEvent("producto", "Producto", `#producto-${p.id}`, p);
  const sizes=sizesForProduct(p);
  if(sizes.length) await refreshSizeInventory();
  const available=sizes.length?Math.max(0,sizes.reduce((sum,size)=>sum+sizeStockFor(p.id,size),0)):Math.max(0,Number(p.stock)||0);
  const sizeControls=sizes.length?`<div class="detail-sizes"><b>Selecciona talla</b><div id="detailSizeButtons" class="detail-size-buttons" role="group" aria-label="Seleccionar talla">${sizes.map(s=>{const stock=sizeStockFor(p.id,s);return `<button type="button" class="detail-size-button" data-size="${esc(s)}" aria-pressed="false" ${stock<=0?'disabled':''}><strong>${esc(s)}</strong><span>${stock} ${stock===1?'disponible':'disponibles'}</span></button>`}).join('')}</div><p id="detailSizeStock" class="stock-note">Selecciona una talla para consultar las piezas disponibles.</p></div>`:'';
  const description=p.desc?`<div class="detail-description-wrap"><h3 class="detail-description-title">Descripción</h3><button type="button" id="detailDescriptionToggle" class="detail-description-toggle" aria-expanded="false" aria-controls="detailDescription">Ver descripción <span aria-hidden="true">＋</span></button><p id="detailDescription" class="detail-description">${esc(p.desc)}</p></div>`:'';
  const detailImages = (p.images?.length ? p.images : (p.image ? [p.image] : [])).filter(Boolean).slice(0,3);
  document.getElementById("detailContent").innerHTML=`<div class="detail-gallery">${detailImages.length?`<div class="detail-image" id="detailMainImageWrap"><button type="button" class="detail-image-open" aria-label="Ver imagen completa de ${esc(p.name)}"><img id="detailMainImage" src="${esc(detailImages[0])}" alt="${esc(p.name)} - foto 1" loading="eager" decoding="async" fetchpriority="high"><span class="detail-image-hint">Toca la imagen para verla completa</span></button></div>${detailImages.length>1?`<div class="detail-thumbnails" role="group" aria-label="Más fotos del producto">${detailImages.map((url,i)=>`<button type="button" class="detail-thumbnail ${i===0?'active':''}" data-detail-image-index="${i}" aria-label="Ver foto ${i+1}" aria-pressed="${i===0?'true':'false'}"><img src="${esc(url)}" alt="Miniatura ${i+1}" loading="lazy" decoding="async"></button>`).join('')}</div><p class="detail-gallery-count"><span id="detailImageCounter">1</span> de ${detailImages.length} fotos</p>`:''}`:'<div class="detail-image">Sin imagen</div>'}</div><div class="detail-info"><div class="tag">${esc(p.brand||p.category)}</div><h2>${esc(p.name)}</h2>${p.model?`<p><b>Modelo:</b> ${esc(p.model)}</p>`:''}${description}${sizeControls}<div class="detail-quantity-control"><label for="detailQuantity">Cantidad</label><div class="detail-quantity-buttons"><button type="button" onclick="changeDetailQuantity(-1)" aria-label="Disminuir cantidad" ${available<=1?'disabled':''}>−</button><input id="detailQuantity" type="number" min="1" max="${available}" value="1" onchange="onDetailQuantityChange(this.value)"><button type="button" onclick="changeDetailQuantity(1)" aria-label="Aumentar cantidad" ${available<=1?'disabled':''}>+</button></div></div><div class="detail-price">${offerPriceMarkup(p,"detail-offer-price")}</div><p id="detailAvailability" class="stock-note">${sizes.length?'Elige una talla para agregar al carrito':(available>0?`${available} disponibles`:'Actualmente agotado')}</p><button type="button" id="detailAddBtn" class="btn full" onclick="addFromDetail(event)" ${available<=0?'disabled':''}>Agregar al carrito</button></div>`;
  // En móvil, permite abrir la foto en un visor de pantalla completa sin recortarla.
  let activeDetailImage = 0;
  const detailImageButton=document.querySelector(".detail-image-open");
  const mainDetailImage=document.getElementById("detailMainImage");
  const detailThumbs=[...document.querySelectorAll(".detail-thumbnail")];
  function selectDetailImage(index){
    if(!detailImages.length) return;
    activeDetailImage=(index+detailImages.length)%detailImages.length;
    if(mainDetailImage){mainDetailImage.src=detailImages[activeDetailImage];mainDetailImage.alt=`${p.name} - foto ${activeDetailImage+1}`;}
    detailThumbs.forEach((thumb,i)=>{thumb.classList.toggle("active",i===activeDetailImage);thumb.setAttribute("aria-pressed",i===activeDetailImage?"true":"false");});
    const counter=document.getElementById("detailImageCounter");if(counter)counter.textContent=String(activeDetailImage+1);
  }
  detailThumbs.forEach(thumb=>thumb.addEventListener("click",()=>selectDetailImage(Number(thumb.dataset.detailImageIndex)||0)));
  if(detailImageButton) detailImageButton.addEventListener("click",()=>openProductImage(detailImages,p.name,activeDetailImage));
  // En móvil la descripción se muestra bajo demanda; en escritorio permanece visible.
  const descriptionToggle=document.getElementById("detailDescriptionToggle");
  const descriptionText=document.getElementById("detailDescription");
  if(descriptionToggle && descriptionText){
    descriptionToggle.addEventListener("click",()=>{
      const expanded=descriptionToggle.getAttribute("aria-expanded")==="true";
      descriptionToggle.setAttribute("aria-expanded",expanded?"false":"true");
      descriptionText.classList.toggle("expanded",!expanded);
      descriptionToggle.innerHTML=expanded?'Ver descripción <span aria-hidden="true">＋</span>':'Ocultar descripción <span aria-hidden="true">−</span>';
    });
  }
  // Conectar cada botón con un listener real después de renderizar el modal.
  document.querySelectorAll("#detailSizeButtons .detail-size-button").forEach(button=>{
    button.addEventListener("click",()=>onDetailSizeChange(button.dataset.size));
  });
  lockPageForDetail();
  document.getElementById("detailModal").classList.remove("hidden");
}
window.onDetailSizeChange = onDetailSizeChange;
function onDetailSizeChange(size){
  const p=products.find(x=>String(x.id)===String(detailId));
  if(!p)return;
  const validSize=sizesForProduct(p).find(s=>String(s).toLowerCase()===String(size||'').toLowerCase());
  if(!validSize || sizeStockFor(p.id,validSize)<=0)return;
  detailSelectedSize=validSize;
  detailQuantity=1;
  document.querySelectorAll('#detailSizeButtons .detail-size-button').forEach(button=>{
    const selected=String(button.dataset.size||'').toLowerCase()===String(validSize).toLowerCase();
    button.classList.toggle('selected',selected);
    button.setAttribute('aria-pressed',selected?'true':'false');
  });
  const available=sizeStockFor(p.id,validSize);
  const qty=document.getElementById("detailQuantity");
  if(qty){qty.disabled=false;qty.value="1";qty.max=String(available);}
  document.querySelectorAll('.detail-quantity-buttons button').forEach(button=>{const minus=button.textContent.trim()==="−";button.disabled=available<=1||minus;});
  const stock=document.getElementById("detailSizeStock");
  if(stock)stock.textContent=`${available} disponibles de talla ${validSize}`;
  const note=document.getElementById("detailAvailability");
  if(note)note.textContent=`${available} disponibles de esta talla`;
  const btn=document.getElementById("detailAddBtn");if(btn)btn.disabled=false;
}
function onDetailQuantityChange(value){
  const p=products.find(x=>String(x.id)===String(detailId));if(!p)return;
  const sizes=sizesForProduct(p);
  const available=sizes.length?(detailSelectedSize?sizeStockFor(p.id,detailSelectedSize):sizes.reduce((sum,size)=>sum+sizeStockFor(p.id,size),0)):Math.max(0,Number(p.stock)||0);
  detailQuantity=Math.max(1,Math.min(available||1,parseInt(value,10)||1));
  const input=document.getElementById("detailQuantity");if(input){input.value=String(detailQuantity);input.max=String(available||1);}
  document.querySelectorAll(".detail-quantity-buttons button").forEach(button=>{const minus=button.textContent.trim()==="−";button.disabled=available<=1||(minus&&detailQuantity<=1)||(!minus&&detailQuantity>=available);});
}
function changeDetailQuantity(delta){
  const input=document.getElementById("detailQuantity");if(!input||input.disabled)return;
  onDetailQuantityChange((parseInt(input.value,10)||1)+delta);
}
async function addFromDetail(event){
  if(event){event.preventDefault();event.stopPropagation();}
  const returnScrollY=window.scrollY||window.pageYOffset||0;
  const p=products.find(x=>String(x.id)===String(detailId));if(!p)return;
  if(sizesForProduct(p).length&&!detailSelectedSize)return alert("Primero selecciona la talla que quieres agregar al carrito.");
  onDetailQuantityChange(document.getElementById("detailQuantity")?.value||1);
  await add(p.id,detailSelectedSize,detailQuantity,true);
  // Mantiene al cliente exactamente en el punto del catálogo donde abrió el producto.
  requestAnimationFrame(()=>{window.scrollTo({top:returnScrollY,left:0,behavior:"instant"});});
}

function openProductImage(images,name,startIndex=0){
  const gallery=(Array.isArray(images)?images:[images]).filter(Boolean);
  if(!gallery.length)return;
  let viewer=document.getElementById("productImageViewer");
  if(!viewer){
    viewer=document.createElement("div");
    viewer.id="productImageViewer";
    viewer.className="product-image-viewer hidden";
    viewer.innerHTML='<button type="button" class="product-image-viewer-close" aria-label="Cerrar imagen">×</button><button type="button" class="product-image-viewer-nav prev" aria-label="Foto anterior">‹</button><img class="product-image-viewer-photo" alt=""><button type="button" class="product-image-viewer-nav next" aria-label="Foto siguiente">›</button><div class="product-image-viewer-count" aria-live="polite"></div>';
    document.body.appendChild(viewer);
    viewer.addEventListener("click",event=>{
      if(event.target===viewer||event.target.closest(".product-image-viewer-close"))viewer.classList.add("hidden");
    });
    viewer.querySelector(".prev").addEventListener("click",()=>changeViewerImage(-1));
    viewer.querySelector(".next").addEventListener("click",()=>changeViewerImage(1));
    document.addEventListener("keydown",event=>{
      const active=document.getElementById("productImageViewer");
      if(!active||active.classList.contains("hidden"))return;
      if(event.key==="Escape")active.classList.add("hidden");
      else if(event.key==="ArrowLeft")changeViewerImage(-1);
      else if(event.key==="ArrowRight")changeViewerImage(1);
    });
    // Deslizamiento natural con dedo en celular/tablet y pantallas táctiles
    // de laptop. También permite arrastrar con mouse en equipos de escritorio.
    let swipeStartX=null,swipeStartY=null,swipePointerId=null;
    viewer.addEventListener("pointerdown",event=>{
      if(event.pointerType==="mouse" && event.button!==0)return;
      if(event.target.closest("button"))return;
      swipeStartX=event.clientX;
      swipeStartY=event.clientY;
      swipePointerId=event.pointerId;
    },{passive:true});
    viewer.addEventListener("pointerup",event=>{
      if(swipeStartX===null || event.pointerId!==swipePointerId)return;
      const dx=event.clientX-swipeStartX;
      const dy=event.clientY-swipeStartY;
      swipeStartX=null;swipeStartY=null;swipePointerId=null;
      if(Math.abs(dx)>42 && Math.abs(dx)>Math.abs(dy)*1.2){
        changeViewerImage(dx<0?1:-1);
      }
    },{passive:true});
    const resetViewerSwipe=()=>{swipeStartX=null;swipeStartY=null;swipePointerId=null;};
    viewer.addEventListener("pointercancel",resetViewerSwipe,{passive:true});
    viewer.addEventListener("lostpointercapture",resetViewerSwipe,{passive:true});
  }
  window.productViewerGallery=gallery;
  window.productViewerIndex=Math.max(0,Math.min(gallery.length-1,Number(startIndex)||0));
  window.productViewerName=name||"Imagen del producto";
  updateProductImageViewer();
  viewer.classList.remove("hidden");
}
function changeViewerImage(direction){
  const gallery=window.productViewerGallery||[];
  if(gallery.length<2)return;
  window.productViewerIndex=(window.productViewerIndex+direction+gallery.length)%gallery.length;
  updateProductImageViewer();
}
function updateProductImageViewer(){
  const viewer=document.getElementById("productImageViewer");
  const gallery=window.productViewerGallery||[];
  if(!viewer||!gallery.length)return;
  const index=window.productViewerIndex||0;
  const img=viewer.querySelector(".product-image-viewer-photo");
  img.src=gallery[index];
  img.alt=`${window.productViewerName||"Imagen del producto"} - foto ${index+1}`;
  const counter=viewer.querySelector(".product-image-viewer-count");
  counter.textContent=`${index+1} de ${gallery.length} fotos`;
  viewer.querySelector(".prev").hidden=gallery.length<2;
  viewer.querySelector(".next").hidden=gallery.length<2;
  counter.hidden=gallery.length<2;
}
function closeDetail(){
  document.getElementById("detailModal").classList.add("hidden");
  detailId=null;
  unlockPageAfterDetail();
}


// Navegación fija: mueve el indicador negro según la sección visible,
// tanto en móvil como en escritorio.
function setupSectionNavigation(){
  const nav = document.querySelector('.nav nav[aria-label="Navegación principal"]');
  if(!nav) return;
  const links = [...nav.querySelectorAll('a[href^="#"]')];
  const sections = links
    .map(link => ({link, section: document.getElementById(link.getAttribute('href').slice(1))}))
    .filter(item => item.section);
  if(!sections.length) return;

  const setActive = (id) => {
    sections.forEach(({link, section}) => {
      const active = section.id === id;
      link.classList.toggle('active', active);
      if(active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  };

  // Al tocar una opción, el indicador cambia inmediatamente; el observador
  // lo mantiene sincronizado al desplazarse manualmente por la página.
  links.forEach(link => link.addEventListener('click', () => {
    const id = link.getAttribute('href').slice(1);
    if(sections.some(item => item.section.id === id)) setActive(id);
  }));

  if('IntersectionObserver' in window){
    const observer = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a,b) => b.intersectionRatio - a.intersectionRatio);
      if(visible.length) setActive(visible[0].target.id);
    }, {
      root: null,
      // Se considera la zona visible debajo de la barra fija.
      rootMargin: '-100px 0px -55% 0px',
      threshold: [0, 0.1, 0.25, 0.5, 0.75]
    });
    sections.forEach(({section}) => observer.observe(section));
  } else {
    const update = () => {
      const headerHeight = document.querySelector('.nav')?.getBoundingClientRect().height || 0;
      let current = sections[0].section.id;
      sections.forEach(({section}) => {
        if(section.getBoundingClientRect().top <= headerHeight + 120) current = section.id;
      });
      setActive(current);
    };
    window.addEventListener('scroll', update, {passive:true});
    window.addEventListener('resize', update);
    update();
  }
}

async function startStore(){
  if(!document.getElementById("products"))return;
  trackShopPage();
  window.addEventListener("hashchange",trackShopPage);
  setupSectionNavigation();
  document.getElementById("search").oninput=renderStore;
  // En móvil, la lupa abre el buscador dentro del catálogo; en escritorio
  // se conserva el comportamiento existente del enlace hacia el catálogo.
  const mobileSearchTrigger=document.getElementById("mobileSearchBtn");
  mobileSearchTrigger?.addEventListener("click", event=>{
    if(!window.matchMedia("(max-width: 850px)").matches) return;
    event.preventDefault();
    event.stopPropagation();
    document.body.classList.add("mobile-catalog-open");
    const catalog=document.getElementById("catalogo");
    if(catalog) catalog.scrollIntoView({behavior:"smooth",block:"start"});
    window.setTimeout(()=>{
      const searchInput=document.getElementById("search");
      searchInput?.focus({preventScroll:true});
    },350);
  });
  document.getElementById("catalogSort")?.addEventListener("change",e=>{catalogSort=e.target.value;renderStore();});
  document.getElementById("cartBtn").onclick=openCart;
  // Delegación robusta para abrir detalles desde la tarjeta completa o sus botones.
  // Evita atributos onclick con IDs entrecomillados, que podían romperse al renderizar.
  const bindProductOpen = (container) => {
    if(!container || container.dataset.productOpenBound) return;
    container.dataset.productOpenBound = "true";
    container.addEventListener("click", event => {
      const favoriteButton = event.target.closest("[data-favorite-product]");
      if(favoriteButton && container.contains(favoriteButton)) {
        event.preventDefault(); event.stopPropagation();
        toggleFavorite(favoriteButton.dataset.favoriteProduct);
        return;
      }
      const openButton = event.target.closest("[data-open-product]");
      if(openButton && container.contains(openButton)) {
        event.preventDefault(); event.stopPropagation();
        openDetail(openButton.dataset.openProduct);
        return;
      }
      const card = event.target.closest("[data-product-card]");
      if(card && container.contains(card) && !event.target.closest("button, a, input, select, textarea, label")) {
        openDetail(card.dataset.productId);
      }
    });
    container.addEventListener("keydown", event => {
      const card = event.target.closest("[data-product-card]");
      if(card && container.contains(card) && (event.key === "Enter" || event.key === " ") && !event.target.closest("button, a, input, select, textarea")) {
        event.preventDefault(); openDetail(card.dataset.productId);
      }
    });
  };
  bindProductOpen(document.getElementById("products"));
  bindProductOpen(document.getElementById("offerProducts"));
  // Delegación de eventos: garantiza que los botones del carrito sigan funcionando
  // aunque el contenido se vuelva a dibujar después de cambiar cantidades.
  const cartItemsEl=document.getElementById("cartItems");
  if(cartItemsEl && !cartItemsEl.dataset.actionsBound){
    cartItemsEl.dataset.actionsBound="true";
    cartItemsEl.addEventListener("click", async event=>{
      const button=event.target.closest("button[data-cart-action]");
      if(!button || !cartItemsEl.contains(button)) return;
      event.preventDefault();
      event.stopPropagation();
      const id=button.dataset.productId;
      const size=button.dataset.size||"";
      const action=button.dataset.cartAction;
      if(action==="remove") removeFromCart(id,size);
      else if(action==="decrease") await qty(id,-1,size);
      else if(action==="increase") await qty(id,1,size);
    });
  }
  document.getElementById("favoritesBtn")?.addEventListener("click",openFavorites);
  document.getElementById("favoritesClose")?.addEventListener("click",closeFavorites);
  document.getElementById("close").onclick=closeCart;
  document.getElementById("shade").onclick=()=>{ closeCart(); closeFavorites(); };
  document.getElementById("checkoutStart")?.addEventListener("click",openCheckout);
  document.getElementById("paymentBack")?.addEventListener("click",()=>showCheckoutStep(1));
  document.getElementById("paymentContinue")?.addEventListener("click",showConfirmation);
  document.getElementById("confirmBack")?.addEventListener("click",()=>showCheckoutStep(2));
  document.getElementById("send").onclick=sendOrder;
  document.getElementById("detailClose").onclick=closeDetail;
  document.getElementById("detailModal").addEventListener("click",e=>{if(e.target.id==="detailModal")closeDetail();});
  document.querySelector('[data-category="Todos"]')?.addEventListener("click",chooseAll);
  document.getElementById("catalogAllBtn")?.addEventListener("click",chooseAll);

  // Delegación adicional: el enlace "Ver todo →" del encabezado del catálogo
  // no siempre tiene el mismo ID/clase en las versiones de escritorio y móvil.
  document.addEventListener("click", event => {
    const trigger = event.target.closest("a, button, [role=\"button\"]");
    if(!trigger) return;
    const label = String(trigger.innerText || trigger.getAttribute("aria-label") || "")
      .replace(/[→➜➝＋]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    const inCatalogHeader = !!trigger.closest("#catalogo .catalog-header, #catalogo .catalog-heading, #catalogo .catalog-top, #catalogo .section-intro, #catalogo .catalog-title-wrap");
    const catalogLink = trigger.matches('a[href="#catalogo"]') || trigger.matches('[data-reset-catalog]');
    const isViewAll = /^(ver todo|ver todo el catálogo|ver todos|ver todos los productos|ver catálogo completo|todos los productos)$/.test(label);
    if(catalogLink || (inCatalogHeader && isViewAll)){
      event.preventDefault();
      chooseAll();
    }
  });
  // Los botones de la portada despliegan el resto sin salir de la página.
  const allCategoriesBtn=document.querySelector('[data-view-all-categories]');
  allCategoriesBtn?.addEventListener("click",()=>{
    const wrap=document.getElementById("cats");
    if(!wrap) return;
    const expanded=!wrap.classList.contains("is-expanded");
    wrap.classList.toggle("is-expanded", expanded);
    allCategoriesBtn.setAttribute("aria-expanded",String(expanded));
    allCategoriesBtn.innerHTML=expanded?'Ver menos <span>−</span>':'Ver todas <span>＋</span>';
  });
  const allBrandsBtn=document.querySelector('[data-view-all-brands]');
  allBrandsBtn?.addEventListener("click",()=>{
    const wrap=document.getElementById("featuredBrands");
    if(!wrap) return;
    const expanded=wrap.classList.toggle("is-expanded");
    allBrandsBtn.setAttribute("aria-expanded",String(expanded));
    allBrandsBtn.innerHTML=expanded?'Ver menos <span>−</span>':'Ver todas <span>＋</span>'; 
  });
  // Cualquier enlace que lleve al Catálogo debe mostrar nuevamente TODO el catálogo,
  // limpiando la categoría, marca, talla y búsqueda que estuvieran seleccionadas.
  document.querySelectorAll('a[href="#catalogo"]').forEach(link=>{
    link.addEventListener("click",e=>{
      e.preventDefault();
      chooseAll();
    });
  });
  document.getElementById("products").innerHTML='<p class="empty">Cargando productos...</p>';
  await loadProducts();
  await refreshSizeInventory();
  await loadCategoryBrandRules();
  renderFavorites();
  await loadVisualCatalogConfig();
  renderStore();
}
startStore();
