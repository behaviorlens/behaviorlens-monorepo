import {
  cleanup, fireEvent, render, screen, waitFor, within
} from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter, Route, Switch } from 'react-router-dom';
import {
  afterEach, beforeAll, beforeEach, describe, expect, it, vi
} from 'vitest';
import { theme } from '../../ui/theme';

const service = vi.hoisted(() => ({
  createTask: vi.fn(),
  deleteTask: vi.fn(),
  getActiveProject: () => 'demo-shop',
  getProject: vi.fn(),
  getTask: vi.fn(),
  listRecordedRules: vi.fn(),
  listSessions: vi.fn(),
  listTasks: vi.fn(),
  listTaskVersions: vi.fn(),
  tryCriteria: vi.fn(),
  updateTask: vi.fn()
}));

vi.mock('../../services/BehaviorLensService', () => service);

const { default: TaskPage } = await import('./TaskPage');
const { default: TasksPage } = await import('./TasksPage');

const RULE = {
  type: 'url_matches', part: 'path', match: 'equals', value: '/cart'
};
const TASK = {
  id: 't1',
  title: 'Open the cart',
  instructions: 'Find the cart.',
  start_url: 'http://localhost:5174/',
  success_criteria: { schema_version: 1, rule: RULE },
  failure_criteria: null,
  time_limit_seconds: 90,
  version: 1
};

const renderAt = path => render(
  <MantineProvider theme={theme} env="test">
    <MemoryRouter initialEntries={[path]}>
      <Switch>
        <Route exact path="/app/p/:projectRef/tasks" component={TasksPage} />
        <Route exact path={['/app/p/:projectRef/tasks/new', '/app/p/:projectRef/tasks/:taskId']} component={TaskPage} />
      </Switch>
    </MemoryRouter>
  </MantineProvider>
);
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = name => fireEvent.click(screen.getByRole('button', { name }));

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
  service.getProject.mockResolvedValue({
    site_url: 'http://localhost:5174', allowed_origins: ['http://localhost:5174']
  });
  service.getTask.mockResolvedValue(TASK);
  service.listTaskVersions.mockResolvedValue({ items: [{ ...TASK, created_at: '2026-12-15T10:00:00Z' }] });
  service.listSessions.mockResolvedValue({ sessions: [], total: 0 });
  service.listTasks.mockResolvedValue({ items: [TASK], total: 1 });
});

afterEach(cleanup);

describe('TasksPage', () => {
  it('lists tasks with what counts as a success', async () => {
    service.listTasks.mockResolvedValue({ items: [TASK], total: 1 });
    renderAt('/app/p/demo-shop/tasks');
    const link = await screen.findByRole('link', { name: 'Open the cart' });
    expect(link.getAttribute('href')).toBe('/app/p/demo-shop/tasks/t1');
    expect(screen.getByTitle(/^Success rule: .*\/cart/)).toBeTruthy();
    expect(screen.getByText(/^1 min 30 s/)).toBeTruthy();
  });

  it('says when the tasks cannot be loaded, and tries again', async () => {
    service.listTasks.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ items: [], total: 0 });
    renderAt('/app/p/demo-shop/tasks');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No tasks yet')).toBeTruthy();
  });
});

describe('TaskPage', () => {
  it('marks what is missing, then creates the task', async () => {
    service.createTask.mockResolvedValue({ ...TASK, id: 't2' });
    renderAt('/app/p/demo-shop/tasks/new');
    await screen.findByLabelText(/^Title/);
    expect(screen.getByLabelText(/^Start at/).value).toBe('http://localhost:5174');
    press('Create task');
    // Each is marked where it is, all at once, and only until it is changed.
    expect(screen.getAllByRole('alert').map(node => node.textContent)).toEqual([
      'Enter a title.', 'Write what the person should do.', 'Add at least one success rule.'
    ]);
    expect(screen.getByLabelText(/^Title/).getAttribute('aria-invalid')).toBe('true');
    type(/^Title/, 'Open the cart');
    expect(screen.queryByText('Enter a title.')).toBeNull();
    type(/^Instructions/, 'Find the cart.');
    fireEvent.click(screen.getAllByRole('button', { name: '+ Add rule' })[0]);
    press('Create task');
    expect(screen.getByText('Enter a path, such as /cart.')).toBeTruthy();
    type('Address', '/cart');
    expect(screen.queryByText('Enter a path, such as /cart.')).toBeNull();
    type(/^Time limit/, '1.5');
    press('Create task');
    await waitFor(() => expect(service.createTask).toHaveBeenCalledWith({
      title: 'Open the cart',
      instructions: 'Find the cart.',
      startUrl: 'http://localhost:5174',
      successCriteria: { schema_version: 1, rule: RULE },
      failureCriteria: null,
      timeLimitSeconds: 90
    }));
    // Back on the list.
    expect(await screen.findByRole('link', { name: 'New task' })).toBeTruthy();
  });

  it('shows what the API refuses, and goes back to the list once saved', async () => {
    service.updateTask
      .mockRejectedValueOnce({ response: { status: 409, data: { errorCode: 'TASK_CHANGED', message: 'Someone else changed this task.' } } })
      .mockResolvedValueOnce({ ...TASK, version: 2 });
    renderAt('/app/p/demo-shop/tasks/t1');
    await screen.findByLabelText(/^Title/);
    type('Address', '/checkout');
    press('Save task');
    expect((await screen.findByRole('alert')).textContent).toBe('Someone else changed this task.');
    press('Save task');
    expect(await screen.findByRole('link', { name: 'New task' })).toBeTruthy();
  });

  it('warns about a start address that is not recorded', async () => {
    renderAt('/app/p/demo-shop/tasks/t1');
    await screen.findByLabelText(/^Title/);
    expect(screen.queryByText(/are not recorded/)).toBeNull();
    type(/^Start at/, 'https://other.test/');
    expect(screen.getByText(/^Visits to https:\/\/other.test are not recorded/)).toBeTruthy();
  });

  it('takes a rule from a session and tries the rules on it, until they change', async () => {
    service.listSessions.mockResolvedValue({
      sessions: [{
        id: 's1', username: 'Sam Rivera', started_at: '2026-12-15T10:00:00Z', duration_s: 21, status: 'completed'
      }],
      total: 1
    });
    const clicked = { type: 'interaction_occurred', interaction: 'click', selector: '#pay' };
    service.listRecordedRules.mockResolvedValue({
      total: 1,
      items: [{
        rule: clicked, description: 'Clicked #pay', element: 'Pay', replay_time_ms: 20_000
      }]
    });
    service.tryCriteria.mockResolvedValue({
      scope: 'visit',
      items: [{
        attempt_id: null,
        task_title: null,
        outcome: 'success',
        reason: 'criteria_met',
        recording_complete: true,
        checks: [{
          criteria: 'success', path: '', description: 'Opened the cart', met: true, evidence: { replay_time_ms: 20_000 }
        }]
      }]
    });
    renderAt('/app/p/demo-shop/tasks/t1');
    await screen.findByLabelText(/^Title/);
    fireEvent.click(screen.getAllByRole('button', { name: '+ Add rule' })[1]);
    fireEvent.click(screen.getAllByRole('combobox', { name: 'Kind of rule' })[1]);
    // Only an element can be chosen from a session.
    expect(screen.queryByRole('button', { name: 'Choose from a session' })).toBeNull();
    fireEvent.click(await screen.findByRole('option', { name: 'Element' }));
    press('Choose from a session');
    const dialog = await screen.findByRole('dialog', { name: 'Choose an element' });
    // The session menu opens by itself.
    fireEvent.click(await screen.findByRole('option', { name: /^Sam Rivera/ }));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Use: Clicked “Pay”' }));
    expect((await screen.findByLabelText('Element selector')).value).toBe('#pay');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Opened again, it starts over.
    press('Choose from a session');
    const again = await screen.findByRole('dialog', { name: 'Choose an element' });
    expect(within(again).getByRole('combobox', { name: 'Session' }).textContent).toContain('Choose a session');
    expect(within(again).queryByTestId('recorded-rule')).toBeNull();
    fireEvent.click(within(again).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Opens the test dialog, which starts without a session, and chooses one.
    const testOnSam = async () => {
      press('Test rules');
      const tester = await screen.findByRole('dialog', { name: 'Test rules on a session' });
      const picker = within(tester).getByRole('combobox', { name: 'Session' });
      expect(picker.textContent).toContain('Choose a session');
      expect(screen.queryByTestId('criteria-trial')).toBeNull();
      // Its menu opens by itself.
      fireEvent.click(await screen.findByRole('option', { name: /^Sam Rivera/ }));
    };
    await testOnSam();
    // Each result is its outcome and its rules, with no sentence about it.
    expect(await screen.findByTestId('criteria-trial')).toBeTruthy();
    expect(screen.queryByText(/If this whole visit had been one attempt/)).toBeNull();
    expect(service.tryCriteria).toHaveBeenCalledWith('s1', {
      successCriteria: TASK.success_criteria,
      failureCriteria: { schema_version: 1, rule: clicked },
      timeLimitSeconds: 90
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Changed rules: the old result is gone while they are tested, which can fail.
    let refuse;
    service.tryCriteria.mockReturnValueOnce(new Promise((resolve, reject) => {
      refuse = reject;
    }));
    type('Element selector', '#buy');
    await testOnSam();
    expect(screen.queryByTestId('criteria-trial')).toBeNull();
    refuse(new Error('down'));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('criteria-trial')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Unfinished rules are marked on the page instead of tested.
    type('Element selector', '');
    press('Test rules');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('alert').textContent).toMatch(/^Enter the element’s selector/);
    expect(service.tryCriteria).toHaveBeenCalledTimes(3);
  });
});
