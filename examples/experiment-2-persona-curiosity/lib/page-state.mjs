// Reads the experiment shop's current page into a structured state (through
// its data-testid hooks), extracts the decision-relevant facts it shows, and
// renders it as the text the agent sees.
import { formatPrice } from '../shop/src/catalog.js';

export const FACTS = ['price', 'battery', 'water_resistance', 'ambient_awareness'];

const READY_SELECTOR = [
  'catalog-heading', 'product-detail', 'comparison', 'home', 'order-confirmation', 'cart-empty', 'cart-items', 'checkout-items', 'not-found'
].map(id => `[data-testid="${id}"]`).join(', ');

export const waitForPage = async page => {
  await page.waitForSelector(READY_SELECTOR, { timeout: 15000 });
};

export const readPageState = async page => {
  await waitForPage(page);
  return page.evaluate(() => {
    const q = (id, root = document) => root.querySelector(`[data-testid="${id}"]`);
    const text = (id, root) => q(id, root)?.textContent.trim() || '';
    const state = { path: window.location.pathname, search: window.location.search, url: window.location.href };
    const detail = q('product-detail');
    if (detail) {
      const specsTable = q('specs-table');
      return {
        ...state,
        type: 'product',
        productId: detail.getAttribute('data-product-id'),
        name: text('product-name'),
        category: text('product-category'),
        priceText: text('product-price'),
        batteryText: text('product-battery'),
        description: text('product-description'),
        specsExpanded: Boolean(specsTable),
        specs: specsTable
          ? [...specsTable.querySelectorAll('tr')].map(row => ({
            key: row.getAttribute('data-testid').replace(/^spec-/, ''),
            label: row.querySelector('th')?.textContent.trim() || '',
            value: row.querySelector('td')?.textContent.trim() || ''
          }))
          : [],
        addedToCart: Boolean(q('added-notice')),
        // v3 catalog only (absent on v1 pages): requirement facts on the page,
        // feature term, reviews and comparison link.
        waterText: text('product-water').replace(/^Water resistance:\s*/, '') || null,
        awarenessText: text('product-awareness').replace(/^Ambient awareness:\s*/, '') || null,
        term: q('product-term')
          ? { name: text('term-name'), explanation: q('term-explanation') ? text('term-explanation') : null }
          : null,
        reviews: q('open-reviews')
          ? {
            open: Boolean(q('reviews-list')),
            count: Number((text('open-reviews').match(/\d+/) || [])[0]) || document.querySelectorAll('[data-testid="review"]').length,
            items: [...document.querySelectorAll('[data-testid="review"]')].map(item => ({
              rating: text('review-rating', item), text: text('review-text', item)
            }))
          }
          : null,
        compareWith: q('compare-link')
          ? { id: q('compare-link').getAttribute('data-compare-with'), name: text('compare-link').replace(/^Compare with\s*/, '') }
          : null
      };
    }
    if (q('catalog-heading')) {
      const params = new URLSearchParams(window.location.search);
      return {
        ...state,
        type: 'listing',
        heading: text('catalog-heading'),
        query: params.get('q') || '',
        category: params.get('category') || '',
        items: [...document.querySelectorAll('[data-testid="product-card"]')].map(card => ({
          id: card.getAttribute('data-product-id'),
          name: text('card-name', card),
          priceText: text('card-price', card),
          hasAddToCart: Boolean(card.querySelector('[data-testid^="card-add-to-cart-"]'))
        }))
      };
    }
    if (q('comparison')) {
      const ids = (q('comparison').getAttribute('data-products') || '').split(',').filter(Boolean);
      return {
        ...state,
        type: 'comparison',
        productIds: ids,
        names: ids.map(id => text(`compare-head-${id}`)),
        rows: [...document.querySelectorAll('[data-testid="comparison-table"] tbody tr')].map(row => ({
          key: row.getAttribute('data-testid').replace(/^compare-row-/, ''),
          label: row.querySelector('th')?.textContent.trim() || '',
          values: [...row.querySelectorAll('td')].map(cell => cell.textContent.trim())
        })),
        differences: text('comparison-differences').replace(/^What is different:\s*/, ''),
        hasAddToCart: Boolean(document.querySelector('[data-testid^="compare-add-to-cart-"]'))
      };
    }
    if (q('order-confirmation')) {
      return {
        ...state,
        type: 'confirmation',
        orderNumber: text('order-number'),
        items: (q('order-confirmation').getAttribute('data-items') || '').split(',').filter(Boolean)
      };
    }
    if (q('home')) return { ...state, type: 'home' };
    if (q('cart-items') || q('cart-empty')) return { ...state, type: 'cart' };
    if (q('checkout-items')) return { ...state, type: 'checkout' };
    return { ...state, type: 'other' };
  });
};

const number = text => {
  const match = String(text).match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
};

// Normalized fact values, so evidence the agent cites can be compared with
// what the page showed.
export const parseWaterRating = text => {
  const value = String(text).toLowerCase();
  const match = value.match(/ipx\s*-?\s*(\d)/);
  if (match) return Number(match[1]);
  if (/not rated|no rating|none|unrated/.test(value)) return 0;
  return null;
};

export const parseAwareness = text => {
  const value = String(text).toLowerCase().trim();
  if (/^(yes|true)\b/.test(value)) return true;
  if (/^(no|false|not)\b/.test(value)) return false;
  if (/\b(cannot|can't|blocks?|sealed|seal out|closed|no ambient|isolat)/.test(value)) return false;
  if (/\b(audible|can hear|open[- ]ear|open design|bone|transparency|ambient mode|hear-through|ears open)/.test(value)) return true;
  return null;
};

export const parseFactValue = (fact, text) => {
  switch (fact) {
    case 'price':
    case 'battery':
      return number(text);
    case 'water_resistance':
      return parseWaterRating(text);
    case 'ambient_awareness':
      return parseAwareness(text);
    default:
      return null;
  }
};

// Facts the page shows: prices on listings; price and battery on a product
// page; water resistance and ambient awareness in its full specifications (v1)
// or on the page itself (v3); all four for both products on a comparison page.
export const factsFromState = state => {
  const facts = [];
  if (state.type === 'listing') {
    state.items.forEach(item => {
      facts.push({ productId: item.id, fact: 'price', value: number(item.priceText), display: item.priceText });
    });
  }
  if (state.type === 'product' && state.productId) {
    facts.push({ productId: state.productId, fact: 'price', value: number(state.priceText), display: state.priceText });
    facts.push({ productId: state.productId, fact: 'battery', value: number(state.batteryText), display: state.batteryText.replace(/^Battery life:\s*/, '') });
    if (state.waterText) {
      facts.push({ productId: state.productId, fact: 'water_resistance', value: parseWaterRating(state.waterText), display: state.waterText });
    }
    if (state.awarenessText) {
      facts.push({ productId: state.productId, fact: 'ambient_awareness', value: parseAwareness(state.awarenessText), display: state.awarenessText });
    }
    state.specs.forEach(spec => {
      if (spec.key === 'waterResistance') {
        facts.push({ productId: state.productId, fact: 'water_resistance', value: parseWaterRating(spec.value), display: spec.value });
      }
      if (spec.key === 'ambientAwareness') {
        facts.push({ productId: state.productId, fact: 'ambient_awareness', value: parseAwareness(spec.value), display: spec.value });
      }
    });
  }
  if (state.type === 'comparison') {
    const parsers = {
      price: ['price', number], battery: ['battery', number], waterResistance: ['water_resistance', parseWaterRating], ambientAwareness: ['ambient_awareness', parseAwareness]
    };
    state.rows.forEach(row => {
      const parser = parsers[row.key];
      if (!parser) return;
      row.values.forEach((value, i) => {
        facts.push({ productId: state.productIds[i], fact: parser[0], value: parser[1](value), display: value });
      });
    });
  }
  return facts;
};

// A key for "the same page": revisiting a key is a revisit.
export const pageKey = state => {
  if (state.type === 'product') {
    return `product:${state.productId}${state.specsExpanded ? ':specs' : ''}${state.term?.explanation ? ':term' : ''}${state.reviews?.open ? ':reviews' : ''}`;
  }
  // The same pair is the same comparison, whichever page it was opened from.
  if (state.type === 'comparison') return `compare:${[...state.productIds].sort().join(',')}`;
  if (state.type === 'listing') return `listing:${state.category || 'all'}:${state.query.toLowerCase()}`;
  return state.type;
};

export const describePage = state => {
  switch (state.type) {
    case 'product': {
      const shown = [
        state.specsExpanded && 'full specifications',
        state.term?.explanation && 'feature explanation',
        state.reviews?.open && 'reviews'
      ].filter(Boolean);
      return `product page for ${state.name} (${state.productId})${shown.length ? ` with ${shown.join(', ')} shown` : ''}`;
    }
    case 'comparison':
      return `comparison of ${state.names.join(' and ')}`;
    case 'listing':
      return state.query
        ? `search results for "${state.query}" (${state.items.length} products)`
        : `${state.heading} listing (${state.items.length} products)`;
    default:
      return `${state.type} page`;
  }
};

// pageHints (v2): on product pages, say which product the "Add to cart" button
// adds and that the page holds no links to other products, which a person sees
// at a glance. v1 renders without them.
export const renderObservation = (state, { pageHints = false } = {}) => {
  const lines = [];
  if (state.type === 'product') {
    lines.push(`Current page: product page for ${state.name} (${state.productId})`);
    lines.push(`Category: ${state.category}`);
    lines.push(`Price: ${state.priceText}`);
    lines.push(state.batteryText);
    // v3 only: requirement facts on the page itself.
    if (state.waterText) lines.push(`Water resistance: ${state.waterText}`);
    if (state.awarenessText) lines.push(`Ambient awareness: ${state.awarenessText}`);
    lines.push(`Description: ${state.description}`);
    if (state.term) {
      lines.push(state.term.explanation
        ? `Feature: ${state.term.name}. Explanation: ${state.term.explanation}`
        : `Feature: ${state.term.name}. Button: "What's this?"`);
    }
    if (state.compareWith) {
      lines.push(`Link: "Compare with ${state.compareWith.name}" (${state.compareWith.id})`);
    }
    if (state.specsExpanded) {
      lines.push('Full specifications:');
      state.specs.forEach(spec => lines.push(`- ${spec.label}: ${spec.value}`));
    } else {
      lines.push('Button: "Full specifications" (collapsed)');
    }
    if (state.reviews) {
      if (state.reviews.open) {
        lines.push(`Reviews (${state.reviews.items.length}):`);
        state.reviews.items.forEach(item => lines.push(`- ${item.rating}: ${item.text}`));
      } else {
        lines.push(`Button: "Reviews (${state.reviews.count})" (collapsed)`);
      }
    }
    lines.push(pageHints ? `Button: "Add to cart" (adds ${state.productId})` : 'Button: "Add to cart"');
    if (pageHints) {
      lines.push(state.compareWith
        ? 'Links to other products: only the comparison link above (product links are on listing and search result pages).'
        : 'Links to other products: none on this page (product links are on listing and search result pages).');
    }
  } else if (state.type === 'listing') {
    lines.push(`Current page: ${state.query ? `search results for "${state.query}"` : `${state.heading} listing`}`);
    if (state.items.length) {
      lines.push(`${state.items.length} products:`);
      state.items.forEach((item, i) => lines.push(
        `${i + 1}. ${item.name} (${item.id}) - ${item.priceText}${item.hasAddToCart ? ' [button: "Add to cart"]' : ''}`
      ));
    } else {
      lines.push('No products match.');
    }
  } else if (state.type === 'comparison') {
    lines.push(`Current page: comparison of ${state.names.map((name, i) => `${name} (${state.productIds[i]})`).join(' and ')}`);
    state.rows.forEach(row => lines.push(`- ${row.label}: ${row.values.join(' | ')}`));
    lines.push(`What is different: ${state.differences}`);
    if (state.hasAddToCart) {
      lines.push(`Buttons: "Add to cart" under each product (${state.productIds.join(', ')}).`);
    }
    lines.push(`Links: product pages of ${state.names.map((name, i) => `${name} (${state.productIds[i]})`).join(' and ')}.`);
  } else if (state.type === 'home') {
    lines.push('Current page: home page');
  } else {
    lines.push(`Current page: ${state.type}`);
  }
  lines.push('Site navigation: categories All, Sport, Everyday, Over-ear; a search box.');
  return lines.join('\n');
};

export const formatFact = (fact, value) => {
  if (value === null || value === undefined) return 'unreadable';
  switch (fact) {
    case 'price': return formatPrice(value);
    case 'battery': return `up to ${value} hours`;
    case 'water_resistance': return value === 0 ? 'not rated' : `IPX${value}`;
    case 'ambient_awareness': return value ? 'surroundings audible' : 'surroundings not audible';
    default: return String(value);
  }
};
