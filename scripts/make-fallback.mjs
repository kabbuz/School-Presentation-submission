// Generates site/assets/img/network.svg: the static network shown when the
// animated canvas is unavailable (no JavaScript or no Canvas support).
// Usage: node scripts/make-fallback.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

const W = 1000, H = 800, F = 1100, N = 180;
const pts = [];
for (let i = 0; i < N; i++) {
  const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  const r = rnd() < 0.74 ? 0.9 + rnd() * 0.16 : 0.22 + Math.pow(rnd(), 0.7) * 0.62;
  let x = s * Math.cos(th) * r * 450, y = u * r * 340, z = s * Math.sin(th) * r * 450;
  const t = 0.28, y2 = y * Math.cos(t) - z * Math.sin(t), z2 = y * Math.sin(t) + z * Math.cos(t) + 80;
  const p = F / (F + z2);
  pts.push({ x: W / 2 + x * p, y: H / 2 + y2 * p, p, a: Math.max(0.15, Math.min(1, 1.3 - (z2 + 200) / 1500)), wx: x, wy: y, wz: z });
}
const edges = new Set();
pts.forEach((a, i) => {
  pts.map((b, j) => [j, (a.wx - b.wx) ** 2 + (a.wy - b.wy) ** 2 + (a.wz - b.wz) ** 2])
    .filter(([j, d]) => j !== i && d < 230 * 230)
    .sort((m, n) => m[1] - n[1]).slice(0, 3)
    .forEach(([j]) => edges.add(i < j ? `${i}-${j}` : `${j}-${i}`));
});
const f = (n) => n.toFixed(1);
let lines = '', dots = '';
for (const e of edges) {
  const [i, j] = e.split('-').map(Number), a = pts[i], b = pts[j];
  lines += `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke-opacity="${((a.a + b.a) * 0.16).toFixed(2)}"/>`;
}
for (const p of pts) {
  dots += `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(9 * p.p)}" fill="url(#g)" opacity="${p.a.toFixed(2)}"/>`;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><defs><radialGradient id="g"><stop offset="0" stop-color="#e1ffee"/><stop offset=".25" stop-color="#00d682" stop-opacity=".7"/><stop offset="1" stop-color="#00c878" stop-opacity="0"/></radialGradient></defs><g stroke="#00c878" stroke-width="1">${lines}</g>${dots}</svg>\n`;
const out = fileURLToPath(new URL('../site/assets/img/network.svg', import.meta.url));
writeFileSync(out, svg);
console.log(`wrote ${out} (${svg.length} bytes, ${edges.size} edges)`);
