// Catalog versions. The shop picks one per run (?catalog= on the first page,
// default v1); the Node scripts pick one from the run's settings. v1 is the
// catalog v1 and v2 of the experiment ran on, unchanged.
import * as v1 from './catalog.js';
import * as v3 from './catalog-v3.js';

export const CATALOGS = {
  v1: {
    id: 'v1',
    CATEGORIES: v1.CATEGORIES,
    PRODUCTS: v1.PRODUCTS,
    SPEC_LABELS: v1.SPEC_LABELS,
    // Water resistance and ambient awareness live in "Full specifications".
    features: {
      requirementsOnPage: false, cardAddToCart: false, terms: false, reviews: false, compare: false
    }
  },
  v3: {
    id: 'v3',
    CATEGORIES: v3.CATEGORIES,
    PRODUCTS: v3.PRODUCTS,
    SPEC_LABELS: v3.SPEC_LABELS,
    features: {
      requirementsOnPage: true, cardAddToCart: true, terms: true, reviews: true, compare: true
    }
  }
};

export const getCatalog = version => CATALOGS[version] || CATALOGS.v1;

export const findProduct = (version, id) => getCatalog(version).PRODUCTS.find(product => product.id === id) || null;

// Water resistance and ambient awareness of a product, whichever catalog it is from.
export const requirementTexts = product => ({
  waterResistance: product.waterResistance ?? product.specs?.waterResistance,
  ambientAwareness: product.ambientAwareness ?? product.specs?.ambientAwareness
});
