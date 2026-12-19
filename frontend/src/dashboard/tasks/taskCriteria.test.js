import { describe, expect, it } from 'vitest';
import {
  criteriaFromGroup, criteriaProblems, criteriaText, emptyGroup, groupFromCriteria, newProperty, newRule
} from './taskCriteria';

const order = {
  type: 'custom_event',
  name: 'order_placed',
  properties: [
    { name: 'product_ids', match: 'contains', value: 'p9' },
    { name: 'total', match: 'equals', value: 49.5 },
    { name: 'step', match: 'equals', value: true }
  ]
};
const cart = {
  type: 'url_matches', part: 'path', match: 'equals', value: '/cart'
};
const click = { type: 'interaction_occurred', interaction: 'click', selector: '#pay' };
const criteria = rule => ({ schema_version: 1, rule });

const problemsOf = rule => Object.values(criteriaProblems({ ...emptyGroup(), rules: [rule] }));

describe('task criteria', () => {
  it('sends back exactly what it was given, so renaming a task makes no new version', () => {
    [
      cart,
      click,
      order,
      { type: 'any', rules: [cart] },
      { type: 'all', rules: [order, { type: 'any', rules: [cart, click] }] }
    ].forEach(rule => {
      expect(criteriaFromGroup(groupFromCriteria(criteria(rule)))).toEqual(criteria(rule));
    });
    expect(criteriaFromGroup(groupFromCriteria(null))).toBeNull();
  });

  it('sends a lone rule bare, and several as a group', () => {
    const typed = { ...newRule('url_matches'), value: ' /cart ' };
    const group = { ...emptyGroup(), rules: [typed] };
    expect(criteriaFromGroup(group)).toEqual(criteria(cart));
    expect(criteriaFromGroup({ ...group, rules: [typed, typed] }).rule.type).toBe('all');
  });

  it('keeps the kind of a property value', () => {
    const rule = {
      ...newRule('custom_event'),
      name: 'order_placed',
      properties: [
        { ...newProperty('item_count'), text: '2' },
        { ...newProperty('plan'), text: '2' },
        { ...newProperty('step'), kind: 'yes_no', text: 'false' }
      ]
    };
    expect(criteriaFromGroup({ ...emptyGroup(), rules: [rule] }).rule.properties).toEqual([
      { name: 'item_count', match: 'equals', value: 2 },
      { name: 'plan', match: 'equals', value: '2' },
      { name: 'step', match: 'equals', value: false }
    ]);
  });

  it('says what is wrong with an unfinished rule', () => {
    const url = changes => ({ ...newRule('url_matches'), ...changes });
    const event = changes => ({ ...newRule('custom_event'), name: 'order_placed', ...changes });
    expect(problemsOf(url({ value: '/cart' }))).toEqual([]);
    expect(problemsOf(url({ value: '' }))).toHaveLength(1);
    expect(problemsOf(url({ value: 'cart' }))).toEqual(['Paths start with /, such as /cart.']);
    expect(problemsOf(url({ value: 'cart', match: 'contains' }))).toEqual([]);
    expect(problemsOf(url({ value: '/a?b=1' }))).toHaveLength(1);
    expect(problemsOf(url({ part: 'url', value: 'shop.test' }))).toHaveLength(1);
    expect(problemsOf(newRule('interaction_occurred'))).toHaveLength(1);
    expect(problemsOf(event({ name: 'Order placed' }))).toHaveLength(1);
    expect(problemsOf(event({}))).toEqual([]);
    expect(problemsOf(event({ properties: [newProperty('total')] }))).toEqual(['Enter a value for total.']);
    expect(problemsOf(event({ properties: [{ ...newProperty('total'), text: 'many' }] }))).toHaveLength(1);
    expect(problemsOf(event({ properties: [{ ...newProperty('plan'), text: 'two words' }] }))).toHaveLength(1);
    // Nested groups are looked into, and an empty one is a problem itself.
    expect(problemsOf({ ...emptyGroup(), rules: [url({ value: '' })] })).toHaveLength(1);
    expect(problemsOf(emptyGroup())).toHaveLength(1);
  });

  it('reads as a sentence', () => {
    expect(criteriaText(criteria({ type: 'all', rules: [cart, { type: 'any', rules: [click, order] }] }))).toBe(
      'Opened a page whose path is /cart and (Clicked #pay or The site reported order_placed '
      + 'where product_ids contains p9 and total is 49.5 and step is true)'
    );
  });
});
