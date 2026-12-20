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
  closeStudy: vi.fn(),
  createStudy: vi.fn(),
  getActiveProject: () => 'demo-shop',
  getStudy: vi.fn(),
  listAttempts: vi.fn(),
  listStudies: vi.fn(),
  listTasks: vi.fn()
}));

vi.mock('../../services/BehaviorLensService', () => service);

const { default: StudiesPage } = await import('./StudiesPage');
const { default: StudyPage } = await import('./StudyPage');
const { default: NewStudyPage } = await import('./NewStudyPage');
const { attemptDuration, loadStudyAttempts } = await import('./studyHelpers');

const STUDY = {
  id: 'e1',
  name: 'Shop study',
  consent_text: 'You are recorded.',
  task_ids: ['t1', 't2'],
  task_versions: [3, 1],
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

const renderStudies = () => render(
  <MantineProvider theme={theme} env="test">
    <MemoryRouter initialEntries={['/app/p/demo-shop/studies']}>
      <Route exact path="/app/p/:projectRef/studies" component={StudiesPage} />
    </MemoryRouter>
  </MantineProvider>
);

const renderNewStudy = () => render(
  <MantineProvider theme={theme} env="test">
    <MemoryRouter initialEntries={['/app/p/demo-shop/studies/new']}>
      <Route exact path="/app/p/:projectRef/studies/new" component={NewStudyPage} />
      <Route path="/app/p/:projectRef/studies" render={({ location }) => <output>{location.pathname}</output>} />
    </MemoryRouter>
  </MantineProvider>
);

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
  service.listStudies.mockResolvedValue({ items: [STUDY], total: 1 });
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

  it('shows how long an attempt took', () => {
    expect(attemptDuration(attempt('a'))).toBe('1:05');
    expect(attemptDuration(attempt('a', { ended_at: null }))).toBe('');
  });
});

describe('StudyPage', () => {
  it('only shows an open study, and closes it for good', async () => {
    renderStudy(STUDY);
    service.closeStudy.mockResolvedValue({ ...STUDY, status: 'closed' });
    expect(await screen.findByRole('heading', { name: 'Shop study' })).toBeTruthy();
    expect(screen.getByText('1. Buy the lamp')).toBeTruthy();
    expect(screen.getByLabelText('Participant link', { selector: 'input' }).value)
      .toBe(`${window.location.origin}/study/abc`);
    fireEvent.click(screen.getByRole('button', { name: 'Close study' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close study' }));
    await waitFor(() => expect(service.closeStudy).toHaveBeenCalledWith('e1'));
    // No link to send any more, and no way back.
    await waitFor(() => expect(screen.queryByText('Participant link')).toBeNull());
    expect(screen.queryByRole('button', { name: /^(Open|Close) study$/ })).toBeNull();
  });

  it('says when the study could not be closed, and leaves it open', async () => {
    renderStudy(STUDY);
    service.closeStudy.mockRejectedValue(new Error('down'));
    fireEvent.click(await screen.findByRole('button', { name: 'Close study' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close study' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The study could not be closed. Try again.');
    expect(screen.getByText('Participant link')).toBeTruthy();
  });

  it('lists how people did, and which version of each task they get', async () => {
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
    expect(screen.getAllByTestId('study-task').map(node => node.firstChild.textContent)).toEqual([
      '1. Buy the lamp', '2. Find the umbrella'
    ]);
    // Only the task edited since says which version people still get.
    expect(screen.getAllByTestId('study-task-version').map(node => node.getAttribute('aria-label'))).toEqual([
      'Version 1. Edited since, now at version 3. Participants still get version 1.'
    ]);
  });
});

describe('NewStudyPage', () => {
  it('adds tasks in order, swaps in place, and clears via + Add task, then opens once confirmed', async () => {
    service.createStudy.mockResolvedValue({ ...STUDY, id: 'e2', task_ids: ['t2'] });
    renderNewStudy();
    const nameInput = await screen.findByLabelText(/^Name/);
    // Everything missing is marked at once, and nothing is asked yet.
    fireEvent.click(screen.getByRole('button', { name: 'Open study' }));
    expect(screen.getAllByRole('alert').map(node => node.textContent)).toEqual([
      'Enter a name.', 'Write the consent text.', 'Add at least one task.'
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.change(nameInput, { target: { value: 'Lamp checkout' } });
    fireEvent.change(screen.getByLabelText(/^Consent text/), { target: { value: ' You are recorded. ' } });
    // First click picks the top task; second click picks the next available one below it.
    fireEvent.click(screen.getByRole('button', { name: '+ Add task' }));
    expect(screen.getByRole('combobox', { name: 'Task 1' }).textContent).toContain('Buy the lamp');
    fireEvent.click(screen.getByRole('button', { name: '+ Add task' }));
    expect(screen.getByRole('combobox', { name: 'Task 2' }).textContent).toContain('Find the umbrella');
    expect(screen.queryByRole('button', { name: '+ Add task' })).toBeNull();

    // Clear all, re-add the top task, and swap it in-place before submitting.
    fireEvent.click(screen.getByRole('button', { name: 'Clear all tasks' }));
    expect(screen.queryAllByTestId('study-task')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: '+ Add task' }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Task 1' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Find the umbrella' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open study' }));
    const dialog = await screen.findByRole('dialog', { name: 'Open this study?' });
    expect(service.createStudy).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Open study' }));
    // On to the study's own page, without asking about leaving.
    expect(await screen.findByText('/app/p/demo-shop/studies/e2')).toBeTruthy();
    expect(service.createStudy).toHaveBeenCalledWith({
      name: 'Lamp checkout', consentText: 'You are recorded.', taskIds: ['t2']
    });
  });

  it('keeps what was entered when the study cannot be opened', async () => {
    service.createStudy.mockRejectedValue({
      response: { status: 422, data: { errorCode: 'STUDY_NOT_READY', message: 'Not an allowed site.' } }
    });
    renderNewStudy();
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Lamp checkout' } });
    fireEvent.change(screen.getByLabelText(/^Consent text/), { target: { value: 'You are recorded.' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Add task' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open study' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Open study' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Not an allowed site.');
    expect(screen.getByLabelText(/^Name/).value).toBe('Lamp checkout');
  });

  it('asks before discarding what was entered, and not when nothing was', async () => {
    renderNewStudy();
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Half typed' } });
    fireEvent.click(screen.getByRole('link', { name: 'Back to Studies' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Discard this study?' }))
      .getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText(/^Name/).value).toBe('Half typed');

    fireEvent.click(screen.getByRole('link', { name: 'Back to Studies' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Discard this study?' }))
      .getByRole('button', { name: 'Discard' }));
    expect(await screen.findByText('/app/p/demo-shop/studies')).toBeTruthy();

    cleanup();
    renderNewStudy();
    await screen.findByLabelText(/^Name/);
    fireEvent.click(screen.getByRole('link', { name: 'Back to Studies' }));
    expect(await screen.findByText('/app/p/demo-shop/studies')).toBeTruthy();
    expect(service.createStudy).not.toHaveBeenCalled();
  });
});

describe('StudiesPage', () => {
  it('lists studies with status, task chips and overflow count, and searches by study or task', async () => {
    service.listTasks.mockResolvedValue({
      items: [
        { id: 't1', title: 'Buy the lamp', version: 3 },
        { id: 't2', title: 'Find the umbrella', version: 1 },
        { id: 't3', title: 'Apply coupon', version: 1 },
        { id: 't4', title: 'Check shipping', version: 1 }
      ],
      total: 4
    });
    service.listStudies.mockResolvedValue({
      items: [
        { ...STUDY, id: 'e1', name: 'Shop study', task_ids: ['t1', 't2', 't3', 't4'], participant_count: 3, status: 'open' },
        { ...STUDY, id: 'e2', name: 'Cart study', task_ids: ['t2'], participant_count: 0, status: 'closed' }
      ],
      total: 2
    });
    renderStudies();

    const link = await screen.findByRole('link', { name: 'Shop study' });
    expect(link.getAttribute('href')).toBe('/app/p/demo-shop/studies/e1');
    const firstRow = screen.getByTestId('study-e1');
    expect(within(firstRow).getByText('Open')).toBeTruthy();
    expect(within(firstRow).getByText(/^4 tasks · 3 participants/)).toBeTruthy();
    expect(within(firstRow).getByTitle('Task 1: Buy the lamp')).toBeTruthy();
    expect(within(firstRow).getByTitle('Task 3: Apply coupon')).toBeTruthy();
    expect(within(firstRow).getByText('+1 more')).toBeTruthy();

    const search = screen.getByRole('searchbox', { name: 'Search studies' });
    fireEvent.change(search, { target: { value: 'coupon' } });
    expect(screen.getByTestId('study-e1')).toBeTruthy();
    expect(screen.queryByTestId('study-e2')).toBeNull();

    fireEvent.change(search, { target: { value: 'does not exist' } });
    expect(screen.getByRole('status').textContent).toBe('No studies match “does not exist”.');
  });

  it('still lists studies when task titles cannot be loaded', async () => {
    service.listTasks.mockRejectedValueOnce(new Error('tasks down'));
    service.listStudies.mockResolvedValue({ items: [STUDY], total: 1 });
    renderStudies();
    expect(await screen.findByRole('link', { name: 'Shop study' })).toBeTruthy();
    expect(screen.getByText('2 tasks · 0 participants')).toBeTruthy();
  });

  it('says when studies cannot be loaded, and retries into the empty state', async () => {
    service.listStudies
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ items: [], total: 0 });
    renderStudies();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No studies yet')).toBeTruthy();
  });
});
