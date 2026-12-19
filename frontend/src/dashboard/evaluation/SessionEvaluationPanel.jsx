import React, { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { Alert, Button, Loader } from '../../ui';
import { useVisibleInterval } from '../../lib/useVisibleInterval';
import {
  listAttemptEvaluations, listAttempts, listSessionSignals
} from '../../services/BehaviorLensService';
import SeekClocks from '../ai-summary/SeekClocks';
import { taskPath } from '../shared/behaviorLensPaths';
import { RailCard, RailCardTitle } from '../workspace/ScBehaviorLensEventRail';
import CheckGroups, { EvidenceClocks } from './CheckGroups';
import OutcomeBadge from './OutcomeBadge';
import { reasonText, signalText } from './evaluationText';
import {
  AttemptHeader, AttemptSection, AttemptTitle, EarlierList,
  PanelBody, PanelLoading, PanelText, SignalItem, SignalsTitle
} from './ScBehaviorLensEvaluation';

// Results arrive a little after an attempt ends, so an unfinished panel looks again.
const REFRESH_MS = 15_000;

const formatMoment = value => new Date(value).toLocaleString(undefined, {
  day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short'
});

const Signals = ({ items, onSeek, title }) => (
  <div>
    <SignalsTitle>{title}</SignalsTitle>
    <ul>
      {items.map(item => {
        const { detail, title: name } = signalText(item);
        return (
          <SignalItem
            key={`${item.kind}-${item.replay_time_ms}`}
            data-testid="session-signal"
            data-kind={item.kind}
          >
            <span>
              <strong>{name}</strong>
              {` ${detail}`}
            </span>
            <EvidenceClocks>
              <SeekClocks offsets={[item.replay_time_ms]} onSeek={onSeek} />
            </EvidenceClocks>
          </SignalItem>
        );
      })}
    </ul>
  </div>
);

Signals.propTypes = {
  items: PropTypes.arrayOf(PropTypes.object).isRequired,
  onSeek: PropTypes.func.isRequired,
  title: PropTypes.string.isRequired
};

// The results an attempt had before its task or the evaluator changed. They are kept.
const EarlierResults = ({ attemptId }) => {
  const [state, setState] = useState('idle');
  const [items, setItems] = useState([]);

  const load = () => {
    setState('loading');
    listAttemptEvaluations(attemptId)
      .then(response => {
        setItems(response.items.slice(1));
        setState('ready');
      })
      .catch(() => setState('failed'));
  };

  if (state === 'ready') {
    return items.length === 0
      ? <PanelText>It has been graded once, so there are no earlier results.</PanelText>
      : (
        <EarlierList aria-label="Earlier results">
          {items.map(item => (
            <li key={item.evaluated_at}>
              <OutcomeBadge outcome={item.outcome} title={reasonText(item)} />
              {`Version ${item.task_version} · ${formatMoment(item.evaluated_at)}`}
            </li>
          ))}
        </EarlierList>
      );
  }
  return (
    <div>
      <Button
        variant="ghost"
        colorStyle="secondary"
        loader={state === 'loading'}
        loaderText="Loading"
        onClick={load}
      >
        {state === 'failed' ? 'Earlier results could not be loaded. Try again' : 'Earlier results'}
      </Button>
    </div>
  );
};

EarlierResults.propTypes = {
  attemptId: PropTypes.string.isRequired
};

const waitingText = attempt => (attempt.end_reason
  ? 'It is being graded. That takes about a minute.'
  : 'It is still going on. It is graded once it ends.');

const Attempt = ({ attempt, onSeek, signals }) => {
  const { evaluation } = attempt;
  return (
    <AttemptSection data-testid={`evaluation-${attempt.id}`}>
      <AttemptHeader>
        <AttemptTitle><Link to={taskPath(attempt.task_id)}>{attempt.task_title}</Link></AttemptTitle>
        <OutcomeBadge ended={Boolean(attempt.end_reason)} outcome={evaluation?.outcome} />
      </AttemptHeader>
      <PanelText>{evaluation ? reasonText(evaluation) : waitingText(attempt)}</PanelText>
      {evaluation && <CheckGroups checks={evaluation.checks} onSeek={onSeek} />}
      {signals.length > 0 && <Signals title="Signs of trouble" items={signals} onSeek={onSeek} />}
      {evaluation && evaluation.task_version !== attempt.task_version && (
        <PanelText>
          {`Done under version ${attempt.task_version} of the task, graded by version ${evaluation.task_version}.`}
        </PanelText>
      )}
      {evaluation && <EarlierResults key={evaluation.evaluated_at} attemptId={attempt.id} />}
    </AttemptSection>
  );
};

Attempt.propTypes = {
  attempt: PropTypes.object.isRequired,
  onSeek: PropTypes.func.isRequired,
  signals: PropTypes.arrayOf(PropTypes.object).isRequired
};

// The Task evaluation tab: how each attempt in this session was graded and why, with the
// moments it rests on, beside the signals. Signals never change an outcome.
const SessionEvaluationPanel = ({ onSeek, sessionId }) => {
  // { attempts, signals }, each null while or when it could not be loaded.
  const [data, setData] = useState(null);

  const fetchAll = useCallback(() => Promise.all([
    listAttempts({ sessionId }).then(({ items }) => items).catch(() => null),
    listSessionSignals(sessionId).catch(() => null)
  ]), [sessionId]);

  useEffect(() => {
    let active = true;
    setData(null);
    fetchAll().then(([attempts, signals]) => {
      if (active) setData({ attempts, sessionId, signals });
    });
    return () => {
      active = false;
    };
  }, [fetchAll, sessionId]);

  const refresh = () => fetchAll().then(([attempts, signals]) => setData(current => (
    current?.sessionId === sessionId
      ? { attempts: attempts || current.attempts, sessionId, signals: signals || current.signals }
      : current
  )));

  const unfinished = data !== null && (
    !data.signals?.ready || (data.attempts || []).some(attempt => !attempt.evaluation)
  );
  useVisibleInterval(refresh, REFRESH_MS, { enabled: unfinished });

  const attempts = [...(data?.attempts || [])]
    .sort((a, b) => a.started_at.localeCompare(b.started_at));
  const signals = data?.signals?.items || [];
  const outside = signals.filter(signal => (
    !attempts.some(attempt => attempt.id === signal.attempt_id)
  ));

  return (
    <RailCard data-testid="task-evaluation-panel">
      <RailCardTitle>Task evaluation</RailCardTitle>
      <PanelBody>
        {!data && (
          <PanelLoading>
            <Loader />
          </PanelLoading>
        )}
        {data && !data.attempts && (
          <>
            <Alert colorStyle="error" compact role="alert" description="The attempts could not be loaded." />
            <div>
              <Button variant="outline" colorStyle="secondary" onClick={refresh}>
                Try again
              </Button>
            </div>
          </>
        )}
        {data?.attempts && attempts.length === 0 && (
          <PanelText>
            This visit was not an attempt at a task, so there is nothing to grade.
          </PanelText>
        )}
        {attempts.map(attempt => (
          <Attempt
            key={attempt.id}
            attempt={attempt}
            onSeek={onSeek}
            signals={signals.filter(signal => signal.attempt_id === attempt.id)}
          />
        ))}
        {outside.length > 0 && (
          <AttemptSection>
            <Signals
              title={attempts.length > 0 ? 'Signs of trouble outside the attempts' : 'Signs of trouble'}
              items={outside}
              onSeek={onSeek}
            />
          </AttemptSection>
        )}
        {data && !data.signals && <PanelText>Signs of trouble could not be loaded.</PanelText>}
        {data?.signals && !data.signals.ready && (
          <PanelText>Signs of trouble appear here once the visit has ended.</PanelText>
        )}
        {data?.signals?.ready && signals.length === 0 && (
          <PanelText>No signs of trouble were found.</PanelText>
        )}
        {signals.length > 0 && (
          <PanelText>Signs of trouble never change an outcome.</PanelText>
        )}
      </PanelBody>
    </RailCard>
  );
};

SessionEvaluationPanel.propTypes = {
  onSeek: PropTypes.func.isRequired,
  sessionId: PropTypes.string.isRequired
};

export default SessionEvaluationPanel;
