import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Alert, Button } from '../../ui';
import { tryCriteria } from '../../services/BehaviorLensService';
import CheckGroups from '../evaluation/CheckGroups';
import OutcomeBadge from '../evaluation/OutcomeBadge';
import { reasonText } from '../evaluation/evaluationText';
import {
  ProjectActions, ProjectCard, ProjectCardTitle, ProjectCopy
} from '../project/ScBehaviorLensProject';
import { apiErrorMessage } from '../project/projectHelpers';
import { sessionEvaluationLocation } from '../shared/behaviorLensPaths';
import SessionPicker from './SessionPicker';
import { GroupHeader, TrialItem } from './ScBehaviorLensTasks';

// Opens the replay in another tab, so nothing typed here is lost.
const openMoment = (sessionId, offsetMs) => {
  const { pathname, search } = sessionEvaluationLocation(sessionId, { offsetMs });
  window.open(`${pathname}${search}`, '_blank', 'noopener');
};

// Says what the criteria, as typed, would make of a recorded session. Nothing is saved.
// `checkCriteria` answers { criteria: { successCriteria, failureCriteria, timeLimitSeconds } },
// or { problem } and marks the rules that are not finished.
const TryCriteriaCard = ({
  checkCriteria, onSessionChange, revision, session = null
}) => {
  const [trying, setTrying] = useState(false);
  const [trial, setTrial] = useState(null);
  const [error, setError] = useState('');
  const sessionId = session?.id;
  // What a result is about: these criteria, on this session.
  const question = `${revision}:${sessionId}`;

  useEffect(() => {
    setError('');
  }, [question]);

  const run = () => {
    if (trying) return;
    const { criteria, problem: unfinished = '' } = checkCriteria();
    setTrial(null);
    setError(unfinished);
    if (unfinished) return;
    setTrying(true);
    tryCriteria(sessionId, criteria)
      .then(answer => setTrial({ ...answer, question }))
      .catch(problem => setError(
        apiErrorMessage(problem, 'The criteria could not be tried. Try again.')
      ))
      .then(() => setTrying(false));
  };

  return (
    <ProjectCard aria-labelledby="task-try-title">
      <ProjectCardTitle id="task-try-title">Try it on a session</ProjectCardTitle>
      <ProjectCopy>
        See what the rules above would say about a visit you already have. Nothing is saved.
      </ProjectCopy>
      <ProjectActions>
        <SessionPicker id="try-criteria-session" session={session} onChange={onSessionChange} />
        <Button
          variant="outline"
          colorStyle="secondary"
          disabled={!sessionId}
          loader={trying}
          loaderText="Trying"
          onClick={run}
        >
          Try the rules
        </Button>
      </ProjectActions>
      {error && <Alert colorStyle="error" compact role="alert" description={error} />}
      {trial?.question === question && (
        <div role="status" data-testid="criteria-trial">
          {trial.items.map(item => (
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
        </div>
      )}
    </ProjectCard>
  );
};

TryCriteriaCard.propTypes = {
  checkCriteria: PropTypes.func.isRequired,
  onSessionChange: PropTypes.func.isRequired,
  // Changes whenever the criteria or the time limit do.
  revision: PropTypes.number.isRequired,
  session: PropTypes.object
};

export default TryCriteriaCard;
