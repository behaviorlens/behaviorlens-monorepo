import {
  cleanup, fireEvent, render, screen, waitFor, within
} from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter, Route } from 'react-router-dom';
import {
  afterEach, beforeAll, beforeEach, describe, expect, it, vi
} from 'vitest';
import { theme } from '../../ui/theme';

const service = vi.hoisted(() => ({
  createStudy: vi.fn(),
  deleteStudy: vi.fn(),
  getActiveProject: () => 'demo-shop',
  getStudy: vi.fn(),
  listAttempts: vi.fn(),
  listTasks: vi.fn(),
  updateStudy: vi.fn()
}));

vi.mock('../../services/BehaviorLensService', () => service);

const { default: StudyPage } = await import('./StudyPage');
const { attemptDuration, inconclusiveShare, loadStudyAttempts } = await import('./studyHelpers');

const STUDY = {
  id: 'e1',
  name: 'Shop study',
  consent_text: 'You are recorded.',
  task_ids: ['t1', 't2'],
  task_versions: [null, null],
  status: 'open',
  link_token: 'abc',
  participant_count: 0
};
const attempt = (id, changes) => ({
  id,
  task_id: 't1',
  task_title: 'Buy the lamp',
  participant_id: 'p1',
  session_id: `s-${id}`,
  started_at: '2026-12-15T10:00:00Z',
  ended_at: '2026-12-15T10:01:05Z',
  end_reason: 'done',
  evaluation: { outcome: 'success', reason: 'criteria_met' },
  signals: {},
  ...changes
});

const renderStudy = study => {
  service.getStudy.mockResolvedValue(study);
  return render(
    <MantineProvider theme={theme} env="test">
      <MemoryRouter initialEntries={['/app/p/demo-shop/studies/e1']}>
        <Route exact path="/app/p/:projectRef/studies/:studyId" component={StudyPage} />
      </MemoryRouter>
    </MantineProvider>
  );
};

beforeAll(() => {
  window.matchMedia ||= () => ({
    matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}
  });
  window.ResizeObserver ||= class {
    observe() {}

    unobserve() {}

    disconnect() {}
  };
});

beforeEach(() => {
  Object.values(service).forEach(value => value?.mockReset?.());
  service.listTasks.mockResolvedValue({
    items: [{ id: 't1', title: 'Buy the lamp', version: 3 }, { id: 't2', title: 'Find the umbrella', version: 1 }], total: 2
  });
  service.listAttempts.mockResolvedValue({ items: [], total: 0 });
});

afterEach(cleanup);

describe('study results', () => {
  it('reads every page of attempts, once each', async () => {
    service.listAttempts
      .mockResolvedValueOnce({ items: [{ id: 'a' }, { id: 'b' }], total: 3 })
      .mockResolvedValueOnce({ items: [{ id: 'b' }], total: 3 });
    expect((await loadStudyAttempts('e1')).map(item => item.id)).toEqual(['a', 'b']);
    expect(service.listAttempts.mock.calls.map(([query]) => query.offset)).toEqual([0, 2]);
  });

  it('counts inconclusive results among the graded ones only', () => {
    const graded = outcome => attempt('x', { evaluation: outcome ? { outcome } : null });
    expect(inconclusiveShare(
      ['success', 'inconclusive', 'failure', 'failure', null].map(graded)
    )).toBe(25);
    expect(inconclusiveShare([graded(null)])).toBeNull();
  });

  it('shows how long an attempt took', () => {
    expect(attemptDuration(attempt('a'))).toBe('1:05');
    expect(attemptDuration(attempt('a', { ended_at: null }))).toBe('');
  });
});

describe('StudyPage', () => {
  it('opens a draft with what is in the form', async () => {
    renderStudy({ ...STUDY, status: 'draft' });
    service.updateStudy.mockResolvedValue(STUDY);
    await screen.findByLabelText(/^Name/);
    expect(screen.queryByText('Participant link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Move Find the umbrella up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save and open' }));
    await waitFor(() => expect(service.updateStudy).toHaveBeenCalledWith('e1', {
      name: 'Shop study', consentText: 'You are recorded.', taskIds: ['t2', 't1'], status: 'open'
    }));
    expect((await screen.findByLabelText('Participant link', { selector: 'input' })).value)
      .toBe(`${window.location.origin}/study/abc`);
  });

  it('closes with the stored values, not with unsaved edits', async () => {
    renderStudy(STUDY);
    service.updateStudy.mockResolvedValue({ ...STUDY, status: 'closed' });
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Half typed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close study' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close study' }));
    await waitFor(() => expect(service.updateStudy).toHaveBeenCalledWith('e1', {
      name: 'Shop study', consentText: 'You are recorded.', taskIds: ['t1', 't2'], status: 'closed'
    }));
  });

  it('fixes the tasks and consent once people took part, and lists how they did', async () => {
    service.listAttempts.mockResolvedValue({
      total: 3,
      items: [
        attempt('c', {
          participant_id: 'p2',
          started_at: '2026-12-15T12:00:00Z',
          end_reason: null,
          ended_at: null,
          evaluation: null,
          signals: null
        }),
        attempt('b', {
          task_id: 't2',
          task_title: 'Find the umbrella',
          started_at: '2026-12-15T11:00:00Z',
          ended_at: '2026-12-15T11:00:09Z',
          evaluation: { outcome: 'failure', reason: 'gave_up' },
          signals: { rage_click: 2, dead_click: 0 }
        }),
        attempt('a')
      ]
    });
    renderStudy({ ...STUDY, participant_count: 2, task_versions: [1, 1] });
    const rows = within(await screen.findByRole('table', { name: 'Attempts' })).getAllByRole('row').slice(1);
    // Who, task, outcome, time, signals.
    expect(rows.map(row => [...row.children].slice(0, 5).map(cell => cell.textContent))).toEqual([
      ['Participant 2', 'Buy the lamp', 'In progress', '', ''],
      ['Participant 1', 'Find the umbrella', 'Failure', '0:09', '2 rage clicks'],
      ['Participant 1', 'Buy the lamp', 'Success', '1:05', '']
    ]);
    expect(within(rows[1]).getByRole('link').getAttribute('href')).toBe(
      '/app/p/demo-shop/s-b?rail=taskEvaluation&returnTo=%2Fapp%2Fp%2Fdemo-shop%2Fstudies%2Fe1'
    );
    expect(screen.getByLabelText(/^Consent text/).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull();
    // Only the task edited since says which version people still get.
    expect(screen.getAllByTestId('study-task-version').map(node => node.textContent.trim())).toEqual([
      'Edited since: participants still get version 1, the task is at version 3.'
    ]);
    expect(screen.queryByRole('button', { name: 'Delete study' })).toBeNull();
  });
});
