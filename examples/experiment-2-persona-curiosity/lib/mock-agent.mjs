// A scripted stand-in for the LLM agent, for dry runs (--mock) and tests. It
// reads the same user message the model would get and browses the Sport
// listing; the "high curiosity" variant opens more products before buying.
// It exercises the runner, recorder and evaluator; its behaviour is not data.

const decision = (action, fields = {}) => ({
  thought: `mock: ${action}`,
  information_gaps: [],
  evidence: [],
  notes: '',
  action,
  query: '',
  category: '',
  product_id: '',
  reason: '',
  ...fields
});

const matchLine = (text, pattern) => text.split('\n').find(line => pattern.test(line)) || '';

export const mockAgentPolicy = ({ system, user }) => {
  const curious = system.includes('investigate unknowns');
  const openedLine = matchLine(user, /^- Products opened:/);
  const opened = [...openedLine.matchAll(/\(([a-z]\d+)\)/g)].map(match => match[1]);

  if (user.includes('Current page: home page')) {
    return decision('open_category', { category: 'sport' });
  }

  if (/Current page: (.+ listing|search results)/.test(user)) {
    const listed = [...user.matchAll(/^\d+\. .+ \(([a-z]\d+)\) - \$/gm)].map(match => match[1]);
    const next = listed.find(id => !opened.includes(id));
    if (next) return decision('click_product', { product_id: next });
    return decision('finish', { reason: 'mock: nothing suitable found' });
  }

  const product = user.match(/Current page: product page for (.+) \(([a-z]\d+)\)/);
  if (product) {
    const id = product[2];
    if (user.includes('"Full specifications" (collapsed)')) {
      return decision('expand_specs');
    }
    // v3 pages: the curious mock also reads the optional information.
    if (curious && user.includes('Button: "What\'s this?"')) return decision('explain_term');
    if (curious && /Button: "Reviews \(\d+\)" \(collapsed\)/.test(user)) return decision('open_reviews');
    const price = Number((user.match(/^Price: \$(\d+(?:\.\d+)?)/m) || [])[1]);
    const water = Number((user.match(/Water resistance: IPX(\d)/) || [])[1] || 0);
    const hears = /Ambient awareness: Yes/.test(user);
    const evidence = [{ product_id: id, fact: 'price', value: `$${price}` }];
    if (price <= 160 && water >= 4 && hears && (!curious || opened.length >= 4)) {
      return decision('add_to_cart', { product_id: id, evidence });
    }
    return decision('go_back', { evidence, notes: `${id} checked` });
  }

  return decision('open_category', { category: 'sport' });
};
