import React, { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { Alert, Button, CenteredLoader } from '../../ui';
import { useVisibleInterval } from '../../lib/useVisibleInterval';
import OutcomeBadge from '../evaluation/OutcomeBadge';
import { OUTCOME_OPTIONS, reasonText, signalCountsText } from '../evaluation/evaluationText';
import {
  ProjectActions, ProjectCard, ProjectCardTitle, ProjectCopy
} from '../project/ScBehaviorLensProject';
import { formatSessionStartedAt } from '../sessions/behaviorLensSessionRows';
import { sessionEvaluationLocation, studyPath } from '../shared/behaviorLensPaths';
import { Note } from '../tasks/ScBehaviorLensTasks';
import { ResultsTable, TableScroll } from './ScBehaviorLensStudies';
import {
  attemptDuration, inconclusiveShare, loadStudyAttempts, numberParticipants, resultsByTask
} from './studyHelpers';

const REFRESH_MS = 30_000;
const ROWS_STEP = 50;

const AttemptRow = ({ attempt, participant, returnTo }) => {
  const { evaluation } = attempt;
  return (
    <tr data-testid={`attempt-${attempt.id}`}>
      <th scope="row">{participant ? `Participant ${participant}` : 'Unknown'}</th>
      <td>{attempt.task_title}</td>
      <td>
        <OutcomeBadge
          ended={Boolean(attempt.end_reason)}
          outcome={evaluation?.outcome}
          title={reasonText(evaluation)}
        />
      </td>
      <td className="number">{attemptDuration(attempt)}</td>
      <td className="quiet">{signalCountsText(attempt.signals)}</td>
      <td className="quiet">{formatSessionStartedAt(attempt.started_at)}</td>
      <td className="number">
        {attempt.session_id && (
          <Link to={sessionEvaluationLocation(attempt.session_id, { returnTo })}>Open session</Link>
        )}
      </td>
    </tr>
  );
};

AttemptRow.propTypes = {
  attempt: PropTypes.object.isRequired,
  participant: PropTypes.number,
  returnTo: PropTypes.string.isRequired
};

// How a study's attempts went: by task, then each attempt. Kept up to date quietly.
const StudyResults = ({ studyId, tasks }) => {
  const [attempts, setAttempts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState(ROWS_STEP);

  const load = useCallback(() => {
    setFailed(false);
    loadStudyAttempts(studyId).then(setAttempts).catch(() => setFailed(true));
  }, [studyId]);

  useEffect(() => {
    load();
  }, [load]);

  useVisibleInterval(
    () => loadStudyAttempts(studyId).then(setAttempts).catch(() => {}),
    REFRESH_MS,
    { enabled: attempts !== null }
  );

  const numbers = numberParticipants(attempts || []);
  const share = inconclusiveShare(attempts || []);

  return (
    <ProjectCard aria-labelledby="study-results-title">
      <ProjectCardTitle id="study-results-title">Results</ProjectCardTitle>
      {failed && !attempts && (
        <>
          <Alert colorStyle="error" compact role="alert" description="The results could not be loaded." />
          <ProjectActions>
            <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
          </ProjectActions>
        </>
      )}
      {!attempts && !failed && <CenteredLoader />}
      {attempts && attempts.length === 0 && (
        <ProjectCopy>Nobody has started a task yet. Attempts appear here as people take part.</ProjectCopy>
      )}
      {attempts && attempts.length > 0 && (
        <>
          <TableScroll>
            <ResultsTable aria-label="Results by task">
              <thead>
                <tr>
                  <th scope="col">Task</th>
                  <th scope="col" className="number">Attempts</th>
                  {OUTCOME_OPTIONS.map(({ value, label }) => (
                    <th key={value} scope="col" className="number">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {resultsByTask(attempts, tasks).map(row => (
                  <tr key={row.taskId}>
                    <th scope="row">{row.title}</th>
                    <td className="number">{row.attempts}</td>
                    {OUTCOME_OPTIONS.map(({ value }) => (
                      <td key={value} className="number">{row.counts[value]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </ResultsTable>
          </TableScroll>
          {share !== null && (
            <Note>
              {`Inconclusive: ${share}% of graded attempts. These have a part of their recording missing that could hide a success. Below 15% is fine.`}
            </Note>
          )}
          <TableScroll>
            <ResultsTable aria-label="Attempts">
              <thead>
                <tr>
                  <th scope="col">Who</th>
                  <th scope="col">Task</th>
                  <th scope="col">Outcome</th>
                  <th scope="col" className="number">Time</th>
                  <th scope="col">Signals</th>
                  <th scope="col">Started</th>
                  <th scope="col" aria-label="Session" />
                </tr>
              </thead>
              <tbody>
                {attempts.slice(0, rows).map(attempt => (
                  <AttemptRow
                    key={attempt.id}
                    attempt={attempt}
                    participant={numbers.get(attempt.participant_id)}
                    returnTo={studyPath(studyId)}
                  />
                ))}
              </tbody>
            </ResultsTable>
          </TableScroll>
          {attempts.length > rows && (
            <ProjectActions>
              <Button
                variant="outline"
                colorStyle="secondary"
                onClick={() => setRows(current => current + ROWS_STEP)}
              >
                Show more
              </Button>
              <Note>{`Showing ${rows} of ${attempts.length} attempts.`}</Note>
            </ProjectActions>
          )}
        </>
      )}
    </ProjectCard>
  );
};

StudyResults.propTypes = {
  studyId: PropTypes.string.isRequired,
  // The study's own tasks, in its order.
  tasks: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired
  })).isRequired
};

export default StudyResults;
