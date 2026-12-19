import {
  cleanup, fireEvent, render, screen, within
} from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter } from 'react-router-dom';
import {
  afterEach, beforeAll, beforeEach, describe, expect, it, vi
} from 'vitest';
import { theme } from '../../ui/theme';

const service = vi.hoisted(() => ({
  getActiveProject: () => 'demo-shop',
  listAttemptEvaluations: vi.fn(),
  listAttempts: vi.fn(),
  listReviewUsers: vi.fn(),
  listSessionSignals: vi.fn(),
  listTasks: vi.fn()
}));

vi.mock('../../services/BehaviorLensService', () => service);

const { default: SessionEvaluationPanel } = await import('./SessionEvaluationPanel');
const { signalCountsText, signalText } = await import('./evaluationText');
const { matchesClientFilters, readSessionFilterValues } = await import('../sessions/behaviorLensSessionFilters');
const { buildSavedFilterFilters } = await import('../saved-filters/behaviorLensSavedFilters');
const { getListReturnPath } = await import('../shared/behaviorLensPaths');

const result = changes => ({
  task_version: 1,
  outcome: 'failure',
  reason: 'gave_up',
  recording_complete: true,
  evaluated_at: '2026-12-15T10:02:00Z',
  evaluator_version: 1,
  checks: [
    {
      criteria: 'success', path: '0', description: 'Opened the cart', met: true, evidence: { replay_time_ms: 8000 }
    },
    {
      criteria: 'success', path: '1', description: 'Placed an order', met: false, evidence: null
    },
    {
      criteria: 'failure', path: '', description: 'Opened the help page', met: false, evidence: null
    }
  ],
  ...changes
});
const ATTEMPT = {
  id: 'a1',
  task_id: 't1',
  task_title: 'Buy the lamp',
  task_version: 1,
  started_at: '2026-12-15T10:00:00Z',
  end_reason: 'gave_up',
  evaluation: result()
};
const RAGE = {
  kind: 'rage_click',
  attempt_id: 'a1',
  page_url: 'http://shop.test/cart',
  replay_time_ms: 9000,
  duration_ms: 300,
  count: 5,
  events: []
};

const onSeek = vi.fn();
const renderPanel = () => render(
  <MantineProvider theme={theme} env="test">
    <MemoryRouter><SessionEvaluationPanel sessionId="s1" onSeek={onSeek} /></MemoryRouter>
  </MantineProvider>
);

beforeAll(() => {
  window.matchMedia ||= () => ({
    matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}
  });
});

beforeEach(() => {
  Object.values(service).forEach(value => value?.mockReset?.());
  onSeek.mockReset();
  service.listAttempts.mockResolvedValue({ items: [ATTEMPT], total: 1 });
  service.listSessionSignals.mockResolvedValue({ ready: true, items: [] });
});

afterEach(cleanup);

describe('SessionEvaluationPanel', () => {
  it('shows why an attempt failed, and plays the replay from its evidence', async () => {
    service.listSessionSignals.mockResolvedValue({
      ready: true,
      items: [RAGE, {
        ...RAGE, kind: 'quick_exit', attempt_id: null, replay_time_ms: 12_000
      }]
    });
    renderPanel();
    const attempt = await screen.findByTestId('evaluation-a1');
    expect(within(attempt).getByTestId('outcome-badge').textContent).toBe('Failure');
    expect(within(attempt).getAllByTestId('evaluation-check').map(row => row.dataset.met))
      .toEqual(['true', 'false', 'false']);
    expect(within(attempt).getByText(/5 quick clicks in one place on \/cart/)).toBeTruthy();
    expect(screen.getByText('Signs of trouble outside the attempts')).toBeTruthy();
    fireEvent.click(within(attempt).getByRole('button', { name: 'Jump replay to 00:08' }));
    expect(onSeek).toHaveBeenCalledWith(8000);
  });

  it('keeps the results from before the task changed', async () => {
    const current = result({ task_version: 2 });
    service.listAttempts.mockResolvedValue({ items: [{ ...ATTEMPT, evaluation: current }], total: 1 });
    service.listAttemptEvaluations.mockResolvedValue({
      items: [current, result({ outcome: 'success', reason: 'criteria_met' })], total: 2
    });
    renderPanel();
    expect(await screen.findByText(/Done under version 1 of the task, graded by version 2/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Earlier results' }));
    const earlier = await screen.findByRole('list', { name: 'Earlier results' });
    expect(earlier.textContent).toMatch(/^SuccessVersion 1/);
  });

  it('shows signals for a visit that was no attempt', async () => {
    service.listAttempts.mockResolvedValue({ items: [], total: 0 });
    service.listSessionSignals.mockResolvedValue({ ready: true, items: [{ ...RAGE, attempt_id: null }] });
    renderPanel();
    expect(await screen.findByText(/was not an attempt at a task/)).toBeTruthy();
    expect(screen.getByText('Rage click')).toBeTruthy();
  });

  it('says what it is still waiting for, and what could not be loaded', async () => {
    service.listAttempts.mockResolvedValue({
      items: [{ ...ATTEMPT, end_reason: null, evaluation: null }], total: 1
    });
    service.listSessionSignals.mockResolvedValue({ ready: false, items: [] });
    renderPanel();
    expect(await screen.findByText(/It is still going on/)).toBeTruthy();
    expect(screen.getByText(/appear here once the visit has ended/)).toBeTruthy();
    cleanup();
    service.listAttempts.mockRejectedValue(new Error('down'));
    renderPanel();
    expect((await screen.findByRole('alert')).textContent).toContain('could not be loaded');
  });
});

describe('outcomes in the session list', () => {
  const session = {
    attempts: [{ task_id: 't1', outcome: 'failure' }, { task_id: 't2', outcome: 'success' }]
  };

  it('needs one attempt to match both the task and the outcome', () => {
    expect(matchesClientFilters(session, { task: 't1', outcome: 'failure' })).toBe(true);
    expect(matchesClientFilters(session, { task: 't1', outcome: 'success' })).toBe(false);
    expect(matchesClientFilters(session, { outcome: 'success' })).toBe(true);
    expect(matchesClientFilters({ attempts: [] }, { task: 't1' })).toBe(false);
    expect(matchesClientFilters({}, {})).toBe(true);
  });

  it('keeps both in the address and in Saved Filters', () => {
    const both = { task: 't1', outcome: 'success' };
    expect(readSessionFilterValues('?task=t1&outcome=success')).toEqual(both);
    expect(readSessionFilterValues('?outcome=nonsense')).toEqual({});
    expect(buildSavedFilterFilters('?task=t1&outcome=success')).toEqual(both);
    expect(buildSavedFilterFilters('?outcome=nonsense')).toEqual({});
  });

  it('returns to a study page only within the project', () => {
    const study = `/studies/${'a'.repeat(36)}`;
    expect(getListReturnPath(`/app/p/demo-shop${study}`)).toBe(`/app/p/demo-shop${study}`);
    expect(getListReturnPath(`/app/p/other${study}`)).toBe('/app/p/demo-shop');
    expect(getListReturnPath('/app/p/demo-shop/studies/../x')).toBe('/app/p/demo-shop');
  });
});

describe('signal words', () => {
  it('counts and describes', () => {
    expect(signalCountsText({ rage_click: 1, inactivity: 2, dead_click: 0 })).toBe('1 rage click, 2 long pauses');
    expect(signalCountsText(null)).toBe('');
    expect(signalText({ kind: 'inactivity', duration_ms: 12_400, page_url: null })).toEqual({
      title: 'Long pause', detail: 'Nothing happened for 12 s.'
    });
  });
});
