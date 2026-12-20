import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Alert, Button, CenteredLoader, Modal, ModalBody, ModalHeader
} from '../../ui';
import { tryCriteria } from '../../services/BehaviorLensService';
import CheckGroups from '../evaluation/CheckGroups';
import OutcomeBadge from '../evaluation/OutcomeBadge';
import { reasonText } from '../evaluation/evaluationText';
import { apiErrorMessage } from '../project/projectHelpers';
import { sessionEvaluationLocation } from '../shared/behaviorLensPaths';
import openSessionMenu from './openSessionMenu';
import SessionPicker from './SessionPicker';
import {
  GroupHeader,
  SessionDialogBody,
  TrialItem,
  TrialPanel
} from './ScBehaviorLensTasks';

// Opens the replay in another tab, so nothing typed here is lost.
const openMoment = (sessionId, offsetMs) => {
  const { pathname, search } = sessionEvaluationLocation(sessionId, { offsetMs });
  window.open(`${pathname}${search}`, '_blank', 'noopener');
};

// Says what the rules, as typed, would make of a recorded session. Nothing is saved.
// `criteria` is { successCriteria, failureCriteria, timeLimitSeconds }; the page opens this
// only once the rules are finished.
const TestRulesDialog = ({
  criteria = null, isOpen, onClose, onSessionChange, revision, session = null
}) => {
  // { question, items } or { question, error }: the last answer, and what it was about.
  const [answer, setAnswer] = useState(null);
  const [retries, setRetries] = useState(0);
  const pickerRef = useRef(null);
  const sessionId = session?.id;
  // These rules, on this session.
  const question = `${revision}:${sessionId}`;
  const current = answer?.question === question ? answer : null;

  // Choosing a session is enough to test it.
  useEffect(() => {
    if (!isOpen || !criteria || !sessionId) return undefined;
    let active = true;
    tryCriteria(sessionId, criteria)
      .then(({ items }) => {
        if (active) setAnswer({ question, items });
      })
      .catch(problem => {
        if (active) {
          setAnswer({
            question, error: apiErrorMessage(problem, 'The rules could not be tested.')
          });
        }
      });
    return () => {
      active = false;
    };
  }, [criteria, isOpen, question, retries, sessionId]);

  const tryAgain = () => {
    setAnswer(null);
    setRetries(count => count + 1);
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      onOpened={() => openSessionMenu(pickerRef.current)}
      size="medium"
      ariaLabel="Test rules on a session"
    >
      <ModalHeader
        title="Test rules on a session"
        description="See how a past visit would be graded. Nothing is saved."
        closeButtonVisible
      />
      <ModalBody>
        <SessionDialogBody>
          <SessionPicker
            ref={pickerRef}
            id="test-rules-session"
            session={session}
            onChange={onSessionChange}
          />
          {sessionId && !current && <CenteredLoader />}
          {current?.error && (
            <>
              <Alert colorStyle="error" compact role="alert" description={current.error} />
              <div>
                <Button variant="outline" colorStyle="secondary" onClick={tryAgain}>Try again</Button>
              </div>
            </>
          )}
          {current?.items && (
            <TrialPanel role="status" data-testid="criteria-trial">
              {current.items.map(item => (
                <TrialItem key={item.attempt_id || 'visit'}>
                  <GroupHeader>
                    <OutcomeBadge outcome={item.outcome} />
                    <span>
                      {item.attempt_id
                        ? `Attempt at “${item.task_title}”. `
                        : 'If this whole visit had been one attempt. '}
                      {reasonText(item)}
                    </span>
                  </GroupHeader>
                  <CheckGroups
                    checks={item.checks}
                    onSeek={offsetMs => openMoment(sessionId, offsetMs)}
                  />
                </TrialItem>
              ))}
            </TrialPanel>
          )}
        </SessionDialogBody>
      </ModalBody>
    </Modal>
  );
};

TestRulesDialog.propTypes = {
  criteria: PropTypes.object,
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSessionChange: PropTypes.func.isRequired,
  // Changes whenever the rules or the time limit do, so an old result is not shown.
  revision: PropTypes.number.isRequired,
  session: PropTypes.object
};

export default TestRulesDialog;
