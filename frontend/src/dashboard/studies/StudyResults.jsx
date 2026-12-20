import React, { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Alert, Button, CenteredLoader } from '../../ui';
import useScrollEdgeFades from '../../lib/useScrollEdgeFades';
import { useVisibleInterval } from '../../lib/useVisibleInterval';
import OutcomeBadge from '../evaluation/OutcomeBadge';
import { OUTCOME_OPTIONS, reasonText, signalCountsText } from '../evaluation/evaluationText';
import { ProjectActions } from '../project/ScBehaviorLensProject';
import { formatSessionStartedAt } from '../sessions/behaviorLensSessionRows';
import { sessionEvaluationLocation, studyPath } from '../shared/behaviorLensPaths';
import { TaskCard } from '../tasks/ScBehaviorLensTasks';
import {
  OutcomeCount,
  PassRateCell,
  PassRateEmpty,
  PassRateLabel,
  PassRateSegment,
  PassRateTrack,
  ResultsTable,
  SessionOpenLink,
  SessionStartedAt,
  StudyEmptyBody,
  StudyHeaderTitle,
  StudyResultsCard,
  StudyResultsHeading,
  StudyResultsSection,
  StudyResultsSectionHeader,
  StudyResultsSectionTitle,
  StudySectionCard,
  StudySectionHeader,
  StudyTableFade,
  StudyTableFrame,
  TableScroll
} from './ScBehaviorLensStudies';
import {
  attemptDuration,
  loadStudyAttempts,
  numberParticipants,
  resultsByTask
} from './studyHelpers';

const REFRESH_MS = 30_000;
const ROWS_STEP = 50;
// How close to the end of the list, in pixels, the next rows are added.
const NEAR_END = 200;

const SHORT_OUTCOME_HEADERS = {
  success: 'Success',
  failure: 'Failure',
  inconclusive: 'Inconclusive',
  technical_interruption: 'Interrupted'
};

const ScrollableTable = ({ children, contentKey, onNearEnd = undefined }) => {
  const { fadeBottom, fadeTop, scrollRef } = useScrollEdgeFades(contentKey);
  return (
    <StudyTableFrame>
      <StudyTableFade $edge="top" $opacity={fadeTop} aria-hidden="true" />
      <TableScroll
        ref={scrollRef}
        onScroll={onNearEnd && (({ currentTarget: list }) => {
          if (list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_END) onNearEnd();
        })}
      >
        {children}
      </TableScroll>
      <StudyTableFade $edge="bottom" $opacity={fadeBottom} aria-hidden="true" />
    </StudyTableFrame>
  );
};

ScrollableTable.propTypes = {
  children: PropTypes.node.isRequired,
  contentKey: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  onNearEnd: PropTypes.func
};

const PassRateBar = ({ counts }) => {
  const graded = OUTCOME_OPTIONS.reduce((sum, { value }) => sum + counts[value], 0);
  if (!graded) return <PassRateEmpty>—</PassRateEmpty>;
  const successPct = Math.round((100 * counts.success) / graded);
  return (
    <PassRateCell>
      <PassRateTrack aria-hidden="true">
        {OUTCOME_OPTIONS.map(({ value }) => {
          const pct = (100 * counts[value]) / graded;
          return pct > 0 ? <PassRateSegment key={value} $outcome={value} $pct={pct} /> : null;
        })}
      </PassRateTrack>
      <PassRateLabel>{`${successPct}%`}</PassRateLabel>
    </PassRateCell>
  );
};

PassRateBar.propTypes = {
  counts: PropTypes.objectOf(PropTypes.number).isRequired
};

const AttemptRow = ({ attempt, participant, returnTo }) => {
  const { evaluation } = attempt;
  return (
    <tr data-testid={`attempt-${attempt.id}`}>
      <th scope="row">{participant ? `Participant ${participant}` : 'Unknown'}</th>
      <td className="nowrap">{attempt.task_title}</td>
      <td>
        <OutcomeBadge
          ended={Boolean(attempt.end_reason)}
          outcome={evaluation?.outcome}
          title={reasonText(evaluation)}
        />
      </td>
      <td className="number">{attemptDuration(attempt)}</td>
      <td className="quiet">{signalCountsText(attempt.signals)}</td>
      <td className="nowrap">
        {attempt.session_id && (
          <SessionOpenLink to={sessionEvaluationLocation(attempt.session_id, { returnTo })}>
            Open session
          </SessionOpenLink>
        )}
        <SessionStartedAt>{formatSessionStartedAt(attempt.started_at)}</SessionStartedAt>
      </td>
    </tr>
  );
};

AttemptRow.propTypes = {
  attempt: PropTypes.object.isRequired,
  participant: PropTypes.number,
  returnTo: PropTypes.string.isRequired
};

// Unified Results card: the By task table and the Attempts table.
const StudyResults = ({ closed = false, studyId, tasks }) => {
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

  if (failed && !attempts) {
    return (
      <TaskCard aria-labelledby="study-results-title">
        <StudyHeaderTitle id="study-results-title">Study results</StudyHeaderTitle>
        <Alert colorStyle="error" compact role="alert" description="The results could not be loaded." />
        <ProjectActions>
          <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
        </ProjectActions>
      </TaskCard>
    );
  }

  if (!attempts) {
    return (
      <TaskCard aria-labelledby="study-results-title">
        <StudyHeaderTitle id="study-results-title">Study results</StudyHeaderTitle>
        <CenteredLoader />
      </TaskCard>
    );
  }

  if (attempts.length === 0) {
    return (
      <StudySectionCard aria-labelledby="study-results-title">
        <StudySectionHeader>
          <StudyHeaderTitle id="study-results-title">Study results</StudyHeaderTitle>
        </StudySectionHeader>
        <StudyEmptyBody>
          {closed ? 'Nobody started a task.' : 'Nobody has started a task yet. Attempts appear here as people take part.'}
        </StudyEmptyBody>
      </StudySectionCard>
    );
  }

  const numbers = numberParticipants(attempts);
  const taskRows = resultsByTask(attempts, tasks);
  const visibleAttempts = attempts.slice(0, rows);

  return (
    <StudyResultsCard aria-labelledby="study-results-title">
      <StudyResultsHeading id="study-results-title">Study results</StudyResultsHeading>
      <StudyResultsSection aria-labelledby="study-by-task-title">
        <StudyResultsSectionHeader>
          <StudyResultsSectionTitle id="study-by-task-title">By task</StudyResultsSectionTitle>
        </StudyResultsSectionHeader>
        <ScrollableTable contentKey={taskRows.length}>
          <ResultsTable aria-label="Results by task">
            <thead>
              <tr>
                <th scope="col">Task</th>
                <th scope="col">Success rate</th>
                <th scope="col" className="number">Attempts</th>
                {OUTCOME_OPTIONS.map(({ value, label }) => (
                  <th key={value} scope="col" className="number" title={label}>
                    {SHORT_OUTCOME_HEADERS[value] || label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {taskRows.map((row, index) => (
                <tr key={row.taskId}>
                  <th scope="row">{`${index + 1}. ${row.title}`}</th>
                  <td><PassRateBar counts={row.counts} /></td>
                  <td className="number">
                    <OutcomeCount $count={row.attempts}>{row.attempts}</OutcomeCount>
                  </td>
                  {OUTCOME_OPTIONS.map(({ value }) => (
                    <td key={value} className="number">
                      <OutcomeCount $count={row.counts[value]} $outcome={value}>
                        {row.counts[value]}
                      </OutcomeCount>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </ResultsTable>
        </ScrollableTable>
      </StudyResultsSection>

      <StudyResultsSection aria-labelledby="study-attempts-title">
        <StudyResultsSectionHeader>
          <StudyResultsSectionTitle id="study-attempts-title">Attempts</StudyResultsSectionTitle>
        </StudyResultsSectionHeader>
        <ScrollableTable
          contentKey={`${visibleAttempts.length}:${attempts.length}`}
          onNearEnd={attempts.length > rows ? () => setRows(rows + ROWS_STEP) : undefined}
        >
          <ResultsTable aria-label="Attempts">
            <thead>
              <tr>
                <th scope="col">Participant</th>
                <th scope="col">Task</th>
                <th scope="col">Outcome</th>
                <th scope="col" className="number">Time</th>
                <th scope="col">Signals</th>
                <th scope="col">Session</th>
              </tr>
            </thead>
            <tbody>
              {visibleAttempts.map(attempt => (
                <AttemptRow
                  key={attempt.id}
                  attempt={attempt}
                  participant={numbers.get(attempt.participant_id)}
                  returnTo={studyPath(studyId)}
                />
              ))}
            </tbody>
          </ResultsTable>
        </ScrollableTable>
      </StudyResultsSection>
    </StudyResultsCard>
  );
};

StudyResults.propTypes = {
  closed: PropTypes.bool,
  studyId: PropTypes.string.isRequired,
  // The study's own tasks, in its order.
  tasks: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired
  })).isRequired
};

export default StudyResults;
