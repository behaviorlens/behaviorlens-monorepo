import {
  act, cleanup, fireEvent, render, screen
} from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter } from 'react-router-dom';
import {
  afterEach, beforeEach, describe, expect, it, vi
} from 'vitest';
import { theme } from '../ui/theme';
import { currentTask, timeLimitText } from './studyVisit';

const service = vi.hoisted(() => ({
  getActiveProject: () => '',
  getMe: vi.fn(),
  getStudyInvitation: vi.fn(),
  joinStudy: vi.fn(),
  onSignedOut: vi.fn(),
  reportTaskTabClosed: vi.fn(),
  setActiveProject: vi.fn(),
  startStudyTask: vi.fn()
}));
vi.mock('../services/BehaviorLensService', () => service);
vi.mock('../dashboard', () => ({ default: () => null }));

const { default: App } = await import('../App');
const { PROGRESS_MS } = await import('./StudyPage');

const refusal = (status, errorCode, message) => Object.assign(new Error(errorCode), {
  response: { status, data: { errorCode, message } }
});
const ADDRESS = 'http://shop.test/?bl_code=once';

describe('the study page', () => {
  let study;
  let tab;

  const open = async () => {
    render(
      <MantineProvider theme={theme}>
        <MemoryRouter initialEntries={['/study/link-token']}><App /></MemoryRouter>
      </MantineProvider>
    );
    await act(async () => {});
  };
  const press = async name => {
    fireEvent.click(screen.getByRole('button', { name }));
    await act(async () => {});
  };
  const task = (id, state = 'todo') => ({
    id, title: `Task ${id}`, instructions: `Do ${id}.`, time_limit_seconds: null, state
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
    window.sessionStorage.clear();
    study = {
      name: 'Checkout study', consent_text: 'We record your visit.', consent_version: 'v1', tasks: [task('a'), task('b')]
    };
    service.getStudyInvitation.mockImplementation((token, participant) => Promise.resolve({ ...study, joined: participant === 'me' }));
    service.joinStudy.mockResolvedValue({ participant_token: 'me' });
    service.startStudyTask.mockImplementation((token, participant, id) => {
      study.tasks = study.tasks.map(item => (item.id === id ? { ...item, state: 'running' } : item));
      return Promise.resolve({ start_url: ADDRESS, attempt_id: `attempt-${id}` });
    });
    service.reportTaskTabClosed.mockResolvedValue(undefined);
    tab = {
      opener: window, closed: false, location: { replace: vi.fn() }, close: vi.fn()
    };
    vi.spyOn(window, 'open').mockImplementation(() => tab);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Object.values(service).forEach(value => value.mockReset?.());
  });

  it('takes someone with no account from consent to the last task', async () => {
    await open();
    expect(service.getMe).not.toHaveBeenCalled();
    expect(screen.getByText('We record your visit.')).toBeTruthy();
    expect(screen.queryByText('Do a.')).toBeNull();

    await press('I agree and want to take part');
    expect(service.joinStudy).toHaveBeenCalledWith('link-token', 'v1');
    expect(screen.getByText('Task 1 of 2')).toBeTruthy();

    await press('Start task');
    expect(service.startStudyTask).toHaveBeenCalledWith('link-token', 'me', 'a');
    expect(tab.location.replace).toHaveBeenCalledWith(ADDRESS);
    expect(tab.opener).toBeNull();
    expect(document.querySelector('meta[name="referrer"]').content).toBe('no-referrer');
    expect(screen.getByText(/open in another tab/)).toBeTruthy();

    // Finished there: this page goes on by itself.
    study.tasks = [task('a', 'finished'), task('b')];
    await act(async () => { await vi.advanceTimersByTimeAsync(PROGRESS_MS); });
    expect(screen.getByText('Task 2 of 2')).toBeTruthy();
    await press('Start task');
    study.tasks = [task('a', 'finished'), task('b', 'finished')];
    await act(async () => { await vi.advanceTimersByTimeAsync(PROGRESS_MS); });
    expect(screen.getByText('All done, thank you!')).toBeTruthy();
  });

  it('continues after a reload without asking again', async () => {
    await open();
    await press('I agree and want to take part');
    cleanup();
    await open();
    expect(screen.getByText('Task 1 of 2')).toBeTruthy();
  });

  describe('when the task\'s tab is closed', () => {
    const pass = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    beforeEach(async () => {
      await open();
      await press('I agree and want to take part');
      await press('Start task');
      await pass(2000);
      expect(service.reportTaskTabClosed).not.toHaveBeenCalled();
    });

    it('reports it once, with the time', async () => {
      tab.closed = true;
      await pass(500);
      expect(service.reportTaskTabClosed).toHaveBeenCalledWith('link-token', 'me', 'attempt-a', Date.now());
      await pass(20_000);
      expect(service.reportTaskTabClosed).toHaveBeenCalledTimes(1);
    });

    it('looks as soon as this page is shown', async () => {
      tab.closed = true;
      fireEvent(document, new Event('visibilitychange'));
      expect(service.reportTaskTabClosed).toHaveBeenCalledTimes(1);
      await pass(1000);
      expect(service.reportTaskTabClosed).toHaveBeenCalledTimes(1);
    });

    it('keeps trying with the same time while offline, but not once refused', async () => {
      service.reportTaskTabClosed.mockRejectedValueOnce(new Error('offline'))
        .mockRejectedValueOnce(refusal(404, 'ATTEMPT_NOT_FOUND', ''));
      tab.closed = true;
      await pass(500);
      const closedAt = Date.now();
      await pass(20_000);
      expect(service.reportTaskTabClosed.mock.calls.map(call => call[3])).toEqual([closedAt, closedAt]);
    });

    it('stops following it when this page goes', async () => {
      cleanup();
      tab.closed = true;
      await pass(1000);
      expect(service.reportTaskTabClosed).not.toHaveBeenCalled();
    });
  });

  it('offers a link when the browser blocks the new tab', async () => {
    window.open.mockImplementation(() => null);
    await open();
    await press('I agree and want to take part');
    await press('Start task');
    const link = screen.getByRole('link', { name: 'Open the task in a new tab' });
    expect(link.getAttribute('href')).toBe(ADDRESS);
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });

  it('closes the empty tab and explains when a task cannot start', async () => {
    service.startStudyTask.mockRejectedValue(refusal(429, 'RATE_LIMITED', 'Too many attempts.'));
    await open();
    await press('I agree and want to take part');
    await press('Start task');
    expect(tab.close).toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Too many attempts.');
  });

  it('shows the new text when the consent has just changed', async () => {
    service.joinStudy.mockRejectedValueOnce(refusal(409, 'CONSENT_CHANGED', 'Please read it again.'));
    await open();
    study.consent_text = 'We also record sound.';
    await press('I agree and want to take part');
    expect(screen.getByText('We also record sound.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Please read it again.');
  });

  it.each([
    ['STUDY_CLOSED', 'This study has ended'],
    ['STUDY_LINK_INVALID', 'This study link is not valid'],
    ['', 'The study could not be opened']
  ])('explains %s', async (code, title) => {
    service.getStudyInvitation.mockRejectedValue(refusal(code ? 409 : 500, code));
    await open();
    expect(screen.getByText(title)).toBeTruthy();
  });
});

describe('study helpers', () => {
  it('finds the first unfinished task', () => {
    const tasks = [{ id: 'a', state: 'finished' }, { id: 'b', state: 'running' }, { id: 'c', state: 'todo' }];
    expect(currentTask(tasks)).toMatchObject({ id: 'b', number: 2, total: 3 });
    expect(currentTask([tasks[0]])).toBeNull();
  });

  it('puts a time limit in words', () => {
    expect(timeLimitText(60)).toBe('You have 1 minute for this task.');
    expect(timeLimitText(150)).toBe('You have 2 minutes and 30 seconds for this task.');
    expect(timeLimitText(null)).toBe('');
  });
});
