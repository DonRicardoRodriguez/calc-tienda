// Revisa los precios públicos de artelec.cr y guarda lo que cambió.
// Corre solo cada hora en GitHub Actions. No usa claves ni IA.
import fs from 'fs';
const BASE = process.env.WEB_BASE || 'https://www.artelec.cr';
const F_PRE = 'precios_web.json', F_CAM = 'cambios_web.json';
const H = { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36' };

async function pagina(n) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${BASE}/wp-json/wc/store/v1/products?per_page=100&page=${n}`, { headers: H });
      if (r.status === 400 && n > 1) return { lista: [], paginas: n - 1 };
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return { lista: await r.json(), paginas: +r.headers.get('x-wp-totalpages') || 0 };
    } catch (e) { if (i === 2) throw e; await new Promise(s => setTimeout(s, 3000 * (i + 1))); }
  }
}
const num = v => { const x = parseInt(String(v == null ? '' : v).replace(/\D/g, ''), 10); return isFinite(x) ? x : 0; };

const items = {};
let n = 1, total = 1;
while (n <= total) {
  const { lista, paginas } = await pagina(n);
  if (paginas) total = paginas;
  for (const p of lista) {
    const sku = String(p.sku || '').trim();
    if (!sku) continue;
    const pr = p.prices || {};
    items[sku] = { n: String(p.name || '').trim(), p: num(pr.price), r: num(pr.regular_price), o: p.on_sale ? 1 : 0, e: p.is_in_stock === false ? 0 : 1 };
  }
  if (!lista.length || lista.length < 100) break;
  n++;
}
const cant = Object.keys(items).length;
console.log('Productos leídos:', cant);

let prev = null;
try { prev = JSON.parse(fs.readFileSync(F_PRE, 'utf8')); } catch (_) {}
if (cant < 20) { console.error('Muy pocos productos; se cancela para no borrar nada.'); process.exit(1); }
if (prev && cant < Object.keys(prev.items).length * 0.5) { console.error('La lectura trajo menos de la mitad de lo anterior; se cancela.'); process.exit(1); }

const ahora = new Date().toISOString();
const cam = [];
if (prev) {
  for (const [sku, a] of Object.entries(items)) {
    const b = prev.items[sku];
    if (!b) { cam.push({ t: ahora, c: sku, n: a.n, k: 'nuevo', a: 0, d: a.p }); continue; }
    if (a.p !== b.p) cam.push({ t: ahora, c: sku, n: a.n, k: a.p > b.p ? 'sube' : 'baja', a: b.p, d: a.p });
    else if (a.o !== b.o) cam.push({ t: ahora, c: sku, n: a.n, k: a.o ? 'promo' : 'finpromo', a: b.p, d: a.p });
    if (a.e !== b.e) cam.push({ t: ahora, c: sku, n: a.n, k: a.e ? 'hay' : 'agotado', a: b.p, d: a.p });
  }
  for (const [sku, b] of Object.entries(prev.items)) if (!items[sku]) cam.push({ t: ahora, c: sku, n: b.n, k: 'quitado', a: b.p, d: 0 });
}
if (prev && !cam.length) { console.log('Sin cambios.'); process.exit(0); }

fs.writeFileSync(F_PRE, JSON.stringify({ t: ahora, items }));
let hist = [];
try { hist = JSON.parse(fs.readFileSync(F_CAM, 'utf8')); } catch (_) {}
const limite = Date.now() - 45 * 864e5;
hist = cam.concat(hist).filter(x => Date.parse(x.t) > limite).slice(0, 1500);
fs.writeFileSync(F_CAM, JSON.stringify(hist));
console.log('Cambios:', cam.length);
