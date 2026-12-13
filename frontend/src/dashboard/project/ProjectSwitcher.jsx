import React, { useState } from 'react';
import PropTypes from 'prop-types';
import {
  InputText, Menu, MenuItem, MenuItemButton, MenuItemIcon, MenuList
} from '../../ui';
import {
  IconCheck, IconChevronsUpDown, IconMagnifyingGlass, IconPlus
} from '../../ui/icons';
import { projectPath } from '../shared/behaviorLensPaths';
import { PROJECT_ROLE_LABELS } from '../../contexts/ProjectContext';
import { filterProjects } from './projectHelpers';

// More projects than this and the menu offers a search box.
export const SEARCH_MIN_PROJECTS = 6;

// Opens a project as a fresh page load, so nothing a page cached about the
// previous project (reviewers, review states, filters) carries over.
export const openProject = slug => window.location.assign(projectPath(slug));

// The header's project breadcrumb, "BehaviorLens / Demo Shop": a menu of the user's
// projects, then "New project".
const ProjectSwitcher = ({ currentSlug = '', onNewProject, projects }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const current = projects.find(project => project.slug === currentSlug) || null;
  const searchable = projects.length >= SEARCH_MIN_PROJECTS;
  const shown = searchable ? filterProjects(projects, query) : projects;

  const changeOpen = next => {
    setOpen(next);
    if (!next) setQuery('');
  };

  return (
    <div className="project-switcher">
      <span className="project-switcher-separator" aria-hidden="true">/</span>
      <Menu
        className="project-switcher-menu"
        open={open}
        setOpen={changeOpen}
        triggerElement={isOpen => (
          <button
            type="button"
            className="project-switcher-trigger"
            aria-haspopup="menu"
            aria-expanded={isOpen}
            aria-label={current ? `Project: ${current.name}. Switch project` : 'Choose a project'}
          >
            <span className="project-switcher-name">{current ? current.name : 'Choose a project'}</span>
            <IconChevronsUpDown className="project-switcher-chevron" aria-hidden="true" />
          </button>
        )}
      >
        <MenuList aria-label="Your projects">
          {searchable && (
            <div className="project-switcher-search">
              <InputText
                size="small"
                aria-label="Find a project"
                placeholder="Find a project"
                value={query}
                autoFocus
                leftSection={<IconMagnifyingGlass aria-hidden="true" />}
                onChange={event => setQuery(event.currentTarget.value)}
              />
            </div>
          )}
          <div className="project-switcher-heading">Your projects</div>
          {shown.map(project => {
            const isCurrent = project.slug === currentSlug;
            return (
              <MenuItem key={project.slug}>
                <MenuItemButton
                  className="project-switcher-option"
                  aria-current={isCurrent ? 'page' : undefined}
                  data-current={isCurrent || undefined}
                  closeMenuOnClick
                  onClick={() => {
                    if (!isCurrent) openProject(project.slug);
                  }}
                >
                  <span className="project-switcher-option-text">
                    <span className="project-switcher-option-name">{project.name}</span>
                    <span className="project-switcher-option-slug">{project.slug}</span>
                  </span>
                  {isCurrent ? (
                    <IconCheck className="project-switcher-check" aria-label="Current project" />
                  ) : (
                    <span className="project-switcher-role">
                      {PROJECT_ROLE_LABELS[project.role] || PROJECT_ROLE_LABELS.member}
                    </span>
                  )}
                </MenuItemButton>
              </MenuItem>
            );
          })}
          {shown.length === 0 && (
            <p className="project-switcher-empty">No project matches “{query.trim()}”.</p>
          )}
          <div className="project-switcher-divider" role="separator" />
          <MenuItem>
            <MenuItemButton className="project-switcher-action" closeMenuOnClick onClick={onNewProject}>
              <MenuItemIcon icon={IconPlus} />
              New project
            </MenuItemButton>
          </MenuItem>
        </MenuList>
      </Menu>
    </div>
  );
};

ProjectSwitcher.propTypes = {
  currentSlug: PropTypes.string,
  onNewProject: PropTypes.func.isRequired,
  projects: PropTypes.arrayOf(PropTypes.shape({
    slug: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    role: PropTypes.string
  })).isRequired
};

export default ProjectSwitcher;
