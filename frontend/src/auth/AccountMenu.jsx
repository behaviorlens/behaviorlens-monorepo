import React, { useContext, useState } from 'react';
import PropTypes from 'prop-types';
import {
  AvatarImage, Menu, MenuItem, MenuItemButton, MenuItemIcon, MenuItemTitle, MenuList
} from '../ui';
import { IconArrowRightFromBracket, IconChevronDown } from '../ui/icons';
import { PROJECT_ROLE_LABELS, ProjectContext } from '../contexts/ProjectContext';

const getInitials = name => String(name || '')
  .trim()
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map(part => part[0].toUpperCase())
  .join('') || '?';

// The header's account pill: initials, name and a chevron, opening a menu with
// who is signed in, their role in this project, and Sign out.
const AccountMenu = ({ onSignOut, user }) => {
  const [open, setOpen] = useState(false);
  const { project } = useContext(ProjectContext);
  const role = PROJECT_ROLE_LABELS[project?.role];

  return (
    <Menu
      className="account-menu"
      open={open}
      setOpen={setOpen}
      placement="bottom-end"
      triggerElement={isOpen => (
        <button
          type="button"
          className="account-menu-trigger"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-label={`Account: ${user.displayName}`}
        >
          <span className="account-menu-avatar" aria-hidden="true">
            <AvatarImage src={user.avatarUrl} fallback={getInitials(user.displayName)} />
          </span>
          <span className="standalone-user">{user.displayName}</span>
          <IconChevronDown className="account-menu-chevron" aria-hidden="true" />
        </button>
      )}
    >
      <MenuList aria-label="Account">
        <div className="account-menu-header">
          <div className="account-menu-name">{user.displayName}</div>
          {role && <div className="account-menu-details">{role}</div>}
        </div>
        <MenuItem>
          <MenuItemButton className="account-menu-sign-out" closeMenuOnClick onClick={onSignOut}>
            <MenuItemIcon icon={IconArrowRightFromBracket} />
            <MenuItemTitle>Sign out</MenuItemTitle>
          </MenuItemButton>
        </MenuItem>
      </MenuList>
    </Menu>
  );
};

AccountMenu.propTypes = {
  onSignOut: PropTypes.func.isRequired,
  user: PropTypes.shape({
    avatarUrl: PropTypes.string,
    displayName: PropTypes.string
  }).isRequired
};

export default AccountMenu;
