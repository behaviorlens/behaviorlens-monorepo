// The Phase B agent's prompts and action schema. The system prompt is fixed
// per arm (task, rules, compiled persona); the user message is rebuilt each
// step from code (page, state summary, inspected products, notes, reminder).
import { shortHash } from './persona-compiler.mjs';

export const ACTIONS = ['search', 'open_category', 'click_product', 'expand_specs', 'go_back', 'add_to_cart', 'finish'];
export const CATEGORY_CHOICES = ['', 'all', 'sport', 'everyday', 'over-ear'];
export const EVIDENCE_FACTS = ['price', 'battery', 'water_resistance', 'ambient_awareness', 'other'];

export const ACTION_SCHEMA = {
  type: 'object',
  properties: {
    thought: { type: 'string' },
    information_gaps: { type: 'array', items: { type: 'string' } },
    evidence: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          product_id: { type: 'string' },
          fact: { type: 'string', enum: EVIDENCE_FACTS },
          value: { type: 'string' }
        },
        required: ['product_id', 'fact', 'value'],
        additionalProperties: false
      }
    },
    notes: { type: 'string' },
    action: { type: 'string', enum: ACTIONS },
    query: { type: 'string' },
    category: { type: 'string', enum: CATEGORY_CHOICES },
    product_id: { type: 'string' },
    reason: { type: 'string' }
  },
  required: ['thought', 'information_gaps', 'evidence', 'notes', 'action', 'query', 'category', 'product_id', 'reason'],
  additionalProperties: false
};

const SYSTEM_TEMPLATE = `You are a shopper using the Harbor & Pine Audio website in a web browser.

Task: {{TASK}}

How to act:
- Each step you see the current page and a summary of what you have done so far. Choose exactly one action and reply with JSON matching the schema.
- You can take at most {{MAX_STEPS}} actions in total.
- Actions:
  - search: search the catalog for the words in "query".
  - open_category: open a listing; "category" is all, sport, everyday or over-ear.
  - click_product: open the product page of "product_id" (any product you have seen in a listing during this session).
  - expand_specs: on a product page, show its full specifications.
  - go_back: return to the previous page.
  - add_to_cart: on a product page, buy that product ("product_id" is the product on the page). This completes the purchase and ends the task.
  - finish: end the task without buying anything; give the reason in "reason".
- Fields an action does not use must be empty strings.
- "thought": your reasoning for this step. "information_gaps": anything you consider still unknown that matters to you (may be empty). "evidence": facts you rely on, each with its product id; cite only facts you have seen on this website. "notes": anything you want to remember; your notes are shown back to you each step.`;

// v1 wording ('seen-in-listing'): any product seen in a listing can be opened
// from anywhere. v2 ('visible-only'): only a product shown on the current page.
const CLICK_PRODUCT_V1 = '  - click_product: open the product page of "product_id" (any product you have seen in a listing during this session).';
const CLICK_PRODUCT_VISIBLE = '  - click_product: click the product "product_id" on the current page to open its product page; it must be shown on the page you are on.';

// v2 also spells out that finish buys nothing: in a v2 trial the model chose
// finish while naming the product it wanted, reading "finish" as "submit".
const FINISH_V1 = '  - finish: end the task without buying anything; give the reason in "reason".';
const FINISH_V2 = '  - finish: leave the shop WITHOUT buying anything; nothing is purchased. To buy a product, open its product page and use add_to_cart there. Give the reason in "reason".';

// v3 catalog: three optional-information actions, and buying from a listing card.
// The wording describes what each action does and nothing about whether to use it.
export const V3_ACTIONS = ['explain_term', 'open_reviews', 'open_comparison'];
const EXPAND_SPECS_LINE = '  - expand_specs: on a product page, show its full specifications.';
// v3 rewrites expand_specs and adds the three optional actions. All four act on
// the product page the agent is on: v3 lets add_to_cart work from listing cards,
// and a v3 pilot agent then also tried expand_specs on a product from a listing.
const V3_PRODUCT_PAGE_LINES = [
  '  - expand_specs: show the full specifications of the product page you are on.',
  '  - explain_term: show the explanation of the feature ("What\'s this?") on the product page you are on.',
  '  - open_reviews: show the reviews on the product page you are on.',
  '  - open_comparison: open the comparison page from the "Compare with" link on the product page you are on.',
  '  - These four act on the product page you are on: leave "product_id" empty. To use one for another product, open that product\'s page first. Unlike add_to_cart, they do not work on listing cards.'
].join('\n');
// v3: in a pilot an agent put a product's name in product_id.
const PRODUCT_ID_LINE_V3 = '- "product_id" is always a product id as shown in brackets next to the product (for example h3), never its name.';
const FIELDS_LINE = '- Fields an action does not use must be empty strings.';
const ADD_TO_CART_V1 = '  - add_to_cart: on a product page, buy that product ("product_id" is the product on the page). This completes the purchase and ends the task.';
const ADD_TO_CART_V3 = '  - add_to_cart: buy the product "product_id", on its product page, on a listing that shows its card, or on a comparison page that shows it (each has an "Add to cart" button). This completes the purchase and ends the task.';
const FINISH_V3 = '  - finish: leave the shop WITHOUT buying anything; nothing is purchased. To buy a product, use add_to_cart. Give the reason in "reason".';

// The action schema: v1/v2 unchanged; v3 adds its three actions.
export const actionSchemaFor = (catalog = 'v1') => (catalog === 'v3'
  ? {
    ...ACTION_SCHEMA,
    properties: { ...ACTION_SCHEMA.properties, action: { type: 'string', enum: [...ACTIONS, ...V3_ACTIONS] } }
  }
  : ACTION_SCHEMA);

const templateFor = (productAccess, catalog = 'v1') => {
  let template = SYSTEM_TEMPLATE;
  if (productAccess === 'visible-only') {
    template = template.replace(CLICK_PRODUCT_V1, CLICK_PRODUCT_VISIBLE).replace(FINISH_V1, FINISH_V2);
  }
  if (catalog === 'v3') {
    template = template
      .replace(EXPAND_SPECS_LINE, V3_PRODUCT_PAGE_LINES)
      .replace(ADD_TO_CART_V1, ADD_TO_CART_V3)
      .replace(FIELDS_LINE, `${PRODUCT_ID_LINE_V3}\n${FIELDS_LINE}`)
      .replace(productAccess === 'visible-only' ? FINISH_V2 : FINISH_V1, FINISH_V3);
  }
  return template;
};

export const promptVersion = (productAccess = 'seen-in-listing', catalog = 'v1') => (
  shortHash(`${templateFor(productAccess, catalog)}\n${JSON.stringify(actionSchemaFor(catalog))}`)
);

// The v1 prompt version (e56885194a91), kept for existing imports.
export const PROMPT_VERSION = promptVersion('seen-in-listing');

export const buildSystemPrompt = ({
  taskText, maxSteps, personaInstruction, productAccess = 'seen-in-listing', catalog = 'v1'
}) => {
  const base = templateFor(productAccess, catalog).replace('{{TASK}}', taskText).replace('{{MAX_STEPS}}', String(maxSteps));
  return personaInstruction ? `${base}\n\n${personaInstruction}` : base;
};

export const buildUserMessage = ({
  lastActionNote, observation, stateSummary, inspectedRecord, notes, reminder
}) => [
  lastActionNote,
  observation,
  stateSummary,
  inspectedRecord,
  notes,
  reminder,
  'Choose your next action.'
].filter(Boolean).join('\n\n');
