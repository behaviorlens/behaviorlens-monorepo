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
});

afterEach(cleanup);

describe('TasksPage', () => {
  it('lists tasks with what counts as a success', async () => {
    service.listTasks.mockResolvedValue({ items: [TASK], total: 1 });
    renderAt('/app/p/demo-shop/tasks');
    const link = await screen.findByRole('link', { name: 'Open the cart' });
    expect(link.getAttribute('href')).toBe('/app/p/demo-shop/tasks/t1');
    expect(screen.getByText('Success: Opened a page whose path is /cart')).toBeTruthy();
    expect(screen.getByText('1 min 30 s')).toBeTruthy();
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
    expect(screen.getByRole('alert').textContent).toBe('Enter a title.');
    type(/^Title/, 'Open the cart');
    type(/^Instructions/, 'Find the cart.');
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a rule' })[0]);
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
    expect(await screen.findByText('The task was created.')).toBeTruthy();
  });

  it('says which version was saved, and shows what the API refuses', async () => {
    service.updateTask.mockResolvedValueOnce({ ...TASK, version: 2 })
      .mockRejectedValueOnce({ response: { status: 409, data: { errorCode: 'TASK_CHANGED', message: 'Someone else changed this task.' } } });
    renderAt('/app/p/demo-shop/tasks/t1');
    await screen.findByLabelText(/^Title/);
    type('Address', '/checkout');
    press('Save task');
    expect(await screen.findByText(/^Saved as version 2\./)).toBeTruthy();
    press('Save task');
    expect((await screen.findByRole('alert')).textContent).toBe('Someone else changed this task.');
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
    const itemCount = { name: 'item_count', match: 'equals', value: 2 };
    service.listRecordedRules.mockResolvedValue({
      total: 1,
      items: [{
        rule: { type: 'custom_event', name: 'order_placed', properties: [] },
        description: 'The site reported order_placed',
        element: null,
        properties: [{ name: 'product_ids', match: 'contains', value: 'p6' }, itemCount],
        replay_time_ms: 20_000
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
    fireEvent.click(screen.getAllByRole('button', { name: 'Choose from a session' })[1]);
    const dialog = await screen.findByRole('dialog', { name: 'Choose a failure rule' });
    fireEvent.click(within(dialog).getByRole('combobox', { name: 'Session' }));
    fireEvent.click(await screen.findByRole('option', { name: /^Sam Rivera/ }));
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'Only where item_count is 2' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use: The site reported order_placed' }));
    expect((await screen.findByLabelText('Property value')).value).toBe('2');

    press('Try the rules');
    await screen.findByText(/If this whole visit had been one attempt/);
    expect(service.tryCriteria).toHaveBeenCalledWith('s1', {
      successCriteria: TASK.success_criteria,
      failureCriteria: {
        schema_version: 1, rule: { type: 'custom_event', name: 'order_placed', properties: [itemCount] }
      },
      timeLimitSeconds: 90
    });
    type('Property value', '3');
    expect(screen.queryByTestId('criteria-trial')).toBeNull();
    type('Property value', '');
    press('Try the rules');
    expect(screen.getByRole('alert').textContent).toContain('Some rules are not finished');
    expect(screen.getByText('Enter a value for item_count.')).toBeTruthy();
    expect(service.tryCriteria).toHaveBeenCalledTimes(1);
  });
});
