import React, {
  useEffect, useMemo, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import {
  Alert, CenteredLoader, Modal, ModalBody, ModalHeader
} from '../../ui';
import { IconMagnifyingGlass } from '../../ui/icons';
import useScrollEdgeFades from '../../lib/useScrollEdgeFades';
import { listRecordedRules } from '../../services/BehaviorLensService';
import { apiErrorMessage } from '../project/projectHelpers';
import { SessionListFade } from '../sessions/ScBehaviorLensSessionListPage';
import { formatReplayTimestamp } from '../shared/behaviorLensNoteTimestamps';
import openSessionMenu from './openSessionMenu';
import SessionPicker from './SessionPicker';
import { INTERACTION_WORDS } from './taskCriteria';
import {
  Note,
  PickerList,
  PickerListFrame,
  PickerRow,
  PickerRowButton,
  PickerSearchInput,
  PickerText,
  PickerTime,
  SessionDialogBody,
  TaskSearchWrap
} from './ScBehaviorLensTasks';

const TITLE = 'Choose an element';
// A list this short is read faster than it is searched.
const UNSEARCHED_ITEMS = 5;

// Clicked “Add to cart” reads better than its selector, which is shown below it.
const titleOf = ({ description, element, rule }) => (
  element ? `${INTERACTION_WORDS[rule.interaction]} “${element}”` : description
);

// search-input for [data-testid="search-input"]; any other selector as it is.
const shortSelector = selector => (
  /^\[data-testid="([^"]+)"\]$/.exec(selector)?.[1] || selector
);

const NOTHING = { error: '', items: null, total: 0 };

// Takes an element rule from what someone clicked, changed or submitted in a recorded session.
const PickRuleDialog = ({
  isOpen, onClose, onPick, onSessionChange, session = null
}) => {
  const [state, setState] = useState(NOTHING);
  const [term, setTerm] = useState('');
  const pickerRef = useRef(null);
  const sessionId = session?.id;

  useEffect(() => {
    if (!isOpen) return undefined;
    setState(NOTHING);
    setTerm('');
    if (!sessionId) return undefined;
    let active = true;
    listRecordedRules(sessionId)
      .then(({ items, total }) => {
        if (active) setState({ error: '', items, total });
      })
      .catch(error => {
        if (active) {
          setState({
            ...NOTHING, error: apiErrorMessage(error, 'This session could not be read. Try again.')
          });
        }
      });
    return () => {
      active = false;
    };
  }, [isOpen, sessionId]);

  const { error, items, total } = state;
  const shown = useMemo(() => {
    const wanted = term.trim().toLowerCase();
    return (items || []).filter(item => (
      `${titleOf(item)} ${item.description}`.toLowerCase().includes(wanted)
    ));
  }, [items, term]);
  const { fadeBottom, fadeTop, scrollRef } = useScrollEdgeFades(shown.length);

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      onOpened={() => openSessionMenu(pickerRef.current)}
      size="medium"
      ariaLabel={TITLE}
    >
      <ModalHeader
        title={TITLE}
        description="Open a visit and choose an element interacted with during it."
        closeButtonVisible
      />
      <ModalBody>
        <SessionDialogBody>
          <SessionPicker
            ref={pickerRef}
            id="pick-rule-session"
            session={session}
            onChange={onSessionChange}
          />
          {error && <Alert colorStyle="error" compact role="alert" description={error} />}
          {sessionId && !items && !error && <CenteredLoader />}
          {items?.length === 0 && (
            <Note role="status">No element interactions were recorded in this visit.</Note>
          )}
          {items?.length > UNSEARCHED_ITEMS && (
            <TaskSearchWrap>
              <IconMagnifyingGlass aria-hidden="true" />
              <PickerSearchInput
                type="search"
                aria-label="Search elements"
                placeholder="Search elements"
                value={term}
                onChange={event => setTerm(event.target.value)}
              />
            </TaskSearchWrap>
          )}
          {items?.length > 0 && shown.length === 0 && (
            <Note role="status">Nothing matches.</Note>
          )}
          {shown.length > 0 && (
            <PickerListFrame>
              <PickerList ref={scrollRef} aria-label="Elements in this session">
                {shown.map(item => (
                  <PickerRow key={item.description} data-testid="recorded-rule">
                    <PickerRowButton
                      type="button"
                      aria-label={`Use: ${titleOf(item)}`}
                      onClick={() => onPick(item.rule)}
                    >
                      <PickerText>
                        <span>{titleOf(item)}</span>
                        {item.element && <small>{shortSelector(item.rule.selector)}</small>}
                      </PickerText>
                      <PickerTime>{formatReplayTimestamp(item.replay_time_ms)}</PickerTime>
                    </PickerRowButton>
                  </PickerRow>
                ))}
              </PickerList>
              <SessionListFade aria-hidden="true" $edge="top" $opacity={fadeTop} />
              <SessionListFade aria-hidden="true" $edge="bottom" $opacity={fadeBottom} />
            </PickerListFrame>
          )}
          {items && total > items.length && (
            <Note>{`Showing the first ${items.length} of ${total}.`}</Note>
          )}
        </SessionDialogBody>
      </ModalBody>
    </Modal>
  );
};

PickRuleDialog.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onPick: PropTypes.func.isRequired,
  onSessionChange: PropTypes.func.isRequired,
  session: PropTypes.object
};

export default PickRuleDialog;
