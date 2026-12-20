import { describe, expect, it } from 'vitest';
import { addSignalsToActivity } from './activitySignals';

const click = (timestamp, changes = {}) => ({
  id: `c${timestamp}`, isRageClick: false, kind: 'click', label: 'Clicked “Pay”', timestamp, ...changes
});
const signal = (kind, pageUrl, ...moments) => ({
  kind, page_url: pageUrl, events: moments.map(moment => ({ timestamp_ms: moment }))
});

describe('addSignalsToActivity', () => {
  it('marks the clicks that nothing answered, on their own rows', () => {
    const items = [
      click(1000), click(2000), click(3000, { isRageClick: true, label: 'Rage clicked “Pay”' }),
      { ...click(1000), id: 's', kind: 'scroll', label: 'Scrolled down' }
    ];
    const log = addSignalsToActivity(items, [signal('dead_click', null, 1000, 3000)]);
    expect(log.map(item => item.label).sort()).toEqual([
      'Clicked “Pay”', 'Dead click on “Pay”', 'Rage clicked “Pay” · Dead click', 'Scrolled down'
    ]);
  });

  it('adds rows for going back and leaving soon, when they happened', () => {
    const log = addSignalsToActivity([click(1000), click(9000)], [
      signal('backtrack', 'http://shop.test/cart', 500, 5000),
      signal('quick_exit', null, 9500),
      signal('rage_click', null, 1000),
      signal('inactivity', null, 1000, 9000)
    ]);
    expect(log.map(item => item.label)).toEqual([
      'Clicked “Pay”', 'Went back to /cart', 'Clicked “Pay”', 'Left soon after opening the last page'
    ]);
    expect(log[1].timestamp).toBe(5000);
  });

  it('leaves the log as it is without signals', () => {
    const items = [click(1000)];
    expect(addSignalsToActivity(items, [])).toBe(items);
  });
});
