import {
  act, cleanup, fireEvent, render, screen, waitFor
} from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter, Route } from 'react-router-dom';
import {
  afterEach, beforeAll, beforeEach, describe, expect, it, vi
} from 'vitest';
import { theme } from '../ui/theme';

const service = vi.hoisted(() => {
  let activeProject = '';
  return {
    acceptInvitation: vi.fn(),
    createProject: vi.fn(),
    getActiveProject: () => activeProject,
    getInvitation: vi.fn(),
    getMe: vi.fn(),
    isUnauthorizedError: error => error?.response?.status === 401,
    onSignedOut: vi.fn(),
    register: vi.fn(),
    setActiveProject: vi.fn(projectRef => {
      activeProject = projectRef || '';
    }),
    signIn: vi.fn(),
    signOut: vi.fn()
  };
});

vi.mock('../services/BehaviorLensService', () => service);
// The dashboard itself is not under test here.
// The dashboard places the header itself (beside the list shell's sidebar, or on
// top), so the stand-in places it on top the way the session page does.
vi.mock('../dashboard', async () => {
  const { useContext } = await import('react');
  const { AppHeaderContext } = await import('../contexts/AppHeaderContext');
  const StubDashboard = () => {
    const renderHeader = useContext(AppHeaderContext);
    return (
      <>
        {renderHeader('page')}
        <div>Dashboard</div>
      </>
    );
  };
  return { default: StubDashboard };
});

const { default: App } = await import('../App');
const {
  findProject, LAST_PROJECT_STORAGE_KEY, pickProject
} = await import('./useAuthSession');
const { validateAccount } = await import('./accountRules');
const { getListReturnPath, sessionPath } = await import('../dashboard/shared/behaviorLensPaths');

const httpError = (status, data) => Object.assign(new Error(String(status)), { response: { status, data } });
const unauthorized = () => httpError(401);

const PROJECTS = [
  {
    id: 'p1', slug: 'another', name: 'Another', role: 'member'
  },
  {
    id: 'p2', slug: 'demo-shop', name: 'Demo Shop', role: 'owner'
  }
];

const ME = {
  user: {
    username: 'ada', display_name: 'Ada Lovelace', email: 'ada@example.test', avatar_url: null
  },
  projects: PROJECTS,
  csrf_token: 'token'
};

let currentPath = '';
const LocationProbe = () => (
  <Route render={({ location }) => {
    currentPath = `${location.pathname}${location.search}`;
    return null;
  }}
  />
);

const renderApp = (path = '/app') => render(
  <MantineProvider theme={theme} env="test">
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>
  </MantineProvider>
);

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeAll(() => {
  // Mantine reads these browser APIs, which jsdom does not provide.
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
  Object.values(service).forEach(value => value?.mockClear?.());
  ['acceptInvitation', 'createProject', 'getInvitation', 'getMe', 'register', 'signIn', 'signOut']
    .forEach(name => service[name].mockReset());
  service.setActiveProject('');
  // A fresh in-memory store per test; the environment's own one is incomplete.
  const values = new Map();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => (values.has(key) ? values.get(key) : null),
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: key => values.delete(key)
    }
  });
  currentPath = '';
});

afterEach(cleanup);

describe('project helpers', () => {
  it('opens the last project used, then the first, then none', () => {
    expect(pickProject(PROJECTS, 'demo-shop').slug).toBe('demo-shop');
    expect(pickProject(PROJECTS, 'p2').slug).toBe('demo-shop');
    expect(pickProject(PROJECTS, 'left-long-ago').slug).toBe('another');
    expect(pickProject(PROJECTS, '').slug).toBe('another');
    expect(pickProject([], 'demo-shop')).toBeNull();
    expect(findProject(PROJECTS, 'missing')).toBeNull();
    expect(findProject(undefined, 'another')).toBeNull();
  });

  it('builds links under the active project and only returns to its own lists', () => {
    service.setActiveProject('demo-shop');
    expect(sessionPath('abc123')).toBe('/app/p/demo-shop/abc123');
    expect(sessionPath('abc123', 'another')).toBe('/app/p/another/abc123');
    expect(getListReturnPath('/app/p/demo-shop?q=cart')).toBe('/app/p/demo-shop?q=cart');
    expect(getListReturnPath('/app/p/demo-shop/mentions-and-notes?selected=1'))
      .toBe('/app/p/demo-shop/mentions-and-notes?selected=1');
    // Another project's list, the old unscoped list, and anything else fall back.
    expect(getListReturnPath('/app/p/another?q=cart')).toBe('/app/p/demo-shop');
    expect(getListReturnPath('/app?q=cart')).toBe('/app/p/demo-shop');
    expect(getListReturnPath('https://elsewhere.test/app/p/demo-shop')).toBe('/app/p/demo-shop');
    expect(getListReturnPath(undefined)).toBe('/app/p/demo-shop');
  });

  it('checks an account the way the API does', () => {
    const account = {
      displayName: 'Ada', username: 'ada_l', email: 'ada@example.test', password: 'long enough'
    };
    expect(validateAccount(account)).toEqual({});
    expect(validateAccount({ ...account, displayName: '  ' }).displayName).toMatch(/name/i);
    expect(validateAccount({ ...account, username: 'a b' }).username).toMatch(/username/i);
    expect(validateAccount({ ...account, username: 'ab' }).username).toMatch(/username/i);
    expect(validateAccount({ ...account, email: 'nope' }).email).toMatch(/email/i);
    expect(validateAccount({ ...account, password: 'short' }).password).toMatch(/8 characters/);
  });
});

describe('App routes for a signed-in user', () => {
  beforeEach(() => {
    service.getMe.mockResolvedValue(ME);
  });

  it('sends /app to the first project and scopes the service to it', async () => {
    renderApp('/app');
    expect(await screen.findByText('Dashboard')).toBeTruthy();
    expect(currentPath).toBe('/app/p/another');
    expect(service.getActiveProject()).toBe('another');
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
  });

  it('sends /app to the last project used', async () => {
    window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, 'demo-shop');
    renderApp('/');
    await screen.findByText('Dashboard');
    expect(currentPath).toBe('/app/p/demo-shop');
  });

  it('takes the project from the URL and remembers it', async () => {
    renderApp('/app/p/demo-shop/mentions-and-notes?selected=7');
    await screen.findByText('Dashboard');
    expect(currentPath).toBe('/app/p/demo-shop/mentions-and-notes?selected=7');
    expect(service.getActiveProject()).toBe('demo-shop');
    await waitFor(() => (
      expect(window.localStorage.getItem(LAST_PROJECT_STORAGE_KEY)).toBe('demo-shop')
    ));
  });

  it('keeps old session links working by adding the project', async () => {
    renderApp('/app/0123456789abcdef?t=42');
    await screen.findByText('Dashboard');
    expect(currentPath).toBe('/app/p/another/0123456789abcdef?t=42');
  });

  it('shows "Project not found" for a project the user does not belong to', async () => {
    renderApp('/app/p/someone-elses');
    expect(await screen.findByRole('heading', { name: /project not found/i })).toBeTruthy();
    expect(screen.queryByText('Dashboard')).toBeNull();
    expect(service.getActiveProject()).toBe('');
  });

  it('returns to the sign-in form when a later call finds the sign-in gone', async () => {
    renderApp('/app/p/demo-shop');
    await screen.findByText('Dashboard');
    const handler = service.onSignedOut.mock.calls.find(([value]) => typeof value === 'function')[0];
    act(() => handler());
    expect(await screen.findByLabelText(/^password$/i)).toBeTruthy();
    expect(screen.queryByText('Dashboard')).toBeNull();
    // The address stays, so signing in again lands on the same page.
    expect(currentPath).toBe('/app/p/demo-shop');
  });

  it('signs out from the header', async () => {
    service.signOut.mockResolvedValue('');
    renderApp('/app/p/demo-shop');
    await screen.findByText('Dashboard');
    fireEvent.click(screen.getByRole('button', { name: /^Account: / }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /sign out/i }));
    expect(await screen.findByLabelText(/^password$/i)).toBeTruthy();
    expect(service.signOut).toHaveBeenCalledTimes(1);
  });
});

describe('new project', () => {
  it('asks a user with no projects to create one, then opens its settings', async () => {
    const created = {
      id: 'p9', slug: 'my-store-2', name: 'My Store', role: 'owner'
    };
    service.getMe
      .mockResolvedValueOnce({ ...ME, projects: [] })
      .mockResolvedValue({ ...ME, projects: [created] });
    service.createProject.mockResolvedValue({ slug: 'my-store-2' });
    renderApp('/app');
    expect(await screen.findByRole('heading', { name: /create your first project/i })).toBeTruthy();
    expect(currentPath).toBe('/app/new-project');
    expect(screen.queryByText('Dashboard')).toBeNull();

    expect(screen.queryByLabelText(/url name/i)).toBeNull();
    type(/project name/i, 'My Store');
    expect(screen.getByText('/app/p/my-store')).toBeTruthy();
    type(/site address/i, 'https://store.example.test');
    fireEvent.click(screen.getByRole('button', { name: /create project/i }));

    expect(await screen.findByText('Dashboard')).toBeTruthy();
    expect(service.createProject).toHaveBeenCalledWith({
      name: 'My Store', siteUrl: 'https://store.example.test'
    });
    // The API numbered the URL name; the page follows what it returned.
    expect(currentPath).toBe('/app/p/my-store-2/settings');
  });

  it('checks the form before calling the API and shows the API\'s refusal', async () => {
    service.getMe.mockResolvedValue({ ...ME, projects: [] });
    renderApp('/app/new-project');
    await screen.findByLabelText(/project name/i);
    type(/project name/i, 'QA');
    type(/site address/i, 'https://store.example.test');
    fireEvent.click(screen.getByRole('button', { name: /create project/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/at least 3 characters/);
    // Typing again hides the rule and shows the link, even before the name is long enough.
    type(/project name/i, 'Q');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('/app/p/q')).toBeTruthy();
    type(/project name/i, 'Shop');
    type(/site address/i, 'store.example.test');
    fireEvent.click(screen.getByRole('button', { name: /create project/i }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/http/));
    expect(service.createProject).not.toHaveBeenCalled();

    service.createProject.mockRejectedValue(httpError(409, {
      errorCode: 'SLUG_TAKEN', message: 'That URL name is taken. Choose another.'
    }));
    type(/site address/i, 'https://store.example.test');
    fireEvent.click(screen.getByRole('button', { name: /create project/i }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/taken/));
    expect(currentPath).toBe('/app/new-project');
  });
});

describe('signed out', () => {
  beforeEach(() => {
    service.getMe.mockRejectedValue(unauthorized());
  });

  it('shows the sign-in form on any dashboard URL, and no dashboard', async () => {
    renderApp('/app/p/demo-shop/abc');
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeTruthy();
    expect(screen.getByText('BehaviorLens')).toBeTruthy();
    expect(screen.queryByText('Dashboard')).toBeNull();
    expect(service.getInvitation).not.toHaveBeenCalled();

    // The button stays enabled; an empty form says what is missing and sends nothing.
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(screen.getByRole('alert').textContent).toMatch(/enter your username and password/i);
    expect(service.signIn).not.toHaveBeenCalled();
  });

  it('shows and hides the typed password', async () => {
    renderApp();
    const field = await screen.findByLabelText(/^password$/i);
    expect(field.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: /show password/i }));
    expect(field.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: /hide password/i }));
    expect(field.type).toBe('password');
  });

  it('signs in with the typed credentials and stays on the requested page', async () => {
    service.signIn.mockResolvedValue(ME);
    renderApp('/app/p/demo-shop/abc?t=5');
    await screen.findByLabelText(/^password$/i);
    type(/username or email/i, '  ada ');
    type(/^password$/i, 'a long password');
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(await screen.findByText('Dashboard')).toBeTruthy();
    expect(service.signIn).toHaveBeenCalledWith({ username: 'ada', password: 'a long password' });
    expect(currentPath).toBe('/app/p/demo-shop/abc?t=5');
  });

  it.each([
    [401, /wrong username or password/i],
    [429, /too many attempts/i]
  ])('keeps the form and explains a %s', async (status, message) => {
    service.signIn.mockRejectedValue(httpError(status));
    renderApp();
    await screen.findByLabelText(/^password$/i);
    type(/username or email/i, 'ada');
    type(/^password$/i, 'wrong');
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(screen.queryByText('Dashboard')).toBeNull();
    expect(screen.getByLabelText(/^password$/i).value).toBe('wrong');
  });

  it('creates an account from the register form', async () => {
    service.register.mockResolvedValue({ ...ME, projects: [] });
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /create an account/i }));
    expect(screen.getByRole('heading', { name: /create your account/i })).toBeTruthy();

    // Nothing is sent until the form is valid; every field says what is wrong with it.
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getAllByRole('alert').map(alert => alert.textContent)).toEqual([
      expect.stringMatching(/your name/i), expect.stringMatching(/usernames/i),
      expect.stringMatching(/email/i), expect.stringMatching(/8 characters/i)
    ]);
    expect(service.register).not.toHaveBeenCalled();

    type(/^name$/i, ' Ada Lovelace ');
    type(/^username$/i, 'ada');
    type(/^email$/i, 'ada@example.test');
    type(/^password$/i, 'a long password');
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('heading', { name: /create your first project/i })).toBeTruthy();
    expect(service.register).toHaveBeenCalledWith({
      displayName: 'Ada Lovelace', username: 'ada', email: 'ada@example.test', password: 'a long password'
    });
  });

  it('explains a taken username and lets the visitor go back to sign in', async () => {
    service.register.mockRejectedValue(httpError(409, { errorCode: 'USERNAME_TAKEN' }));
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /create an account/i }));
    type(/^name$/i, 'Ada');
    type(/^username$/i, 'ada');
    type(/^email$/i, 'ada@example.test');
    type(/^password$/i, 'a long password');
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/username is taken/i));
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(screen.getByRole('heading', { name: /welcome back/i })).toBeTruthy();
  });
});

describe('invitation links', () => {
  it('tells a signed-out visitor what the link is for', async () => {
    service.getMe.mockRejectedValue(unauthorized());
    service.getInvitation.mockResolvedValue({
      project_name: 'Demo Shop', role: 'member', invited_by: 'Grace Hopper'
    });
    renderApp('/app/invite/tok123');
    // Someone with an invitation most likely has no account yet: the register form opens.
    expect(await screen.findByRole('heading', { name: /join demo shop/i })).toBeTruthy();
    expect(screen.getByRole('note').textContent).toMatch(/Grace Hopper invited you to Demo Shop as a member$/);
    expect(service.getInvitation).toHaveBeenCalledWith('tok123');
    expect(screen.getByRole('button', { name: /create account and join/i })).toBeTruthy();

    // Switching to sign-in keeps the invitation in view.
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(screen.getByRole('heading', { name: /sign in to join demo shop/i })).toBeTruthy();
    expect(screen.getByRole('note').textContent).toMatch(/invited you to demo shop/i);
    expect(service.acceptInvitation).not.toHaveBeenCalled();
  });

  it('joins only when the signed-in user presses the button, then opens the project', async () => {
    const joined = {
      id: 'p5', slug: 'team-site', name: 'Team Site', role: 'member'
    };
    service.getMe
      .mockResolvedValueOnce(ME)
      .mockResolvedValue({ ...ME, projects: [...PROJECTS, joined] });
    service.getInvitation.mockResolvedValue({ project_name: 'Team Site', role: 'member' });
    service.acceptInvitation.mockResolvedValue({ project: joined });
    renderApp('/app/invite/tok123');
    const button = await screen.findByRole('button', { name: 'Join project' });
    expect(screen.getByRole('heading', { name: 'Join Team Site' })).toBeTruthy();
    expect(screen.getByText('Joining as').nextSibling.textContent).toBe('ada');
    expect(service.acceptInvitation).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByText('Dashboard')).toBeTruthy();
    expect(service.acceptInvitation).toHaveBeenCalledWith('tok123');
    expect(currentPath).toBe('/app/p/team-site');
  });

  it.each([
    ['creating an account', async () => {
      type(/^name$/i, 'Ada Lovelace');
      type(/^username$/i, 'ada');
      type(/^email$/i, 'ada@example.test');
      type(/^password$/i, 'a long password');
      fireEvent.click(screen.getByRole('button', { name: /create account and join/i }));
    }],
    ['signing in', async () => {
      fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
      type(/username or email/i, 'ada');
      type(/^password$/i, 'a long password');
      fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    }]
  ])('joins straight after %s from the link, with no second click', async (label, submit) => {
    const joined = {
      id: 'p5', slug: 'team-site', name: 'Team Site', role: 'member'
    };
    service.getMe
      .mockRejectedValueOnce(unauthorized())
      .mockResolvedValue({ ...ME, projects: [...PROJECTS, joined] });
    service.register.mockResolvedValue(ME);
    service.signIn.mockResolvedValue(ME);
    service.getInvitation.mockResolvedValue({ project_name: 'Team Site', role: 'member' });
    service.acceptInvitation.mockResolvedValue({ project: joined });
    renderApp('/app/invite/tok123');
    await screen.findByRole('heading', { name: /join team site/i });
    await submit();
    expect(await screen.findByText('Dashboard')).toBeTruthy();
    expect(service.acceptInvitation).toHaveBeenCalledTimes(1);
    expect(service.acceptInvitation).toHaveBeenCalledWith('tok123');
    expect(currentPath).toBe('/app/p/team-site');
  });

  it('offers the project, not joining, to someone already in it', async () => {
    service.getMe.mockResolvedValue(ME);
    service.getInvitation.mockResolvedValue({
      project_name: PROJECTS[0].name, role: 'member', member_of: PROJECTS[0]
    });
    renderApp('/app/invite/tok123');
    expect(await screen.findByRole('heading', { name: `You're already in ${PROJECTS[0].name}` })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /join/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Go to project' }));
    expect(await screen.findByText('Dashboard')).toBeTruthy();
    expect(service.acceptInvitation).not.toHaveBeenCalled();
    expect(currentPath).toBe(`/app/p/${PROJECTS[0].slug}`);
  });

  it('says so when the link was used or expired', async () => {
    service.getMe.mockResolvedValue(ME);
    service.getInvitation.mockRejectedValue(httpError(404, { errorCode: 'INVITATION_INVALID' }));
    renderApp('/app/invite/old');
    expect(await screen.findByRole('heading', { name: /not valid any more/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /join/i })).toBeNull();
  });
});

describe('API unavailable', () => {
  it('offers a retry when the API cannot be reached', async () => {
    service.getMe.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue(ME);
    renderApp('/app/p/demo-shop');
    expect(await screen.findByRole('heading', { name: /could not be reached/i })).toBeTruthy();
    expect(screen.queryByLabelText(/^password$/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(screen.getByText('Dashboard')).toBeTruthy());
  });
});
