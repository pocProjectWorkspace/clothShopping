import { discountPercent, markets } from '@kapda/catalog';
import type { MarketCode } from '@kapda/catalog';

import type { SearchDocument } from './search-document';
import type { SearchParams, SearchSort } from './search-query';

/** Small deterministic PRNG (mulberry32) so a benchmark run is repeatable. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATEGORIES = [
  ['kurtis', 'Kurtis', ['kurta', 'kurti', 'anarkali', 'kurta set', 'straight kurti']],
  ['sarees', 'Sarees', ['saree', 'silk saree', 'cotton saree', 'saree with blouse']],
  ['dresses', 'Dresses', ['dress', 'maxi dress', 'wrap dress', 'shirt dress']],
  ['abayas', 'Abayas', ['abaya', 'open abaya', 'embroidered abaya', 'kaftan']],
  ['kanduras', 'Kanduras', ['kandura', 'thobe', 'classic kandura']],
  ['tshirts', 'T-shirts', ['t-shirt', 'tee', 'polo', 'graphic tee']],
  ['jeans', 'Jeans', ['jeans', 'slim jeans', 'denim', 'wide-leg jeans']],
  ['hoodies', 'Hoodies', ['hoodie', 'zip hoodie', 'sweatshirt']],
  ['co-ord-sets', 'Co-ord sets', ['co-ord set', 'coord', 'lounge set']],
  ['kids', 'Kids', ['kids kurta', 'kids frock', 'pyjama set', 'kids tee']],
  ['jackets', 'Jackets', ['jacket', 'bomber jacket', 'denim jacket']],
  ['palazzos', 'Palazzos', ['palazzo', 'palazzo pants', 'wide trousers']],
] as const;

const COLOURS = [
  'Mustard',
  'Indigo',
  'Beige',
  'Black',
  'White',
  'Teal',
  'Maroon',
  'Olive',
  'Pink',
  'Navy',
  'Rust',
  'Grey',
  'Emerald',
  'Ivory',
  'Lavender',
  'Coral',
];
const FABRICS = [
  'Cotton',
  'Linen',
  'Silk blend',
  'Georgette',
  'Chiffon',
  'Rayon',
  'Denim',
  'Fleece',
  'Crepe',
  'Nida',
];
const PATTERNS = [
  'embroidered',
  'block print',
  'solid',
  'striped',
  'floral',
  'chikankari',
  'printed',
  'self-design',
];
const FITS = ['Straight', 'Flared', 'Relaxed', 'Slim', 'Regular', 'A-line'];
const SIZES_TOPS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const SIZES_LEN = ['52', '54', '56', '58', '60'];
const SIZES_FREE = ['Free size'];

function pick<T>(r: () => number, list: readonly T[]): T {
  return list[Math.floor(r() * list.length)]!;
}

function uuidLike(r: () => number): string {
  const hex = () => Math.floor(r() * 16).toString(16);
  const seg = (n: number) => Array.from({ length: n }, hex).join('');
  return `${seg(8)}-${seg(4)}-4${seg(3)}-a${seg(3)}-${seg(12)}`;
}

/** `n` believable products for a market, from a seed. Prices in that market's minor units. */
export function syntheticDocuments(n: number, market: MarketCode, seed: number): SearchDocument[] {
  const r = rng(seed);
  const currency = markets[market].currency;
  const unit = currency === 'INR' ? 100 : 100;
  const docs: SearchDocument[] = [];
  for (let i = 0; i < n; i++) {
    const [categorySlug, categoryName, nouns] = pick(r, CATEGORIES);
    const colour = pick(r, COLOURS);
    const fabric = pick(r, FABRICS);
    const pattern = pick(r, PATTERNS);
    const fit = pick(r, FITS);
    const noun = pick(r, nouns);
    const title = `${colour} ${pattern} ${fabric.toLowerCase()} ${noun}`;
    const sizes =
      categorySlug === 'sarees' ? SIZES_FREE : categorySlug === 'kanduras' ? SIZES_LEN : SIZES_TOPS;
    const base = Math.round((currency === 'INR' ? 399 + r() * 4600 : 39 + r() * 460) * unit);
    const mrp = Math.round(base * (1 + r() * 0.6));
    const rating = Math.round((1 + r() * 4) * 10) / 10;
    const ratingCount = Math.floor(r() * 3000);
    const id = uuidLike(r);
    const description = `${title}. ${fit} fit in ${fabric.toLowerCase()}, made for everyday wear.`;
    docs.push({
      id,
      slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${i}`,
      title,
      categorySlug,
      categoryName,
      colour,
      fabric,
      sizes: [...sizes],
      attributes: { colour, fabric, fit, pattern },
      price: { amount: base, mrp, currency, discountPercent: discountPercent(base, mrp) },
      rating,
      ratingCount,
      inStock: r() > 0.1,
      image: { src: `/demo/bench-${i % 24}.svg`, alt: title },
      mediaCount: 1,
      text: [title, categoryName, colour, fabric, fit, pattern, description].join(' '),
      suggest: title,
      popularity: ratingCount,
      createdAt: new Date(Date.UTC(2026, 0, 1) + Math.floor(r() * 300) * 86400000).toISOString(),
    });
  }
  return docs;
}

const WORDS = [
  'kurta',
  'kurti',
  'saree',
  'sari',
  'abaya',
  'kandura',
  'thobe',
  'dress',
  'jeans',
  'denim',
  'hoodie',
  'tee',
  'tshirt',
  'palazzo',
  'anarkali',
  'cotton',
  'silk',
  'linen',
  'embroidered',
  'black',
  'white',
  'mustard',
  'indigo',
  'floral',
  'co-ord',
  'jacket',
  'kids',
  'pyjama',
];
const SORTS: SearchSort[] = ['popular', 'price_asc', 'price_desc', 'discount', 'rating', 'new'];

function typo(word: string, r: () => number): string {
  if (word.length < 4) return word;
  const i = 1 + Math.floor(r() * (word.length - 2));
  return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
}

/** A repeatable mix of what shoppers do: words, typos, two-word queries, filters, sorts, paging. */
export function benchQueries(n: number, seed: number): SearchParams[] {
  const r = rng(seed);
  const out: SearchParams[] = [];
  for (let i = 0; i < n; i++) {
    const kind = i % 6;
    const params: SearchParams = { page: 1 + Math.floor(r() * 3), pageSize: 24 };
    if (kind === 0) params.q = pick(r, WORDS);
    if (kind === 1) params.q = typo(pick(r, WORDS), r);
    if (kind === 2) params.q = `${pick(r, COLOURS).toLowerCase()} ${pick(r, WORDS)}`;
    if (kind === 3) {
      params.category = pick(r, CATEGORIES)[0];
      params.sizes = [pick(r, SIZES_TOPS)];
      params.sort = pick(r, SORTS);
    }
    if (kind === 4) {
      params.q = pick(r, WORDS);
      params.colour = pick(r, COLOURS);
      params.priceMin = 50000;
      params.priceMax = 250000;
    }
    if (kind === 5) {
      params.category = pick(r, CATEGORIES)[0];
      params.fabric = pick(r, FABRICS);
      params.ratingMin = 3 + Math.floor(r() * 2);
      params.sort = pick(r, SORTS);
    }
    out.push(params);
  }
  return out;
}
