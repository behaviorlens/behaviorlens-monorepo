import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { clusterRageClickZones } from '../shared/behaviorLensEvents';
import { buildInactivityGaps } from './behaviorLensInactivity';

// The server finds the same signals (backend/app/signals.py) and is tested on the same file.
const file = path.resolve(__dirname, '../../../../fixtures/signals/cases.json');
const CASES = JSON.parse(readFileSync(file, 'utf8'));

describe('signals the server also finds', () => {
  it.each(CASES.map(item => [item.name, item]))('%s', (name, item) => {
    const start = item.events[0].timestamp;
    expect(clusterRageClickZones(item.events).map(zone => ({
      start_ms: zone.startTs - start, end_ms: zone.endTs - start, count: zone.count
    }))).toEqual(item.rage_clicks);
    expect(buildInactivityGaps(item.events).map(gap => ({
      start_ms: gap.startMs, end_ms: gap.endMs
    }))).toEqual(item.inactivity);
  });
});
