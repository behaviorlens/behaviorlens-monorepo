import {
  cleanup, fireEvent, render, screen, within
} from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import {
  afterEach, beforeAll, beforeEach, describe, expect, it, vi
} from 'vitest';
import { theme } from '../../ui/theme';
import { filterProjects } from './projectHelpers';

vi.mock('../../services/BehaviorLensService', () => ({ getActiveProject: () => 'demo-shop' }));

const { default: ProjectSwitcher, SEARCH_MIN_PROJECTS } = await import('./ProjectSwitcher');

const PROJECTS = [
  { slug: 'agent-experiments', name: 'Agent Experiments', role: 'owner' },
  { slug: 'demo-shop', name: 'Demo Shop', role: 'owner' },
  { slug: 'load-test', name: 'Load Test', role: 'member' }
];

const handlers = { onNewProject: vi.fn() };

const renderSwitcher = (projects = PROJECTS, currentSlug = 'demo-shop') => render(
  <MantineProvider theme={theme} env="test">
    <ProjectSwitcher currentSlug={currentSlug} projects={projects} {...handlers} />
  </MantineProvider>
);

const openMenu = () => {
  fireEvent.click(screen.getByRole('button', { name: /Switch project/ }));
  return screen.getByRole('menu', { name: 'Your projects' });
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
  handlers.onNewProject.mockReset();
});

afterEach(cleanup);

describe('ProjectSwitcher', () => {
  it('shows the current project as a breadcrumb button', () => {
    renderSwitcher();
    const trigger = screen.getByRole('button', { name: 'Project: Demo Shop. Switch project' });
    expect(trigger.textContent).toBe('Demo Shop');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('lists each project by name, marks the current one and shows the role of the others', () => {
    renderSwitcher();
    const menu = openMenu();
    const options = within(menu).getAllByRole('menuitem');
    expect(options.map(option => option.textContent)).toEqual([
      'Agent Experimentsagent-experimentsOwner',
      'Demo Shopdemo-shop',
      'Load Testload-testMember',
      'New project'
    ]);
    expect(options[1].getAttribute('aria-current')).toBe('page');
    expect(within(options[1]).getByLabelText('Current project')).toBeTruthy();
    expect(within(menu).queryByRole('textbox')).toBeNull();
  });

  it('opens another project with a full page load and stays put on the current one', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    try {
      renderSwitcher();
      fireEvent.click(within(openMenu()).getByRole('menuitem', { name: /Demo Shop/ }));
      expect(assign).not.toHaveBeenCalled();
      fireEvent.click(within(openMenu()).getByRole('menuitem', { name: /Load Test/ }));
      expect(assign).toHaveBeenCalledWith('/app/p/load-test');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps new project as an action, apart from the projects', () => {
    renderSwitcher();
    fireEvent.click(within(openMenu()).getByRole('menuitem', { name: 'New project' }));
    expect(handlers.onNewProject).toHaveBeenCalledTimes(1);
  });

  it('offers a search box once there are many projects', () => {
    const many = Array.from({ length: SEARCH_MIN_PROJECTS }, (_, index) => ({
      slug: `project-${index + 1}`, name: `Project ${index + 1}`, role: 'member'
    }));
    renderSwitcher(many, 'project-1');
    const menu = openMenu();
    fireEvent.change(within(menu).getByRole('textbox', { name: 'Find a project' }), {
      target: { value: 'project 3' }
    });
    expect(within(menu).getAllByRole('menuitem', { name: /^Project \d/ })).toHaveLength(1);
    fireEvent.change(within(menu).getByRole('textbox', { name: 'Find a project' }), {
      target: { value: 'nothing' }
    });
    expect(within(menu).getByText('No project matches “nothing”.')).toBeTruthy();
  });

  it('asks for a project when the URL names none of the user’s projects', () => {
    renderSwitcher(PROJECTS, 'gone');
    fireEvent.click(screen.getByRole('button', { name: 'Choose a project' }));
    const menu = screen.getByRole('menu', { name: 'Your projects' });
    expect(within(menu).queryByLabelText('Current project')).toBeNull();
    expect(within(menu).getByRole('menuitem', { name: 'New project' })).toBeTruthy();
  });
});

describe('filterProjects', () => {
  it('filters projects by name or slug, ignoring case', () => {
    expect(filterProjects(PROJECTS, 'LOAD').map(project => project.slug)).toEqual(['load-test']);
    expect(filterProjects(PROJECTS, 'agent-exp').map(project => project.slug)).toEqual(['agent-experiments']);
    expect(filterProjects(PROJECTS, '  ')).toBe(PROJECTS);
  });
});
