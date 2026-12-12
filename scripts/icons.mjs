// Genera las imágenes base del ícono de Durgo (sin dependencias). Uso: node scripts/icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const inRR = (x, y, X, Y, W, H, R) => { if (x < X || y < Y || x > X + W || y > Y + H) return false; const cx = Math.min(Math.max(x, X + R), X + W - R), cy = Math.min(Math.max(y, Y + R), Y + H - R); return (x - cx) ** 2 + (y - cy) ** 2 <= R * R; };
const ring = (x, y, X, Y, W, H, R, s) => inRR(x, y, X - s / 2, Y - s / 2, W + s, H + s, R + s / 2) && !inRR(x, y, X + s / 2, Y + s / 2, W - s, H - s, Math.max(R - s / 2, 0));

const BG = [55, 53, 47, 255], WHITE = [255, 255, 255, 255], GREY = [155, 154, 151, 255], NONE = [0, 0, 0, 0];

/** Dibujo en espacio 64×64. `bg` = color de fondo; `mono` = todo blanco (ícono de notificación). */
function mark(x, y, bg, mono) {
  let c = bg;
  if (ring(x, y, 14, 16, 32, 21, 4, 3)) c = mono ? WHITE : GREY;
  if (inRR(x, y, 16.5, 22.5, 35, 24, 5.5)) c = bg; // separa la tarjeta de atrás
  if (ring(x, y, 18, 24, 32, 21, 4, 3) || (x >= 18 && x <= 50 && y >= 29.5 && y <= 32.5) || inRR(x, y, 38, 37, 7, 3, 1.5)) c = WHITE;
  return c;
}

function png(file, w, h, paint) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  const ss = 3;
  for (let py = 0; py < h; py++) {
    raw[py * (w * 4 + 1)] = 0;
    for (let px = 0; px < w; px++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const c = paint(px + (sx + 0.5) / ss, py + (sy + 0.5) / ss);
          acc[0] += c[0] * c[3]; acc[1] += c[1] * c[3]; acc[2] += c[2] * c[3]; acc[3] += c[3];
        }
      const o = py * (w * 4 + 1) + 1 + px * 4;
      const a = acc[3];
      raw[o] = a ? acc[0] / a : 0; raw[o + 1] = a ? acc[1] / a : 0; raw[o + 2] = a ? acc[2] / a : 0; raw[o + 3] = a / (ss * ss);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

/** El dibujo ocupa `scale` del lienzo, centrado. */
const centered = (size, scale, bg, mono = false) => (x, y) => {
  const off = (size * (1 - scale)) / 2;
  const u = ((x - off) / (size * scale)) * 64, v = ((y - off) / (size * scale)) * 64;
  return u < 0 || v < 0 || u > 64 || v > 64 ? bg : mark(u, v, bg, mono);
};

mkdirSync('assets', { recursive: true });
png('assets/icon-only.png', 1024, 1024, centered(1024, 1, BG));
png('assets/icon-foreground.png', 1024, 1024, centered(1024, 0.62, NONE));
png('assets/icon-background.png', 1024, 1024, () => BG);
// Pantalla de inicio: fondo blanco de Argumeter con el ícono redondeado al centro.
png('assets/splash.png', 1280, 1280, (x, y) => {
  const s = 220, o = (1280 - s) / 2;
  if (!inRR(x, y, o, o, s, s, 48)) return WHITE;
  return mark(((x - o) / s) * 64, ((y - o) / s) * 64, BG, false);
});
// Ícono de notificación de Android: silueta blanca sobre transparente, por densidad.
for (const [dir, px] of [['mdpi', 24], ['hdpi', 36], ['xhdpi', 48], ['xxhdpi', 72], ['xxxhdpi', 96]]) {
  const out = `android/app/src/main/res/drawable-${dir}`;
  mkdirSync(out, { recursive: true });
  png(`${out}/ic_stat_durgo.png`, px, px, centered(px, 1.3, NONE, true));
}
console.log('íconos listos');
