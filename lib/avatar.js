/*
 * Personagens dos jogadores, gerados com DiceBear (https://www.dicebear.com).
 * Estilo "Adventurer" de Lisa Wischofsky, licença CC BY 4.0.
 * Um personagem é um objeto simples com as escolhas de cada parte; o SVG é gerado sob demanda.
 */
let createAvatar = null;
let style = null;

/* Partes editáveis: chave curta usada na URL -> opção do DiceBear. */
const PARTS = {
  bg: { label: 'Fundo' },
  s: { label: 'Pele', opt: 'skinColor', color: true },
  h: { label: 'Cabelo', opt: 'hair', none: true },
  hc: { label: 'Cor do cabelo', opt: 'hairColor', color: true },
  e: { label: 'Olhos', opt: 'eyes' },
  b: { label: 'Sobrancelhas', opt: 'eyebrows' },
  m: { label: 'Boca', opt: 'mouth' },
  g: { label: 'Óculos', opt: 'glasses', none: true },
  r: { label: 'Brincos', opt: 'earrings', none: true },
  f: { label: 'Detalhe', opt: 'features', none: true }
};

const BACKGROUNDS = ['f2b134', '0e9f8e', 'e2574c', '7b5cd6', '2f8fd8', 'd6538f', '6cc551', 'ff8a3d', '35c2d1', 'a77bf3'];

let OPTIONS = null; // { chave: [valores] }

const ready = (async () => {
  ({ createAvatar } = await import('@dicebear/core'));
  ({ adventurer: style } = await import('@dicebear/collection'));
  const props = style.schema.properties;
  OPTIONS = { bg: BACKGROUNDS };
  for (const [key, part] of Object.entries(PARTS)) {
    if (!part.opt) continue;
    const p = props[part.opt];
    const list = (p.items && p.items.enum) || p.default || [];
    const sorted = [...list].sort((a, b) => String(a).localeCompare(String(b), 'en', { numeric: true }));
    OPTIONS[key] = part.none ? [''].concat(sorted) : sorted;
  }
})();

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function random() {
  const a = {};
  for (const key of Object.keys(PARTS)) {
    const list = OPTIONS[key];
    if (key === 'g' || key === 'r' || key === 'f') a[key] = Math.random() < 0.2 ? pick(list.slice(1)) : '';
    else if (key === 'h') a[key] = pick(list.slice(1));
    else a[key] = pick(list);
  }
  return a;
}

/* Aceita só valores conhecidos; o que faltar é sorteado. */
function sanitize(input) {
  const base = random();
  if (!input || typeof input !== 'object') return base;
  const out = {};
  for (const key of Object.keys(PARTS)) {
    const v = input[key] == null ? undefined : String(input[key]);
    out[key] = v !== undefined && OPTIONS[key].includes(v) ? v : base[key];
  }
  return out;
}

const cache = new Map();
function svg(a) {
  const key = Object.keys(PARTS).map((k) => a[k]).join('|');
  let out = cache.get(key);
  if (out) return out;
  const opts = { seed: 'mana', radius: 50, backgroundColor: [a.bg], hairProbability: a.h ? 100 : 0 };
  for (const [k, part] of Object.entries(PARTS)) {
    if (!part.opt) continue;
    if (a[k]) opts[part.opt] = [a[k]];
  }
  opts.glassesProbability = a.g ? 100 : 0;
  opts.earringsProbability = a.r ? 100 : 0;
  opts.featuresProbability = a.f ? 100 : 0;
  out = createAvatar(style, opts).toString();
  if (cache.size > 5000) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}

function partsInfo() {
  return Object.entries(PARTS).map(([key, p]) => ({ key, label: p.label, color: !!p.color || key === 'bg', values: OPTIONS[key] }));
}

module.exports = { ready, random, sanitize, svg, partsInfo, KEYS: Object.keys(PARTS) };
