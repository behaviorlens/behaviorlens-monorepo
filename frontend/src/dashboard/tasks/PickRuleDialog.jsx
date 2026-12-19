import React, { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Alert, Button, Checkbox, InputText, Loader, Modal, ModalBody, ModalHeader
} from '../../ui';
import { listRecordedRules } from '../../services/BehaviorLensService';
import { apiErrorMessage } from '../project/projectHelpers';
import { formatReplayTimestamp } from '../shared/behaviorLensNoteTimestamps';
import SessionPicker from './SessionPicker';
import { INTERACTION_WORDS, propertyText } from './taskCriteria';
import {
  Note, PickerBody, PickerList, PickerProperties, PickerRow, PickerText, PickerTime
} from './ScBehaviorLensTasks';

// Clicked “Add to cart” reads better than its selector, which is shown below it.
const titleOf = ({ description, element, rule }) => (
  rule.type === 'interaction_occurred' && element
    ? `${INTERACTION_WORDS[rule.interaction]} “${element}”`
    : description
);

const RecordedRule = ({ item, onUse }) => {
  const [chosen, setChosen] = useState([]);
  const toggle = index => setChosen(current => (
    current.includes(index) ? current.filter(other => other !== index) : [...current, index]
  ));
  const use = () => onUse(item.rule.type === 'custom_event'
    ? { ...item.rule, properties: item.properties.filter((property, index) => chosen.includes(index)) }
    : item.rule);

  return (
    <PickerRow data-testid="recorded-rule">
      <PickerTime>{formatReplayTimestamp(item.replay_time_ms)}</PickerTime>
      <PickerText>
        <span>{titleOf(item)}</span>
        {item.rule.type === 'interaction_occurred' && item.element && (
          <code title={item.rule.selector}>{item.rule.selector}</code>
        )}
        {item.properties.length > 0 && (
          <PickerProperties role="group" aria-label="Only where">
            {item.properties.map((property, index) => (
              <Checkbox
                key={propertyText(property)}
                size="small"
                label={`Only where ${propertyText(property)}`}
                checked={chosen.includes(index)}
                onChange={() => toggle(index)}
              />
            ))}
          </PickerProperties>
        )}
      </PickerText>
      <Button
        variant="outline"
        colorStyle="secondary"
        aria-label={`Use: ${titleOf(item)}`}
        onClick={use}
      >
        Use
      </Button>
    </PickerRow>
  );
};

RecordedRule.propTypes = {
  item: PropTypes.object.isRequired,
  onUse: PropTypes.func.isRequired
};

const NOTHING = { error: '', items: null, total: 0 };

// Takes a rule from what a recorded session shows: a page, a click or a site event.
const PickRuleDialog = ({
  isOpen, onClose, onPick, onSessionChange, session = null, title
}) => {
  const [state, setState] = useState(NOTHING);
  const [term, setTerm] = useState('');
  const sessionId = session?.id;

  useEffect(() => {
    if (!isOpen || !sessionId) return undefined;
    let active = true;
    setState(NOTHING);
    setTerm('');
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

  return (
    <Modal open={isOpen} onClose={onClose} size="large" ariaLabel={title}>
      <ModalHeader
        title={title}
        description="Open a visit where it happened, and choose the moment that counts."
        closeButtonVisible
      />
      <ModalBody>
        <PickerBody>
          <SessionPicker id="pick-rule-session" session={session} onChange={onSessionChange} />
          {error && <Alert colorStyle="error" compact role="alert" description={error} />}
          {sessionId && !items && !error && <Loader />}
          {items && items.length === 0 && (
            <Note role="status">
              Nothing in this visit can be used as a rule: no second page, click or site event.
            </Note>
          )}
          {items && items.length > 0 && (
            <InputText
              type="search"
              aria-label="Filter what happened"
              placeholder="Filter, such as add to cart or order_placed"
              value={term}
              onChange={event => setTerm(event.target.value)}
            />
          )}
          {items && items.length > 0 && shown.length === 0 && (
            <Note role="status">Nothing matches.</Note>
          )}
          {shown.length > 0 && (
            <PickerList aria-label="What happened in this session">
              {shown.map(item => (
                <RecordedRule
                  key={`${sessionId}-${item.replay_time_ms}-${JSON.stringify([item.rule, item.properties])}`}
                  item={item}
                  onUse={onPick}
                />
              ))}
            </PickerList>
          )}
          {items && total > items.length && (
            <Note>{`Showing the first ${items.length} of ${total}.`}</Note>
          )}
        </PickerBody>
      </ModalBody>
    </Modal>
  );
};

PickRuleDialog.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onPick: PropTypes.func.isRequired,
  onSessionChange: PropTypes.func.isRequired,
  session: PropTypes.object,
  title: PropTypes.string.isRequired
};

export default PickRuleDialog;
