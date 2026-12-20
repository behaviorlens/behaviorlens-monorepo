// A task's criteria as the editor holds them, and back to the API's format
// (backend/app/criteria.py). The editor always works on a group; a lone rule is sent
// without one.

export const MAX_GROUP_RULES = 20;
export const MAX_PROPERTIES = 10;

// Keep in step with BLOCKED_PROPERTY_TOKENS in recorder/src/core/track.js and
// backend/app/criteria.py.
export const BLOCKED_PROPERTY_TOKENS = [
  'email', 'phone', 'mobile', 'name', 'username', 'user',
  'address', 'street', 'city', 'zip', 'postal',
  'password', 'passwd', 'secret', 'token',
  'card', 'cvv', 'ssn', 'ip', 'dob', 'birth', 'birthday'
];
const NUMBER_PROPERTIES = ['quantity', 'item_count', 'total'];

const EVENT_NAME = /^[a-z][a-z0-9_]{0,63}$/;
const CODE = /^[A-Za-z0-9_.:-]{1,64}$/;

export const isBlockedProperty = name => (
  name.split('_').some(part => BLOCKED_PROPERTY_TOKENS.includes(part))
);

let lastId = 0;
const newId = () => {
  lastId += 1;
  return `rule-${lastId}`;
};

export const emptyGroup = () => ({
  id: newId(), type: 'group', mode: 'all', rules: [], lone: true
});

export const newProperty = (name = '') => ({
  id: newId(),
  name,
  match: name === 'product_ids' ? 'contains' : 'equals',
  kind: NUMBER_PROPERTIES.includes(name) ? 'number' : 'text',
  text: ''
});

export function newRule(type) {
  const id = newId();
  if (type === 'interaction_occurred') {
    return { id, type, interaction: 'click', selector: '' };
  }
  if (type === 'custom_event') {
    return { id, type, name: '', properties: [] };
  }
  return {
    id, type: 'url_matches', part: 'path', match: 'equals', value: ''
  };
}

const KINDS = { boolean: 'yes_no', number: 'number', string: 'text' };

// One rule of the API's, as the editor holds it.
export const ruleFromApi = rule => {
  if (rule.type === 'all' || rule.type === 'any') {
    return {
      id: newId(), type: 'group', mode: rule.type, rules: rule.rules.map(ruleFromApi), lone: false
    };
  }
  if (rule.type === 'custom_event') {
    return {
      id: newId(),
      type: rule.type,
      name: rule.name,
      properties: (rule.properties || []).map(property => ({
        id: newId(),
        name: property.name,
        match: property.match,
        kind: KINDS[typeof property.value] || 'text',
        text: String(property.value)
      }))
    };
  }
  return { id: newId(), ...rule };
};

export const groupFromCriteria = criteria => {
  if (!criteria) return emptyGroup();
  const rule = ruleFromApi(criteria.rule);
  return rule.type === 'group' ? rule : { ...emptyGroup(), rules: [rule] };
};

export const replaceRuleInGroup = (group, targetId, replacement) => ({
  ...group,
  rules: group.rules.map(rule => (
    rule.id === targetId ? { ...replacement, id: targetId } : rule
  ))
});

const propertyValue = ({ kind, text }) => {
  if (kind === 'number') return Number(text);
  if (kind === 'yes_no') return text !== 'false';
  return text.trim();
};

const ruleToApi = rule => {
  switch (rule.type) {
    case 'group':
      return { type: rule.mode, rules: rule.rules.map(ruleToApi) };
    case 'interaction_occurred':
      return { type: rule.type, interaction: rule.interaction, selector: rule.selector.trim() };
    case 'custom_event':
      return {
        type: rule.type,
        name: rule.name.trim(),
        properties: rule.properties.map(property => ({
          name: property.name.trim(), match: property.match, value: propertyValue(property)
        }))
      };
    default:
      return {
        type: rule.type, part: rule.part, match: rule.match, value: rule.value.trim()
      };
  }
};

// The API's criteria, or null for a group without rules.
export const criteriaFromGroup = group => {
  if (group.rules.length === 0) return null;
  const rule = group.lone && group.rules.length === 1 ? group.rules[0] : group;
  return { schema_version: 1, rule: ruleToApi(rule) };
};

const propertyProblem = ({ kind, name, text }) => {
  const key = name.trim();
  if (!key) return 'Enter a property name, such as item_id or status.';
  if (!EVENT_NAME.test(key)) {
    return 'Property names are lower-case letters, digits and underscores, such as item_id.';
  }
  if (isBlockedProperty(key)) {
    return 'Personal fields such as email, name or phone are never recorded.';
  }
  const value = text.trim();
  if (kind === 'yes_no') return '';
  if (!value) return `Enter a value for ${key}.`;
  if (kind === 'number') return Number.isFinite(Number(value)) ? '' : `Enter a number for ${key}.`;
  if (!CODE.test(value)) return `${key} takes a short code such as p9, without spaces.`;
  if (/\d{7}/.test(value)) return 'Values with 7 or more digits in a row are never recorded.';
  return '';
};

const ruleProblem = rule => {
  switch (rule.type) {
    case 'interaction_occurred':
      return rule.selector.trim() ? '' : 'Enter the element’s selector, or choose one from a session.';
    case 'custom_event':
      if (!rule.name.trim()) return 'Enter the event’s name, or choose one from a session.';
      if (!EVENT_NAME.test(rule.name.trim())) {
        return 'Event names are lower-case letters, digits and underscores, such as order_placed.';
      }
      return rule.properties.map(propertyProblem).find(Boolean) || '';
    default: {
      const value = rule.value.trim();
      if (!value) return rule.part === 'path' ? 'Enter a path, such as /cart.' : 'Enter an address.';
      if (rule.match === 'contains') return '';
      if (rule.part === 'path' && !value.startsWith('/')) return 'Paths start with /, such as /cart.';
      if (rule.part === 'path' && /[?#]/.test(value)) {
        return 'A path has no ? or #. Use the full address for those.';
      }
      if (rule.part === 'url' && !/^https?:\/\//.test(value)) {
        return 'Addresses start with http:// or https://.';
      }
      return '';
    }
  }
};

// { ruleId: what is wrong with it } for every rule that cannot be saved as it is.
export const criteriaProblems = group => group.rules.reduce((problems, rule) => {
  const problem = ruleProblem(rule);
  return problem ? { ...problems, [rule.id]: problem } : problems;
}, {});

// The rules as text, in the words the API uses for an attempt's checks.
const URL_WORDS = { equals: 'is', starts_with: 'starts with', contains: 'contains' };
export const INTERACTION_WORDS = { click: 'Clicked', change: 'Changed', submit: 'Submitted' };

const propertyText = property => (
  `${property.name} ${property.match === 'contains' ? 'contains' : 'is'} ${property.value}`
);

const ruleText = rule => {
  switch (rule.type) {
    case 'all':
    case 'any':
      return rule.rules.map(ruleText).join(rule.type === 'all' ? ' and ' : ' or ');
    case 'interaction_occurred':
      return `${INTERACTION_WORDS[rule.interaction]} ${rule.selector}`;
    case 'custom_event': {
      const wanted = (rule.properties || [])
        .map(propertyText)
        .join(' and ');
      return `The site reported ${rule.name}${wanted ? ` where ${wanted}` : ''}`;
    }
    default:
      return `Opened a page whose ${rule.part === 'path' ? 'path' : 'address'} ${URL_WORDS[rule.match]} ${rule.value}`;
  }
};

export const criteriaText = criteria => (criteria ? ruleText(criteria.rule) : '');

const SHORT_INTERACTION_WORDS = { click: 'Click', change: 'Change', submit: 'Submit' };

// Short pill labels for the Tasks list row, leaving criteriaText's sentence form intact.
const collectRuleChips = rule => {
  if (!rule) return [];
  if (rule.type === 'all' || rule.type === 'any') {
    return (rule.rules || []).flatMap(collectRuleChips);
  }
  if (rule.type === 'interaction_occurred') {
    return [`${SHORT_INTERACTION_WORDS[rule.interaction] || 'Use'}: ${rule.selector}`];
  }
  if (rule.type === 'custom_event') {
    return [`Site event: ${rule.name}`];
  }
  const part = rule.part === 'url' ? 'URL' : 'Path';
  const match = URL_WORDS[rule.match] || rule.match;
  return [`${part} ${match} ${rule.value}`];
};

export const criteriaChips = criteria => (criteria ? collectRuleChips(criteria.rule) : []);

// One rule's whole condition, for a pill with room for it.
const fullRuleLabel = rule => {
  if (rule.type === 'all' || rule.type === 'any') {
    return rule.rules.map(fullRuleLabel).join(rule.type === 'all' ? ' and ' : ' or ');
  }
  const [label] = collectRuleChips(rule);
  const wanted = (rule.properties || []).map(propertyText).join(' and ');
  return wanted ? `${label} where ${wanted}` : label;
};

// A version's rules, each in full, and whether one of them is enough.
export const criteriaRules = criteria => {
  if (!criteria) return { anyOf: false, labels: [] };
  const { rule } = criteria;
  const rules = rule.type === 'all' || rule.type === 'any' ? rule.rules : [rule];
  return { anyOf: rule.type === 'any' && rules.length > 1, labels: rules.map(fullRuleLabel) };
};
