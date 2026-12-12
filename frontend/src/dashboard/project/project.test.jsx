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
  getActiveProject: () => 'demo-shop',
  getProject: vi.fn(),
  listProjectMembers: vi.fn(),
  removeProjectMember: vi.fn(),
  rotateIngestKey: vi.fn(),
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
  }
];

const reloadProjects = vi.fn(() => Promise.resolve([]));

const renderPage = (page, { isOwner }) => render(
  <MantineProvider theme={theme} env="test">
    <UserContext.Provider value={{ state: { auth: true, user: { username: 'ada' } } }}>
      <ProjectContext.Provider value={{
        project: { slug: 'demo-shop', name: 'Demo Shop', role: isOwner ? 'owner' : 'member' },
        isOwner,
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
    renderPage(<ProjectSettingsPage />, { isOwner: false });
    expect((await screen.findByTestId('project-snippet')).textContent).toBe(PROJECT.snippet);
    expect(screen.getByTestId('project-ingest-key').textContent).toBe('pk_demo');
    expect(screen.getByLabelText(/project name/i).disabled).toBe(true);
    expect(screen.getByLabelText(/allowed origins/i).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /save settings/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /issue a new key/i })).toBeNull();
    expect(screen.getByText(/only project owners/i)).toBeTruthy();
  });

  it('lets an owner save the settings with parsed origins', async () => {
    service.updateProject.mockResolvedValue({
      ...PROJECT, name: 'Shop', allowed_origins: ['http://localhost:5174', 'https://shop.example.test']
    });
    renderPage(<ProjectSettingsPage />, { isOwner: true });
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
    renderPage(<ProjectSettingsPage />, { isOwner: true });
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
    renderPage(<ProjectSettingsPage />, { isOwner: true });
    fireEvent.click(await screen.findByRole('button', { name: /issue a new key/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/stops working at once/i);
    expect(service.rotateIngestKey).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: /issue new key/i }));
    await waitFor(() => expect(screen.getByTestId('project-ingest-key').textContent).toBe('pk_new'));
    expect(service.rotateIngestKey).toHaveBeenCalledTimes(1);
  });

  it('offers a retry when the settings cannot be loaded', async () => {
    service.getProject.mockRejectedValueOnce(new Error('down')).mockResolvedValue(PROJECT);
    renderPage(<ProjectSettingsPage />, { isOwner: true });
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be loaded/);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('project-snippet')).toBeTruthy();
  });
});

describe('ProjectMembersPage', () => {
  it('shows members the list without invite or remove controls', async () => {
    renderPage(<ProjectMembersPage />, { isOwner: false });
    const row = await screen.findByTestId('project-member-grace');
    expect(row.textContent).toMatch(/Grace Hopper/);
    expect(row.textContent).toMatch(/@grace · grace@example\.test/);
    expect(screen.getByTestId('project-member-ada').textContent).toMatch(/\(you\).*Owner/);
    expect(screen.getByRole('heading', { name: 'Members (2)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /create invitation link/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /remove/i })).toBeNull();
  });

  it('lets an owner create an invitation link for the chosen role', async () => {
    service.createInvitation.mockResolvedValue({
      token: 'tok123', role: 'member', project: 'demo-shop', expires_at: '2026-11-20T10:00:00Z'
    });
    renderPage(<ProjectMembersPage />, { isOwner: true });
    fireEvent.click(await screen.findByRole('button', { name: /create invitation link/i }));
    const link = await screen.findByDisplayValue(`${window.location.origin}/app/invite/tok123`);
    expect(link.readOnly).toBe(true);
    expect(service.createInvitation).toHaveBeenCalledWith('member');
    expect(screen.getByText(/link for one member, valid until/i)).toBeTruthy();
  });

  it('removes a member only after the owner confirms, then reloads the list', async () => {
    service.removeProjectMember.mockResolvedValue('');
    renderPage(<ProjectMembersPage />, { isOwner: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Grace Hopper' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/remove grace hopper\?/i);
    expect(service.removeProjectMember).not.toHaveBeenCalled();
    service.listProjectMembers.mockResolvedValue([MEMBERS[0]]);
    fireEvent.click(within(dialog).getByRole('button', { name: /remove member/i }));
    await waitFor(() => expect(screen.queryByTestId('project-member-grace')).toBeNull());
    expect(service.removeProjectMember).toHaveBeenCalledWith('grace');
    expect(screen.getByRole('heading', { name: 'Members (1)' })).toBeTruthy();
  });
});
