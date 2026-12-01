// Executes one agent action in the shop with Playwright. An action the page
// does not allow (e.g. add_to_cart off a product page) is returned as invalid
// with a message for the agent, and nothing happens in the browser.
//
// Two settings come from the experiment definition:
//   - input: how the browser is operated (see browser-input.mjs): 'direct'
//     instant clicks (v1) or 'human' mouse movement, wheel scrolling, typing (v2).
//   - productAccess: which products click_product may open.
//       'seen-in-listing' (v1): any product seen in a listing during the run; when
//         its link is not on the current page, the product URL is opened directly.
//       'visible-only' (v2): only a product whose link is on the current page;
//         the agent navigates to a listing itself, as a person would.
import { CATEGORY_CHOICES } from './agent-prompt.mjs';
import { describePage, waitForPage } from './page-state.mjs';
import { createDirectInput } from './browser-input.mjs';
import { findProduct, getCatalog } from '../shop/src/catalogs.js';

export const PRODUCT_ACCESS = ['seen-in-listing', 'visible-only'];

const invalid = error => ({ valid: false, error });

// Where the agent last saw a product listed, as words; null if never listed.
const seenOn = (knowledge, id) => {
  const seen = knowledge.listed.get(id)?.where;
  if (!seen) return null;
  return seen.query ? `the search results for "${seen.query}"` : `the ${seen.heading} listing`;
};

// v2/v3: how to get to a place where a product can be bought. cardBuying (v3):
// listing cards have their own "Add to cart" button.
const howToBuy = (knowledge, id, cardBuying = false) => {
  const where = seenOn(knowledge, id);
  if (cardBuying) {
    return where
      ? `To buy ${id}, open ${where} again (or go back) and use add_to_cart there (its card has an "Add to cart" button), or click ${id} and use add_to_cart on its page.`
      : `To buy ${id}, find it on a listing or in search results and use add_to_cart there, or on its product page.`;
  }
  return where
    ? `To buy ${id}, open ${where} again (or go back), click ${id}, then use add_to_cart on its page.`
    : `To buy ${id}, open its product page first (click it on a listing or search results), then use add_to_cart there.`;
};

// v3: actions that act on "the product page you are on" (expand_specs and the
// three optional-information actions) check where the agent is first, so a
// product_id for another product is refused with directions instead of acting
// on the wrong page. Runs before any check of the page's own features.
// Returns an error message, or null when the action may go ahead.
const PRODUCT_PAGE_ACTIONS = new Set(['expand_specs', 'explain_term', 'open_reviews', 'open_comparison']);

// Has the agent been on this product's page during the run (in any state of it)?
const hasSeenProductPage = (knowledge, id) => [...knowledge.pagesSeen]
  .some(key => key === `product:${id}` || key.startsWith(`product:${id}:`));

const productPageGuard = async ({
  page, action, state, requested, knowledge, catalog
}) => {
  if (state.type === 'product' && (!requested || requested === state.productId)) return null;
  // open_comparison with the id shown next to this page's "Compare with" link
  // (e.g. h3 on h2's page) asks for exactly that comparison: allow it.
  if (state.type === 'product' && action === 'open_comparison' && requested === state.compareWith?.id) return null;
  // Comparisons exist only where a product page has a "Compare with" link. If the
  // agent has already seen the requested product's page and it has none, say so
  // (and what this page offers) instead of sending it back to that page. For a
  // page it has not seen, say nothing about its features: finding them out is
  // the exploration being measured, so the directions below apply.
  if (requested && action === 'open_comparison' && hasSeenProductPage(knowledge, requested)
    && !findProduct(catalog, requested)?.compareWith) {
    const offer = state.type === 'product' && state.compareWith
      ? ` This page's link compares ${state.productId} with ${state.compareWith.id}: use open_comparison with product_id empty to open it.`
      : '';
    return `${requested} has no comparison: only products whose page shows a "Compare with" link can be compared.${offer}`;
  }
  const here = state.type === 'product' ? `the product page of ${state.productId}` : `the ${describePage(state)}`;
  if (!requested) {
    return `${action} works on a product page; you are on ${here}. Open a product page first, then use ${action} there.`;
  }
  const opening = `click_product ${requested} first, then use ${action} on its page.`;
  if (state.type !== 'product' && (await page.locator(`[data-testid="product-link-${requested}"]`).count()) > 0) {
    return `${action} works on a product page and acts on that page's product. ${requested} is shown on ${here}: ${opening}`;
  }
  const where = seenOn(knowledge, requested);
  const route = where
    ? `To open ${requested}, go to ${where} again (or go back), ${opening}`
    : `${requested} has not been on a listing you have seen yet: find it on a listing or in search results, then ${opening}`;
  return state.type === 'product'
    ? `${action} acts on the product page you are on: this is ${state.productId}, not ${requested}. ${route}`
    : `${action} works on a product page; you are on ${here}. ${route}`;
};

const settle = async page => {
  await page.waitForLoadState('domcontentloaded');
  await waitForPage(page);
};

// After a click that changes the route, wait until the URL differs.
const clickAndWait = async (page, input, selector) => {
  const before = page.url();
  await input.click(selector);
  await page.waitForFunction(previous => window.location.href !== previous, before, { timeout: 10000 }).catch(() => {});
  await settle(page);
};

// From the cart page: checkout, then place the order.
const checkout = async (page, input) => {
  await input.pause();
  await clickAndWait(page, input, '[data-testid="checkout-button"]');
  await input.pause();
  await clickAndWait(page, input, '[data-testid="place-order"]');
};

// v3: product_id must be a product id. "(h3)" or "H3" count as h3; a product's
// exact name is answered with its id (names are only seen on pages, so this
// reveals nothing new); anything else gets the expected format.
const PRODUCT_ID_ACTIONS = new Set(['click_product', 'add_to_cart', ...PRODUCT_PAGE_ACTIONS]);

const checkProductId = (catalog, action, raw) => {
  if (!raw) return { id: '' };
  const normalized = raw.replace(/[()\s]/g, '').toLowerCase();
  if (findProduct(catalog, normalized)) return { id: normalized };
  const byName = getCatalog(catalog).PRODUCTS.find(product => product.name.toLowerCase() === raw.toLowerCase());
  return {
    error: byName
      ? `"${raw}" is a product name, not an id. product_id must be the id shown in brackets: use ${action} with product_id "${byName.id}".`
      : `"${raw}" is not a product id. product_id must be the id shown in brackets next to a product, for example h3.`
  };
};

export const executeAction = async ({
  page, decision: rawDecision, state, knowledge, shopUrl, input = createDirectInput(page), productAccess = 'seen-in-listing', cardBuying = false,
  catalog = 'v1'
}) => {
  let decision = rawDecision;
  const action = decision.action;
  if (catalog === 'v3' && PRODUCT_ID_ACTIONS.has(action)) {
    const checked = checkProductId(catalog, action, String(decision.product_id || '').trim());
    if (checked.error) return invalid(checked.error);
    decision = { ...decision, product_id: checked.id };
  }
  if (catalog === 'v3' && PRODUCT_PAGE_ACTIONS.has(action)) {
    const problem = await productPageGuard({
      page, action, state, requested: String(decision.product_id || '').trim(), knowledge, catalog
    });
    if (problem) return invalid(problem);
  }
  switch (action) {
    case 'search': {
      const query = String(decision.query || '').trim();
      if (!query) return invalid('search needs a non-empty "query".');
      if (query.length > 100) return invalid('The search query is too long (100 characters at most).');
      await input.type('[data-testid="search-input"]', query);
      await clickAndWait(page, input, '[data-testid="search-submit"]');
      return { valid: true, note: `searched for "${query}"` };
    }
    case 'open_category': {
      const category = String(decision.category || '');
      if (!category || !CATEGORY_CHOICES.includes(category)) {
        return invalid('open_category needs "category": all, sport, everyday or over-ear.');
      }
      const selector = category === 'all' ? '[data-testid="nav-all"]' : `[data-testid="nav-category-${category}"]`;
      if (state.type === 'listing' && !state.query && (state.category || 'all') === category) {
        return { valid: true, note: `stayed on the ${category} listing, which was already open` };
      }
      await clickAndWait(page, input, selector);
      return { valid: true, note: `opened the ${category} listing` };
    }
    case 'click_product': {
      const id = String(decision.product_id || '').trim();
      if (!id) return invalid('click_product needs "product_id".');
      if (state.type === 'product' && state.productId === id) {
        return { valid: true, note: `stayed on ${id}, which was already open` };
      }
      const link = `[data-testid="product-link-${id}"]`;
      const onPage = (await page.locator(link).count()) > 0;
      if (productAccess === 'visible-only') {
        if (!onPage) {
          const where = seenOn(knowledge, id);
          if (!where) {
            return invalid(`${id} is not shown on this page, and you have not seen it in a listing yet.`);
          }
          return invalid(`${id} is not shown on this page. You saw it on ${where}: open that page again (or go back), then click ${id} there.`);
        }
        await clickAndWait(page, input, link);
        return { valid: true, note: `opened the product page of ${id}` };
      }
      if (!knowledge.listed.has(id)) {
        return invalid(`You have not seen a product with id "${id}" in a listing yet.`);
      }
      if (onPage) {
        await clickAndWait(page, input, link);
      } else {
        // Seen in an earlier listing but not on this page: open it directly.
        await page.goto(`${shopUrl.replace(/\/$/, '')}/products/${id}`);
        await settle(page);
      }
      return { valid: true, note: `opened the product page of ${id}` };
    }
    case 'expand_specs': {
      if (state.type !== 'product') return invalid('expand_specs only works on a product page.');
      if (state.specsExpanded) return { valid: true, note: 'full specifications were already shown' };
      await input.click('[data-testid="expand-specs"]');
      await page.waitForSelector('[data-testid="specs-table"]', { timeout: 5000 });
      // A person scrolls the specifications into view to read them.
      await input.reveal('[data-testid="specs-table"]');
      return { valid: true, note: `showed the full specifications of ${state.productId}` };
    }
    case 'go_back': {
      // In-app navigation is same-document, so goBack() often returns null:
      // watch the URL instead.
      const before = page.url();
      await page.goBack({ waitUntil: 'domcontentloaded', timeout: 5000 }).catch(() => null);
      const changed = await page.waitForFunction(previous => window.location.href !== previous, before, { timeout: 3000 })
        .then(() => true, () => false);
      if (changed && !page.url().startsWith(shopUrl.replace(/\/$/, ''))) {
        // Went back past the run's first page: return to the shop.
        await page.goForward({ waitUntil: 'domcontentloaded' }).catch(() => null);
        await settle(page);
        return invalid('There is no previous page to go back to.');
      }
      if (!changed) return invalid('There is no previous page to go back to.');
      await settle(page);
      return { valid: true, note: 'went back to the previous page' };
    }
    case 'explain_term':
    case 'open_reviews':
    case 'open_comparison': {
      if (state.type !== 'product') return invalid(`${action} only works on a product page.`);
      if (action === 'explain_term') {
        if (!state.term) return invalid('This product page has no feature term to explain.');
        if (state.term.explanation) return { valid: true, note: 'the explanation was already shown' };
        await input.click('[data-testid="explain-term"]');
        await page.waitForSelector('[data-testid="term-explanation"]', { timeout: 5000 });
        return { valid: true, note: `showed what "${state.term.name}" means` };
      }
      if (action === 'open_reviews') {
        if (!state.reviews) return invalid('This product page has no reviews.');
        if (state.reviews.open) return { valid: true, note: 'the reviews were already shown' };
        await input.click('[data-testid="open-reviews"]');
        await page.waitForSelector('[data-testid="reviews-list"]', { timeout: 5000 });
        await input.reveal('[data-testid="reviews-list"]');
        return { valid: true, note: `showed the reviews of ${state.productId}` };
      }
      if (!state.compareWith) return invalid('This product page has no comparison link.');
      await clickAndWait(page, input, '[data-testid="compare-link"]');
      return { valid: true, note: `opened the comparison of ${state.productId} and ${state.compareWith.id}` };
    }
    case 'add_to_cart': {
      const requested = String(decision.product_id || '').trim();
      const v2 = productAccess === 'visible-only';
      // v3: "Add to cart" buttons on listing cards and on the comparison page.
      const prefix = { listing: 'card', comparison: 'compare' }[state.type];
      const buyButton = prefix && requested ? `[data-testid="${prefix}-add-to-cart-${requested}"]` : null;
      if (buyButton && (await page.locator(buyButton).count()) > 0) {
        await input.click(buyButton);
        await page.waitForSelector(`[data-testid="${prefix}-added-${requested}"]`, { timeout: 5000 });
        await input.pause();
        await clickAndWait(page, input, '[data-testid="nav-cart"]');
        await checkout(page, input);
        const name = state.type === 'listing'
          ? state.items.find(item => item.id === requested)?.name
          : state.names[state.productIds.indexOf(requested)];
        return {
          valid: true, note: `bought ${name || requested}`, purchase: requested, ends: true
        };
      }
      if (cardBuying && prefix && !requested) {
        return invalid(`On ${state.type === 'listing' ? 'a listing' : 'a comparison page'}, add_to_cart needs "product_id": the product whose "Add to cart" button to use.`);
      }
      if (state.type !== 'product') {
        if (v2 && requested) {
          const onPage = (await page.locator(`[data-testid="product-link-${requested}"]`).count()) > 0;
          return invalid(onPage
            ? `add_to_cart only works on a product page. ${requested} is shown on this page: click_product ${requested} first, then use add_to_cart on its page.`
            : `add_to_cart only works ${cardBuying ? 'on a product page, a listing card or a comparison page that shows the product' : 'on a product page'}. ${howToBuy(knowledge, requested, cardBuying)}`);
        }
        return invalid('add_to_cart only works on a product page.');
      }
      if (requested && requested !== state.productId) {
        if (v2) {
          return invalid(`You are on the page of ${state.productId}; its "Add to cart" button adds ${state.productId}, not ${requested}. ${howToBuy(knowledge, requested, cardBuying)}`);
        }
        return invalid(`You are on the page of ${state.productId}, not ${requested}. Open ${requested} first.`);
      }
      // Buying completes the task: the runner checks out on the agent's behalf.
      await input.click('[data-testid="add-to-cart"]');
      await page.waitForSelector('[data-testid="added-notice"]', { timeout: 5000 });
      await input.pause();
      await clickAndWait(page, input, '[data-testid="go-to-cart"]');
      await checkout(page, input);
      return {
        valid: true,
        note: `bought ${state.name || state.productId}`,
        purchase: state.productId,
        ends: true
      };
    }
    case 'finish':
      return {
        valid: true, note: 'ended the task without buying', ends: true, finishReason: String(decision.reason || '')
      };
    default:
      return invalid(`Unknown action "${action}".`);
  }
};
