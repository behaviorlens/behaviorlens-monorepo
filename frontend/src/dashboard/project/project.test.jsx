import {
  cleanup, fireEvent, render, screen, waitFor, within
} from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import {
  afterEach, beforeAll, beforeEach, describe, expect, it, vi
} from 'vitest';
import { theme } from '../../ui/theme';
import { ProjectContext } from '../../contexts/ProjectContext';
import { UserContext } from '../../contexts/UserContext';
import {
  parseOrigins, projectNameProblem, slugFromName, toOrigin
} from './projectHelpers';

const service = vi.hoisted(() => ({
  createInvitation: vi.fn(),
  deleteProject: vi.fn(),
  getActiveProject: () => 'demo-shop',
  getProject: vi.fn(),
  listProjectMembers: vi.fn(),
  removeProjectMember: vi.fn(),
  rotateIngestKey: vi.fn(),
  setProjectMemberRole: vi.fn(),
  updateProject: vi.fn()
}));

vi.mock('../../services/BehaviorLensService', () => service);

const { default: ProjectSettingsPage } = await import('./ProjectSettingsPage');
const { default: ProjectMembersPage } = await import('./ProjectMembersPage');

const PROJECT = {
  id: 'p2',
  name: 'Demo Shop',
  slug: 'demo-shop',
  site_url: 'http://localhost:5174',
  ingest_key: 'pk_demo',
  allowed_origins: ['http://localhost:5174'],
  retention_days: 90,
  snippet: '<script async src="http://localhost:8000/recorder/bl.js" data-project-key="pk_demo"></script>'
};

const MEMBERS = [
  {
    username: 'ada', displayName: 'Ada Lovelace', email: 'ada@example.test', avatarUrl: '', role: 'owner'
  },
  {
    username: 'grace', displayName: 'Grace Hopper', email: 'grace@example.test', avatarUrl: '', role: 'member'
  },
  {
    username: 'linus', displayName: 'Linus Admin', email: 'linus@example.test', avatarUrl: '', role: 'admin'
  }
];

const reloadProjects = vi.fn(() => Promise.resolve([]));

// Signed in as Ada (the owner), Linus (an admin) or Grace (a member).
const USERNAME_BY_ROLE = { owner: 'ada', admin: 'linus', member: 'grace' };

const renderPage = (page, { role }) => render(
  <MantineProvider theme={theme} env="test">
    <UserContext.Provider value={{ state: { auth: true, user: { username: USERNAME_BY_ROLE[role] } } }}>
      <ProjectContext.Provider value={{
        project: { slug: 'demo-shop', name: 'Demo Shop', role },
        isOwner: role === 'owner',
        canManageMembers: role !== 'member',
        reloadProjects
      }}
      >
        {page}
      </ProjectContext.Provider>
    </UserContext.Provider>
  </MantineProvider>
);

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
  reloadProjects.mockClear();
  service.getProject.mockResolvedValue(PROJECT);
  service.listProjectMembers.mockResolvedValue(MEMBERS);
});

afterEach(cleanup);

describe('project helpers', () => {
  it('makes a URL name from a project name', () => {
    expect(slugFromName('  My Store! ')).toBe('my-store');
    expect(slugFromName('Çay & Kahve 2')).toBe('cay-kahve-2');
    expect(slugFromName('Ürün Analizi')).toBe('urun-analizi');
    expect(slugFromName('Iğdır Işık Ödev')).toBe('igdir-isik-odev');
    expect(slugFromName('Şimşek')).toBe('simsek');
    expect(slugFromName('!!')).toBe('');
    expect(slugFromName('a'.repeat(60)).length).toBe(48);
  });

  it('needs a project name of at least 3 characters that makes a URL name', () => {
    expect(projectNameProblem('  ')).toBe('Enter a project name.');
    expect(projectNameProblem('QA')).toBe('Use at least 3 characters for the project name.');
    expect(projectNameProblem('!!!')).toBe('Use at least 3 letters or digits in the project name.');
    expect(projectNameProblem('Ürün')).toBe('');
  });

  it('reads origins one per line, dropping paths and duplicates', () => {
    expect(toOrigin('https://Shop.example.test/cart?x=1')).toBe('https://shop.example.test');
    expect(toOrigin('shop.example.test')).toBe('');
    expect(toOrigin('ftp://shop.example.test')).toBe('');
    expect(parseOrigins('https://a.test/\n\nhttp://localhost:5174, https://a.test\nnot a url')).toEqual({
      origins: ['https://a.test', 'http://localhost:5174'],
      invalid: ['not a url']
    });
  });
});

describe('ProjectSettingsPage', () => {
  it('shows members the snippet and key, read-only', async () => {
    renderPage(<ProjectSettingsPage />, { role: 'member' });
    expect((await screen.findByTestId('project-snippet')).textContent).toBe(PROJECT.snippet);
    expect(screen.getByTestId('project-ingest-key').textContent).toBe('pk_demo');
    expect(screen.getByLabelText(/project name/i).disabled).toBe(true);
    expect(screen.getByLabelText(/allowed origins/i).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /save settings/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /issue a new key/i })).toBeNull();
    expect(screen.getByText(/only the project owner/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /delete project/i })).toBeNull();
  });

  it('lets an admin or member leave the project after confirming', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    try {
      service.removeProjectMember.mockResolvedValue('');
      renderPage(<ProjectSettingsPage />, { role: 'admin' });
      fireEvent.click(await screen.findByRole('button', { name: 'Leave project' }));
      const dialog = await screen.findByRole('dialog');
      expect(dialog.textContent).toMatch(/leave demo shop\?/i);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Leave project' }));
      await waitFor(() => expect(assign).toHaveBeenCalledWith('/app'));
      expect(service.removeProjectMember).toHaveBeenCalledWith('linus');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('deletes the project only once the owner types its name', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    try {
      service.deleteProject.mockResolvedValue('');
      renderPage(<ProjectSettingsPage />, { role: 'owner' });
      expect(screen.queryByRole('button', { name: 'Leave project' })).toBeNull();
      fireEvent.click(await screen.findByRole('button', { name: 'Delete project' }));
      const dialog = await screen.findByRole('dialog');
      const confirm = within(dialog).getByRole('button', { name: 'Delete project' });
      expect(confirm.disabled).toBe(true);
      const nameField = within(dialog).getByLabelText(/type demo shop to confirm/i);
      fireEvent.change(nameField, { target: { value: 'demo shop' } });
      expect(confirm.disabled).toBe(true);
      fireEvent.change(nameField, { target: { value: 'Demo Shop' } });
      expect(confirm.disabled).toBe(false);
      fireEvent.click(confirm);
      await waitFor(() => expect(assign).toHaveBeenCalledWith('/app'));
      expect(service.deleteProject).toHaveBeenCalledWith('Demo Shop');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('lets an owner save the settings with parsed origins', async () => {
    service.updateProject.mockResolvedValue({
      ...PROJECT, name: 'Shop', allowed_origins: ['http://localhost:5174', 'https://shop.example.test']
    });
    renderPage(<ProjectSettingsPage />, { role: 'owner' });
    fireEvent.change(await screen.findByLabelText(/project name/i), { target: { value: ' Shop ' } });
    fireEvent.change(screen.getByLabelText(/allowed origins/i), {
      target: { value: 'http://localhost:5174\nhttps://shop.example.test/start' }
    });
    fireEvent.change(screen.getByLabelText(/keep recordings/i), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: /save settings/i }));
    await waitFor(() => expect(service.updateProject).toHaveBeenCalledWith({
      name: 'Shop',
      siteUrl: 'http://localhost:5174',
      allowedOrigins: ['http://localhost:5174', 'https://shop.example.test'],
      retentionDays: 30
    }));
    await waitFor(() => expect(reloadProjects).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText(/allowed origins/i).value)
      .toBe('http://localhost:5174\nhttps://shop.example.test');
  });

  it('refuses invalid settings before calling the API', async () => {
    renderPage(<ProjectSettingsPage />, { role: 'owner' });
    fireEvent.change(await screen.findByLabelText(/allowed origins/i), {
      target: { value: 'http://localhost:5174\nshop.example.test' }
    });
    fireEvent.click(screen.getByRole('button', { name: /save settings/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/shop\.example\.test/);
    fireEvent.change(screen.getByLabelText(/allowed origins/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/keep recordings/i), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /save settings/i }));
    expect(screen.getByRole('alert').textContent).toMatch(/1 to 3650/);
    expect(service.updateProject).not.toHaveBeenCalled();
  });

  it('issues a new ingest key only after the owner confirms', async () => {
    service.rotateIngestKey.mockResolvedValue({ ...PROJECT, ingest_key: 'pk_new' });
    renderPage(<ProjectSettingsPage />, { role: 'owner' });
    fireEvent.click(await screen.findByRole('button', { name: /issue a new key/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/stops working at once/i);
    expect(service.rotateIngestKey).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: /issue a new key/i }));
    await waitFor(() => expect(screen.getByTestId('project-ingest-key').textContent).toBe('pk_new'));
    expect(service.rotateIngestKey).toHaveBeenCalledTimes(1);
  });

  it('offers a retry when the settings cannot be loaded', async () => {
    service.getProject.mockRejectedValueOnce(new Error('down')).mockResolvedValue(PROJECT);
    renderPage(<ProjectSettingsPage />, { role: 'owner' });
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be loaded/);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('project-snippet')).toBeTruthy();
  });
});

describe('ProjectMembersPage', () => {
  it('shows members the list, with only Leave on their own row', async () => {
    renderPage(<ProjectMembersPage />, { role: 'member' });
    const row = await screen.findByTestId('project-member-grace');
    expect(row.textContent).toMatch(/Grace Hopper \(you\)/);
    expect(row.textContent).toMatch(/@grace · grace@example\.test/);
    expect(screen.getByTestId('project-member-ada').textContent).toMatch(/Owner/);
    expect(screen.getByTestId('project-member-linus').textContent).toMatch(/Admin/);
    expect(screen.getByRole('heading', { name: 'Members (3)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /create invitation link/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /remove/i })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(within(row).getByRole('button', { name: 'Leave Demo Shop' })).toBeTruthy();
  });

  it('shows the owner no Leave, and lets them change roles and remove anyone else', async () => {
    service.setProjectMemberRole.mockResolvedValue({ ...MEMBERS[1], role: 'admin' });
    renderPage(<ProjectMembersPage />, { role: 'owner' });
    const own = await screen.findByTestId('project-member-ada');
    expect(within(own).queryByRole('button')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Admin' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Linus Admin' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Role of Linus Admin' }).textContent).toMatch(/Admin/);
    expect(within(own).queryByRole('combobox')).toBeNull();
    fireEvent.click(screen.getByRole('combobox', { name: 'Role of Grace Hopper' }));
    fireEvent.click(await screen.findByRole('option', { name: /Admin/ }));
    await waitFor(() => expect(service.setProjectMemberRole).toHaveBeenCalledWith('grace', 'admin'));
    await waitFor(() => expect(
      screen.getByRole('combobox', { name: 'Role of Grace Hopper' }).textContent
    ).toMatch(/Admin/));
  });

  it('lets an admin invite members and remove members only', async () => {
    service.createInvitation.mockResolvedValue({
      token: 'tok9', role: 'member', project: 'demo-shop', expires_at: '2026-11-20T10:00:00Z'
    });
    renderPage(<ProjectMembersPage />, { role: 'admin' });
    await screen.findByTestId('project-member-grace');
    expect(screen.queryByRole('radio', { name: 'Admin' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Grace Hopper' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /remove ada/i })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave Demo Shop' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /create invitation link/i }));
    await screen.findByDisplayValue(`${window.location.origin}/app/invite/tok9`);
    expect(service.createInvitation).toHaveBeenCalledWith('member');
  });

  it('lets an owner create an invitation link for the chosen role', async () => {
    service.createInvitation.mockResolvedValue({
      token: 'tok123', role: 'member', project: 'demo-shop', expires_at: '2026-11-20T10:00:00Z'
    });
    renderPage(<ProjectMembersPage />, { role: 'owner' });
    fireEvent.click(await screen.findByRole('button', { name: /create invitation link/i }));
    const link = await screen.findByDisplayValue(`${window.location.origin}/app/invite/tok123`);
    expect(link.readOnly).toBe(true);
    expect(service.createInvitation).toHaveBeenCalledWith('member');
    expect(screen.getByText(/link for one member, valid until/i)).toBeTruthy();
  });

  it('removes a member only after the owner confirms, then reloads the list', async () => {
    service.removeProjectMember.mockResolvedValue('');
    renderPage(<ProjectMembersPage />, { role: 'owner' });
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Grace Hopper' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/remove grace hopper\?/i);
    expect(service.removeProjectMember).not.toHaveBeenCalled();
    service.listProjectMembers.mockResolvedValue([MEMBERS[0], MEMBERS[2]]);
    fireEvent.click(within(dialog).getByRole('button', { name: /remove member/i }));
    await waitFor(() => expect(screen.queryByTestId('project-member-grace')).toBeNull());
    expect(service.removeProjectMember).toHaveBeenCalledWith('grace');
    expect(screen.getByRole('heading', { name: 'Members (2)' })).toBeTruthy();
  });
});
