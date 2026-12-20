import React, { forwardRef, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Dropdown, DropdownOption } from '../../ui';
import { listSessions } from '../../services/BehaviorLensService';
import {
  formatSessionDuration, formatSessionStartedAt, getSessionIdentity
} from '../sessions/behaviorLensSessionRows';

const SEARCH_DELAY_MS = 250;
// The search box and five sessions; the rest scroll. SessionDialogBody leaves room for it.
const MENU_HEIGHT = 219;

const sessionLabel = session => [
  getSessionIdentity(session, session.id),
  formatSessionStartedAt(session.started_at),
  formatSessionDuration(session.duration_s)
].join(' · ');

// Chooses one of the project's recorded sessions, newest first; typing searches them all.
// The ref is the box that opens the menu.
const SessionPicker = forwardRef(({ id, onChange, session = null }, ref) => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [term, setTerm] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      listSessions(50, 0, { q: term })
        .then(response => {
          if (!active) return;
          // An expired session has no recording left to read.
          setSessions((response?.sessions || []).filter(item => item.status !== 'expired'));
          setFailed(false);
          setLoading(false);
        })
        .catch(() => {
          if (!active) return;
          setFailed(true);
          setLoading(false);
        });
    }, term ? SEARCH_DELAY_MS : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term]);

  const options = session && !sessions.some(item => item.id === session.id)
    ? [session, ...sessions]
    : sessions;

  return (
    <Dropdown
      ref={ref}
      id={id}
      forceWidth
      value={session?.id || ''}
      placeholder="Choose a session"
      searchable="Search sessions"
      noResultFoundText={failed ? 'Sessions could not be loaded.' : 'No sessions found'}
      loader={loading}
      aria-label="Session"
      style={{ maxHeight: MENU_HEIGHT }}
      onOpenChange={open => {
        if (!open) setTerm('');
      }}
      onSearch={setTerm}
      onChange={value => onChange(options.find(item => item.id === value) || null)}
    >
      {options.map(item => (
        <DropdownOption key={item.id} value={item.id}>{sessionLabel(item)}</DropdownOption>
      ))}
    </Dropdown>
  );
});

SessionPicker.displayName = 'SessionPicker';

SessionPicker.propTypes = {
  id: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  session: PropTypes.object
};

export default SessionPicker;
