import { describe, expect, it } from 'vitest';
import { derivePageViews } from './behaviorLensPageViews';

const meta = (timestamp, href) => ({
  type: 4, timestamp, data: { href, width: 1024, height: 768 }
});
const snapshot = (timestamp, id = 1) => ({
  type: 2, timestamp, data: { node: { id, type: 0, childNodes: [] }, initialOffset: { left: 0, top: 0 } }
});
const mutation = timestamp => ({
  type: 3, timestamp, data: { source: 0, adds: [], removes: [], texts: [], attributes: [] }
});

describe('derivePageViews', () => {
  it('ends a page view before the next page\'s Meta event, where rrweb stops drawing it', () => {
    const views = derivePageViews([
      meta(1000, 'http://shop.test/'),
      snapshot(1002),
      mutation(1900),
      meta(18586, 'http://shop.test/products'),
      snapshot(18588),
      mutation(19000)
    ]);

    expect(views.map(view => [view.startTimestamp, view.endTimestamp])).toEqual([
      [1002, 18585],
      [18588, 19000]
    ]);
    expect(views[0].endOffset).toBe(17585);
    expect(views[0]).not.toHaveProperty('boundaryTimestamp');
  });

  it('ends a page view before the next snapshot when that snapshot has no Meta event', () => {
    const views = derivePageViews([
      meta(1000, 'http://shop.test/'),
      snapshot(1002),
      snapshot(5000),
      mutation(6000)
    ]);

    expect(views.map(view => view.endTimestamp)).toEqual([4999, 6000]);
  });
});
