// Runs after `astro build` and works on dist/ only. Source images are never changed.
//
// Netlify bills bandwidth (20 credits per GB) and requests, so pages should send
// the size an image is shown at, and only when it is about to be seen:
//  - <img src="/images/..."> gets WebP versions at several widths, its dimensions, and lazy loading
//  - grid tiles (<img class="ph">) get small versions that cover the tile
//  - the home page tiles (--ph / --ph-m backgrounds) get one desktop and one phone version
// File names contain a hash of the source image, so they can be cached for a year
// (see netlify.toml) and change by themselves when an image is replaced.
// The originals stay at /images/... for social share previews and old links.
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DIST = 'dist';
const OUT = '_img';
const CACHE = 'node_modules/.cache/hybart-img';
const VERSION = '1'; // change to regenerate everything
const WIDTHS = [480, 800, 1200, 1600];
const TILE_WIDTHS = [400, 700, 1000];
const TILE_RATIO = 4 / 3;

await fs.mkdir(path.join(DIST, OUT), { recursive: true });
await fs.mkdir(CACHE, { recursive: true });

const sources = new Map();
function source(url) {
  if (!sources.has(url)) sources.set(url, (async () => {
    let buf;
    try { buf = await fs.readFile(path.join(DIST, decodeURIComponent(url))); } catch { return null; }
    const m = await sharp(buf).metadata();
    const turned = (m.orientation ?? 1) >= 5;
    return {
      buf, format: m.format,
      w: turned ? m.height : m.width,
      h: turned ? m.width : m.height,
      hash: createHash('sha256').update(VERSION).update(buf).digest('hex').slice(0, 10),
      name: path.parse(decodeURIComponent(url)).name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    };
  })());
  return sources.get(url);
}

const made = new Map();
function variant(s, width) {
  const w = Math.min(Math.round(width), s.w);
  const file = `${s.name}-${w}-${s.hash}.webp`;
  if (!made.has(file)) made.set(file, (async () => {
    const cached = path.join(CACHE, file);
    let data;
    try { data = await fs.readFile(cached); } catch {
      data = await sharp(s.buf)
        .rotate()
        .resize({ width: w, withoutEnlargement: true })
        // PNGs here are charts and drawings: keep their edges clean
        .webp(s.format === 'png' ? { quality: 90, smartSubsample: true } : { quality: 82, smartSubsample: true })
        .toBuffer();
      await fs.writeFile(cached, data);
    }
    await fs.writeFile(path.join(DIST, OUT, file), data);
    return data.length;
  })());
  return made.get(file).then(() => `/${OUT}/${file}`);
}

const srcset = async (s, widths) => {
  const ws = [...new Set(widths.filter((w) => w < s.w).concat(Math.min(s.w, Math.max(...widths))))];
  return Promise.all(ws.map(async (w) => ({ w, url: await variant(s, w) })));
};

// How wide images are shown, by page type. Never wider than the original.
function shownWidth(page, html) {
  const column = 'min(100vw - 80px, 720px)';
  const margin = `max(45vw, 100vw - 700px, ${column})`;
  if (page.startsWith('/blog/')) return margin;
  if (page.startsWith('/art/')) {
    const mode = html.match(/data-mode="(\w+)"/)?.[1];
    return mode === 'blog' ? margin : mode === 'cols' ? `max(65vw, ${column})` : '720px';
  }
  if (page.startsWith('/music/')) return `max(65vw, ${column})`;
  if (page.startsWith('/consulting/')) return '45vw';
  return '720px';
}

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const drop = (tag, ...names) => names.reduce((t, n) => t.replace(new RegExp(`\\s${n}="[^"]*"`), ''), tag);
const add = (tag, attrs) =>
  tag.replace(/\s*\/?>$/, '') + Object.entries(attrs).map(([k, v]) => ` ${k}="${v}"`).join('') + '>';

async function rewriteImg(tag, { page, html, offset, first }) {
  const src = attr(tag, 'src');
  if (!src?.startsWith('/images/')) // hosted elsewhere: only hold it back until it is needed
    return attr(tag, 'loading') ? tag : add(tag, { loading: 'lazy' });
  const s = await source(src);
  if (!s) { console.warn(`  missing image ${src} on ${page}`); return tag; }

  if (/\bph\b/.test(attr(tag, 'class') ?? '')) {
    // the image covers a 4:3 tile, so a wide one is drawn wider than the tile
    const k = Math.max(1, s.w / s.h / TILE_RATIO);
    const set = await srcset(s, TILE_WIDTHS.map((w) => Math.round(w * k)));
    const sizes = (attr(tag, 'sizes') ?? '100vw').replace(/(\d+)vw/g, (_, n) => `${Math.round(n * k)}vw`);
    return add(drop(tag, 'src', 'sizes', 'loading'), {
      src: set[Math.min(1, set.length - 1)].url,
      srcset: set.map((v) => `${v.url} ${v.w}w`).join(', '),
      sizes, loading: 'lazy', decoding: 'async',
    });
  }

  // blog chapter ornaments are shown 96px wide
  if (page.startsWith('/blog/') && /rosette/i.test(src)) {
    return add(drop(tag, 'src'), {
      src: await variant(s, 288), width: s.w, height: s.h, loading: 'lazy', decoding: 'async',
    });
  }

  const lead = /<figure class="lead"[^>]*>\s*(?:<a [^>]*>)?$/.test(html.slice(Math.max(0, offset - 600), offset));
  const top = lead || (first && /^\/(about|consulting\/)/.test(page));
  const set = await srcset(s, WIDTHS);
  const wide = lead ? '960px' : shownWidth(page, html);
  const style = attr(tag, 'style');
  return add(drop(tag, 'src', 'style', 'width', 'height', 'loading'), {
    src: set[set.length - 1].url,
    srcset: set.map((v) => `${v.url} ${v.w}w`).join(', '),
    sizes: `(max-width: 860px) min(100vw, ${s.w}px), min(${wide}, ${s.w}px)`,
    width: s.w, height: s.h,
    style: `${style ? `${style.replace(/;?\s*$/, '')};` : ''}--w:${s.w}px;--ar:${(s.w / s.h).toFixed(4)}`,
    'data-full': await variant(s, 2000), // what the lightbox opens
    ...(top ? {} : { loading: 'lazy' }),
    decoding: 'async',
  });
}

async function replaceAsync(str, re, fn) {
  const hits = [...str.matchAll(re)];
  const out = await Promise.all(hits.map(fn));
  let i = 0;
  return str.replace(re, () => out[i++]);
}

const pages = (await fs.readdir(DIST, { recursive: true })).filter((f) => f.endsWith('.html'));
for (const file of pages) {
  const p = path.join(DIST, file);
  const html = await fs.readFile(p, 'utf8');
  const page = `/${file.replace(/\.html$/, '')}`;
  let out = await replaceAsync(html, /<img\b[^>]*>/g, (m, i) =>
    rewriteImg(m[0], { page, html, offset: m.index, first: i === 0 }));
  out = await replaceAsync(out, /(--ph(?:-m)?):url\((?:'|&#39;)(\/images\/[^'&)]+)(?:'|&#39;)\)/g, async (m) => {
    const s = await source(m[2]);
    if (!s) return m[0];
    const [cw, ch] = m[1] === '--ph' ? [1600, 1000] : [1000, 750];
    return `${m[1]}:url('${await variant(s, Math.max(cw, (ch * s.w) / s.h))}')`;
  });
  if (out !== html) await fs.writeFile(p, out);
}
const sizes = await Promise.all(made.values());
console.log(`images: ${sizes.length} versions, ${(sizes.reduce((a, b) => a + b, 0) / 1e6).toFixed(0)} MB, from ${sources.size} originals`);
