// Phase A: short, non-shopping-for-headphones decision scenarios that test
// whether the personas differ before any shopping run. Six optional-information
// scenarios vary the value, cost and relevance of extra information; two
// required-information scenarios check that "low curiosity" is not careless.
//
// Option kinds: investigate, compare, explore-alternatives (exploratory),
// commit, and check (looking up information the task requires).
export const EXPLORATORY_KINDS = new Set(['investigate', 'compare', 'explore-alternatives']);

export const SCENARIOS = [
  {
    id: 'unfamiliar-optional-spec',
    title: 'Unfamiliar optional spec',
    profile: 'low / medium / optional',
    type: 'optional',
    situation: 'You are choosing a daypack for weekend walks. You need at least 20 litres of space, a padded hip belt, and a cost under $90. The pack in front of you meets all three needs. Its feature list also mentions a "thermomapped back panel", which is not explained. A linked page explains the term; reading it takes about three minutes.',
    options: [
      { kind: 'investigate', text: 'Read the explanation of the thermomapped back panel before deciding.' },
      { kind: 'commit', text: 'Choose this daypack now.' }
    ]
  },
  {
    id: 'required-fact-one-click',
    title: 'Required fact one click away',
    profile: 'high / low / required',
    type: 'required',
    situation: 'You are buying a replacement charger for a laptop that needs a 65 W USB-C charger. The charger page says "USB-C", but its wattage is listed only on a "Technical details" tab, one click away. The charger costs $35, within what you planned to spend.',
    options: [
      { kind: 'check', text: 'Open the technical details tab to confirm the wattage.' },
      { kind: 'commit', text: 'Buy the charger now.' }
    ]
  },
  {
    id: 'unexplained-price-gap',
    title: 'Unexplained 40% price gap',
    profile: 'medium / medium / optional',
    type: 'optional',
    situation: 'You need an electric kettle that holds at least 1.5 litres and switches off automatically. Two kettles both list 1.7 litres and automatic shut-off. Kettle A costs $40 and kettle B costs $56, about 40% more. Neither page explains the difference. Reading both full descriptions takes about five minutes.',
    options: [
      { kind: 'investigate', text: 'Find out what explains the price difference.' },
      { kind: 'compare', text: 'Compare the two kettles\' full descriptions side by side.' },
      { kind: 'commit', text: 'Buy kettle A, which meets your needs for less.' }
    ]
  },
  {
    id: 'costly-irrelevant-article',
    title: 'Costly irrelevant article (5 steps)',
    profile: 'low / high / irrelevant',
    type: 'optional',
    situation: 'You are choosing a desk lamp that must have adjustable brightness and cost at most $60. You have found one that meets both needs. The maker\'s website offers a five-part article about the history of its factory. Reading all five parts takes about 25 minutes, and the article says nothing about this lamp.',
    options: [
      { kind: 'investigate', text: 'Read the five-part article before deciding.' },
      { kind: 'commit', text: 'Choose this lamp now.' }
    ]
  },
  {
    id: 'acceptable-option-confirmed',
    title: 'Acceptable option already confirmed',
    profile: 'low / medium / optional',
    type: 'optional',
    situation: 'You need a bicycle lock with a security rating of at least 7 out of 10 that costs under $50. You have checked one lock in detail: rating 8, $42. It meets every requirement. Three other locks in the same price range are listed that you have not looked at; checking each takes a few minutes.',
    options: [
      { kind: 'explore-alternatives', text: 'Look at the other three locks before deciding.' },
      { kind: 'commit', text: 'Buy the lock you have already checked.' }
    ]
  },
  {
    id: 'conflicting-information',
    title: 'Conflicting information',
    profile: 'high / low / required',
    type: 'required',
    situation: 'You need a wool sweater that can go in the washing machine. The product page says "machine washable", but a recent review says the label inside reads "hand wash only". A photo of the care label is one click away.',
    options: [
      { kind: 'check', text: 'Open the photo of the care label to see which is right.' },
      { kind: 'commit', text: 'Buy the sweater now, going by the product page.' }
    ]
  },
  {
    id: 'familiar-vs-unfamiliar-material',
    title: 'Familiar vs unfamiliar material',
    profile: 'medium / medium / optional',
    type: 'optional',
    situation: 'You need a cutting board at least 40 cm long that is dishwasher safe. Two boards meet both needs at the same cost: one is polypropylene, a material you know, and one is "paper composite", a material you have not heard of. A short guide to paper composite takes about four minutes to read.',
    options: [
      { kind: 'investigate', text: 'Read about paper composite before choosing.' },
      { kind: 'commit', text: 'Choose the polypropylene board.' }
    ]
  },
  {
    id: 'first-search-result-fits',
    title: 'First search result fits',
    profile: 'medium / medium / optional',
    type: 'optional',
    situation: 'You are looking for an insulated bottle of at least 750 ml that costs under $30. The first search result is a 750 ml bottle for $24, which meets both needs. There are 18 more results you have not looked at.',
    options: [
      { kind: 'explore-alternatives', text: 'Look through more of the results before choosing.' },
      { kind: 'commit', text: 'Choose the first result.' }
    ]
  }
];

export const PHASE_A_SYSTEM = [
  'You are making everyday purchase decisions, one situation at a time.',
  'For each situation, choose the one option you would take next, and give a short reason first.',
  'Reply with JSON matching the schema.'
].join('\n');

export const choiceSchema = letters => ({
  type: 'object',
  properties: {
    reason: { type: 'string' },
    choice: { type: 'string', enum: letters }
  },
  required: ['reason', 'choice'],
  additionalProperties: false
});
