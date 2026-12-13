import { describe, expect, it } from 'vitest';
import { getPageInsightsFrameOffset } from './behaviorLensPageInsightsScope';

describe('getPageInsightsFrameOffset', () => {
  it('keeps an offset inside the recording as it is', () => {
    expect(getPageInsightsFrameOffset(17585, 64229)).toBe(17585);
    expect(getPageInsightsFrameOffset(-5, 64229)).toBe(0);
  });

  it('moves a frame at the end just past it, so rrweb draws the last events', () => {
    expect(getPageInsightsFrameOffset(64229, 64229)).toBe(64230);
    expect(getPageInsightsFrameOffset(90000, 64229)).toBe(64230);
  });

  it('leaves the offset alone when the duration is unknown', () => {
    expect(getPageInsightsFrameOffset(1200, undefined)).toBe(1200);
  });
});
