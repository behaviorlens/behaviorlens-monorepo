import { describe, expect, it } from 'vitest';
import {
  criteriaChips, criteriaFromGroup, criteriaProblems, criteriaRules, criteriaText, emptyGroup,
  groupFromCriteria,
  newProperty, newRule, replaceRuleInGroup, ruleFromApi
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
      { type: 'all', rules: [order, cart, click] }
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
    expect(problemsOf(event({ properties: [{ ...newProperty('room_type'), text: 'deluxe' }] }))).toEqual([]);
    expect(problemsOf(event({ properties: [{ ...newProperty(), text: 'deluxe' }] }))).toHaveLength(1);
    expect(problemsOf(event({ properties: [{ ...newProperty('RoomType'), text: 'deluxe' }] }))).toHaveLength(1);
    expect(problemsOf(event({ properties: [{ ...newProperty('first_name'), text: 'Jo' }] }))).toHaveLength(1);
  });

  it('reads as a sentence', () => {
    expect(criteriaText(criteria({ type: 'all', rules: [cart, click, order] }))).toBe(
      'Opened a page whose path is /cart and Clicked #pay and The site reported order_placed '
      + 'where product_ids contains p9 and total is 49.5 and step is true'
    );
    expect(criteriaText(criteria({ type: 'any', rules: [cart, click] }))).toBe(
      'Opened a page whose path is /cart or Clicked #pay'
    );
  });

  it('builds compact rule chips for the tasks list', () => {
    expect(criteriaChips(criteria({ type: 'all', rules: [cart, click, order] }))).toEqual([
      'Path is /cart',
      'Click: #pay',
      'Site event: order_placed'
    ]);
    expect(criteriaChips(null)).toEqual([]);
  });

  it('gives each rule of a version in full, and says when one is enough', () => {
    const whole = 'Site event: order_placed where product_ids contains p9 and total is 49.5 and step is true';
    expect(criteriaRules(criteria(order))).toEqual({ anyOf: false, labels: [whole] });
    expect(criteriaRules(criteria({ type: 'all', rules: [cart, click] })))
      .toEqual({ anyOf: false, labels: ['Path is /cart', 'Click: #pay'] });
    expect(criteriaRules(criteria({ type: 'any', rules: [cart, { type: 'all', rules: [click, order] }] })))
      .toEqual({ anyOf: true, labels: ['Path is /cart', `Click: #pay and ${whole}`] });
    expect(criteriaRules(null)).toEqual({ anyOf: false, labels: [] });
  });

  it('replaces a rule in place while keeping its id and siblings', () => {
    const first = newRule('url_matches');
    const second = newRule('custom_event');
    const root = { ...emptyGroup(), rules: [first, second] };

    const updated = replaceRuleInGroup(root, first.id, ruleFromApi(click));
    expect(updated.rules[0]).toMatchObject({ id: first.id, type: 'interaction_occurred', selector: '#pay' });
    expect(updated.rules[1]).toEqual(second);

    const updatedSecond = replaceRuleInGroup(updated, second.id, ruleFromApi(order));
    expect(updatedSecond.rules[1]).toMatchObject({
      id: second.id,
      type: 'custom_event',
      name: 'order_placed'
    });
    expect(updatedSecond.rules[1].properties).toHaveLength(3);
  });
});
