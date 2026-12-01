// Run settings taken from the first page's URL and kept for the tab, so every
// page in a run shares them:
//   ?seed=    the product order seed
//   ?catalog= the catalog version (default v1; v3 turns on the v3 shop features)
import { getCatalog } from './catalogs.js';

const cache = {};

const runParam = name => {
  if (name in cache) {
    return cache[name];
  }
  const key = `experiment-shop:${name}`;
  const fromUrl = new URLSearchParams(window.location.search).get(name);
  try {
    if (fromUrl !== null) {
      window.sessionStorage.setItem(key, fromUrl);
    }
    cache[name] = fromUrl ?? window.sessionStorage.getItem(key);
  } catch (error) {
    cache[name] = fromUrl;
  }
  return cache[name];
};

export const getRunSeed = () => runParam('seed');

export const getRunCatalog = () => getCatalog(runParam('catalog'));
