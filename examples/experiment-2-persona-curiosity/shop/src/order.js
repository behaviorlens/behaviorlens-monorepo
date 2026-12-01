// Listing order and search, shared by the shop and the Node tests.
import { CATEGORIES, PRODUCTS } from './catalog.js';

// mulberry32: a small seeded PRNG, so a run's product order can be reproduced.
export const createRandom = seed => {
  let state = (Number(seed) >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Fisher-Yates shuffle of the whole catalog. Every listing (category, search,
// all products) keeps this relative order, so one seed fixes the run's order.
// `catalog` defaults to v1 (CATEGORIES/PRODUCTS from catalog.js).
export const orderedProducts = (seed, catalog = { CATEGORIES, PRODUCTS }) => {
  const products = [...catalog.PRODUCTS];
  if (seed === null || seed === undefined || seed === '') {
    return products;
  }
  const random = createRandom(seed);
  for (let i = products.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [products[i], products[j]] = [products[j], products[i]];
  }
  return products;
};

const STOP_WORDS = new Set(['a', 'an', 'and', 'for', 'the', 'of', 'with', 'to', 'in', 'on', 'that', 'is', 'are', 'my', 'i']);

export const tokenize = text => String(text || '')
  .toLowerCase()
  .split(/[^a-z0-9]+/)
  .filter(word => word && !STOP_WORDS.has(word));

// Light stemming so "runs", "running" and "runner" all match "run".
const stem = word => {
  if (word.length < 4) {
    return word;
  }
  return word
    .replace(/(ing|ers|er|s)$/, '')
    .replace(/([b-df-hj-np-tv-z])\1$/, '$1') || word;
};

// Word-based relevance: a product scores one point per query word found in its
// visible text (name, description, category). Hidden specifications are not
// searchable, so search cannot reveal them.
export const searchProducts = (query, seed, catalog = { CATEGORIES, PRODUCTS }) => {
  const words = [...new Set(tokenize(query).map(stem))];
  if (words.length === 0) {
    return [];
  }
  return orderedProducts(seed, catalog)
    .map((product, index) => {
      const category = catalog.CATEGORIES.find(item => item.id === product.category);
      const haystack = new Set(tokenize(`${product.name} ${product.description} ${category?.name || ''} headphones`).map(stem));
      const score = words.filter(word => haystack.has(word)).length;
      return { product, score, index };
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(item => item.product);
};
