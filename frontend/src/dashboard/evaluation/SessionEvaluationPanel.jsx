import React, {
  useCallback, useEffect, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import { Alert, Button, Loader } from '../../ui';
import {
  IconAngleDown,
  IconClipboardCheck,
  IconClipboardList,
  IconClock,
  IconInfoCircle,
  IconTarget
} from '../../ui/icons';
import { useVisibleInterval } from '../../lib/useVisibleInterval';
import {
  getStudy, getTask, listAttemptEvaluations, listAttempts
} from '../../services/BehaviorLensService';
import { studyPath, taskPath } from '../shared/behaviorLensPaths';
import { timeLimitLabel } from '../tasks/taskForm';
import {
  RailActivityDivider, RailCard, RailCardTitle
} from '../workspace/ScBehaviorLensEventRail';
import {
  RailHeaderCard,
  RailHeaderDetailLabel,
  RailHeaderDetailRow,
  RailHeaderDetails,
  RailHeaderDetailValue,
  RailHeaderDisclosure,
  RailHeaderIdentity,
  RailHeaderName,
  RailHeaderTopRow
} from '../workspace/ScBehaviorLensWorkspace';
import CheckGroups from './CheckGroups';
import OutcomeBadge from './OutcomeBadge';
import { OUTCOME_LABELS, reasonText } from './evaluationText';
import {
  AttemptSwitchButton,
  AttemptSwitcher,
  EvaluationDetailLink,
  EvaluationHeaderReason,
  EvaluationRailView,
  PanelBody,
  PanelLoading,
  PanelText
} from './ScBehaviorLensEvaluation';

// Results arrive a little after an attempt ends, so an unfinished panel looks again.
const REFRESH_MS = 15_000;

const END_REASON_LABELS = {
  done: 'Clicked “I’m done”',
  gave_up: 'Gave up',
  time_limit: 'Time ran out',
  abandoned: 'Left the page',
  interrupted: 'Interrupted'
};

// Says when the task's later rules changed the result that the attempt had under its own.
const ChangedResult = ({ attempt }) => {
  const { evaluation, id, task_version: ranUnder } = attempt;
  const [before, setBefore] = useState(null);

  useEffect(() => {
    setBefore(null);
    if (evaluation.task_version === ranUnder) return undefined;
    let active = true;
    // Only a note: without it the result still stands.
    listAttemptEvaluations(id)
      .then(({ items }) => {
        if (active) setBefore(items.find(item => item.task_version === ranUnder) || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [evaluation.evaluated_at, evaluation.task_version, id, ranUnder]);

  if (!before || before.outcome === evaluation.outcome) return null;
  return (
    <Alert colorStyle="warning" compact>
      {'Was '}
      <strong>{OUTCOME_LABELS[before.outcome] || before.outcome}</strong>
      {` under version ${ranUnder}. The rules have changed since.`}
    </Alert>
  );
};

ChangedResult.propTypes = {
  attempt: PropTypes.object.isRequired
};

const waitingText = attempt => (attempt.end_reason
  ? 'It is being graded. That takes about a minute.'
  : 'It is still going on. It is graded once it ends.');

const DetailRow = ({ children, icon: Icon, label }) => (
  <RailHeaderDetailRow>
    <RailHeaderDetailLabel $iconSize={14}>
      <Icon aria-hidden="true" />
      {label}
    </RailHeaderDetailLabel>
    {children}
  </RailHeaderDetailRow>
);

DetailRow.propTypes = {
  children: PropTypes.node.isRequired,
  icon: PropTypes.elementType.isRequired,
  label: PropTypes.string.isRequired
};

// Matches Activity Log's uncarded SessionRailHeader + Show More details card.
const AttemptHeaderBlock = ({ attempt, detailsOpen, onToggleDetails }) => {
  const { evaluation } = attempt;
  const [extra, setExtra] = useState({ key: '', study: null, task: null });
  const key = `${attempt.study_id || ''}:${attempt.task_id}`;

  useEffect(() => {
    if (!detailsOpen || extra.key === key) return undefined;
    let active = true;
    Promise.all([
      attempt.study_id ? getStudy(attempt.study_id).catch(() => null) : null,
      getTask(attempt.task_id).catch(() => null)
    ]).then(([study, task]) => {
      if (active) setExtra({ key, study, task });
    });
    return () => {
      active = false;
    };
  }, [attempt.study_id, attempt.task_id, detailsOpen, extra.key, key]);

  const loaded = extra.key === key ? extra : { study: null, task: null };
  const endedLabel = attempt.end_reason
    ? (END_REASON_LABELS[attempt.end_reason] || attempt.end_reason)
    : 'In progress';
  const timeLimit = loaded.task ? timeLimitLabel(loaded.task.time_limit_seconds) : '—';
  const versionLabel = evaluation && evaluation.task_version !== attempt.task_version
    ? `Version ${attempt.task_version} (graded by v${evaluation.task_version})`
    : `Version ${attempt.task_version}`;

  return (
    <RailHeaderCard data-testid={`evaluation-${attempt.id}`}>
      <RailHeaderIdentity>
        <RailHeaderTopRow>
          <RailHeaderName title={attempt.task_title}>{attempt.task_title}</RailHeaderName>
          <OutcomeBadge ended={Boolean(attempt.end_reason)} outcome={evaluation?.outcome} prominent />
        </RailHeaderTopRow>
        <EvaluationHeaderReason>
          {evaluation ? reasonText(evaluation) : waitingText(attempt)}
        </EvaluationHeaderReason>
        <RailHeaderDisclosure
          type="button"
          aria-expanded={detailsOpen}
          onClick={onToggleDetails}
        >
          {detailsOpen ? 'Show Less' : 'Show More'}
          <IconAngleDown aria-hidden="true" />
        </RailHeaderDisclosure>
      </RailHeaderIdentity>
      {detailsOpen && (
        <RailHeaderDetails>
          {attempt.study_id && (
            <DetailRow icon={IconClipboardList} label="Study">
              <EvaluationDetailLink to={studyPath(attempt.study_id)}>
                {loaded.study?.name || 'Open study'}
              </EvaluationDetailLink>
            </DetailRow>
          )}
          <DetailRow icon={IconTarget} label="Task">
            <EvaluationDetailLink to={taskPath(attempt.task_id)}>
              {attempt.task_title}
            </EvaluationDetailLink>
          </DetailRow>
          <DetailRow icon={IconInfoCircle} label="Ended">
            <RailHeaderDetailValue>{endedLabel}</RailHeaderDetailValue>
          </DetailRow>
          <DetailRow icon={IconClock} label="Time limit">
            <RailHeaderDetailValue>{timeLimit}</RailHeaderDetailValue>
          </DetailRow>
          <DetailRow icon={IconClipboardCheck} label="Task version">
            <RailHeaderDetailValue>{versionLabel}</RailHeaderDetailValue>
          </DetailRow>
        </RailHeaderDetails>
      )}
    </RailHeaderCard>
  );
};

AttemptHeaderBlock.propTypes = {
  attempt: PropTypes.object.isRequired,
  detailsOpen: PropTypes.bool.isRequired,
  onToggleDetails: PropTypes.func.isRequired
};

// Highlight a rule only while the playhead is at its moment so it does not stay
// stuck after playback moves past it.
const ACTIVE_CHECK_LEAD_MS = 250;
const ACTIVE_CHECK_TAIL_MS = 1500;

const findCurrentCheckPath = (checks, currentTimeMs) => {
  if (!Array.isArray(checks) || !Number.isFinite(currentTimeMs)) {
    return null;
  }
  let activePath = null;
  let activeOffset = Number.NEGATIVE_INFINITY;
  checks.forEach(check => {
    const offset = check?.evidence?.replay_time_ms;
    if (
      Number.isFinite(offset)
      && currentTimeMs >= offset - ACTIVE_CHECK_LEAD_MS
      && currentTimeMs <= offset + ACTIVE_CHECK_TAIL_MS
      && offset >= activeOffset
    ) {
      activeOffset = offset;
      activePath = check.path;
    }
  });
  return activePath;
};

// The Task evaluation tab: mirrors Activity Log's uncarded header + white rules card.
const SessionEvaluationPanel = ({ currentTimeMs = null, onSeek, sessionId }) => {
  // { attempts, sessionId }: null while loading, attempts null when they could not be loaded.
  const [data, setData] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedAttemptId, setSelectedAttemptId] = useState(null);
  const [selectedCheck, setSelectedCheck] = useState(null);
  const selectedCheckSettledRef = useRef(false);

  const fetchAttempts = useCallback(() => (
    listAttempts({ sessionId }).then(({ items }) => items).catch(() => null)
  ), [sessionId]);

  useEffect(() => {
    let active = true;
    setData(null);
    setDetailsOpen(false);
    setSelectedAttemptId(null);
    setSelectedCheck(null);
    selectedCheckSettledRef.current = false;
    fetchAttempts().then(attempts => {
      if (active) setData({ attempts, sessionId });
    });
    return () => {
      active = false;
    };
  }, [fetchAttempts, sessionId]);

  // Keep a clicked rule selected while the playhead stays at its moment (even if
  // another rule shares that timestamp); once playback moves elsewhere, let the clock lead.
  useEffect(() => {
    if (!selectedCheck || !Number.isFinite(currentTimeMs)) return;
    if (Math.abs(currentTimeMs - selectedCheck.offsetMs) <= 250) {
      selectedCheckSettledRef.current = true;
      return;
    }
    if (selectedCheckSettledRef.current || currentTimeMs !== selectedCheck.fromTimeMs) {
      setSelectedCheck(null);
    }
  }, [currentTimeMs, selectedCheck]);

  const handleSeekCheck = useCallback((offsetMs, checkPath) => {
    if (onSeek(offsetMs) === false) {
      setSelectedCheck(null);
      return;
    }
    selectedCheckSettledRef.current = false;
    setSelectedCheck(checkPath ? {
      fromTimeMs: currentTimeMs,
      offsetMs,
      path: checkPath
    } : null);
  }, [currentTimeMs, onSeek]);

  const refresh = () => fetchAttempts().then(attempts => setData(current => (
    current?.sessionId === sessionId
      ? { attempts: attempts || current.attempts, sessionId }
      : current
  )));

  const unfinished = (data?.attempts || []).some(attempt => !attempt.evaluation);
  useVisibleInterval(refresh, REFRESH_MS, { enabled: unfinished });

  const attempts = [...(data?.attempts || [])]
    .sort((a, b) => a.started_at.localeCompare(b.started_at));

  if (!data || !data.attempts || attempts.length === 0) {
    return (
      <RailCard $tone="activityLog" data-testid="task-evaluation-panel">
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
        </PanelBody>
      </RailCard>
    );
  }

  const activeAttempt = attempts.find(item => item.id === selectedAttemptId) || attempts[0];
  const { evaluation } = activeAttempt;
  const activeCheckPath = selectedCheck?.path
    ?? (evaluation ? findCurrentCheckPath(evaluation.checks, currentTimeMs) : null);

  return (
    <EvaluationRailView data-testid="task-evaluation-panel">
      {attempts.length > 1 && (
        <AttemptSwitcher role="tablist" aria-label="Task attempts">
          {attempts.map((item, index) => (
            <AttemptSwitchButton
              key={item.id}
              type="button"
              role="tab"
              aria-selected={item.id === activeAttempt.id}
              $active={item.id === activeAttempt.id}
              onClick={() => {
                setSelectedAttemptId(item.id);
                setDetailsOpen(false);
                setSelectedCheck(null);
              }}
            >
              {`${index + 1}. ${item.task_title}`}
            </AttemptSwitchButton>
          ))}
        </AttemptSwitcher>
      )}
      <AttemptHeaderBlock
        attempt={activeAttempt}
        detailsOpen={detailsOpen}
        onToggleDetails={() => setDetailsOpen(open => !open)}
      />
      <RailActivityDivider aria-hidden="true" />
      <RailCard $tone="activityLog">
        <PanelBody>
          {evaluation ? (
            <>
              <ChangedResult attempt={activeAttempt} />
              <CheckGroups
                activeCheckPath={activeCheckPath}
                checks={evaluation.checks}
                onSeek={handleSeekCheck}
              />
            </>
          ) : (
            <PanelText>{waitingText(activeAttempt)}</PanelText>
          )}
        </PanelBody>
      </RailCard>
    </EvaluationRailView>
  );
};

SessionEvaluationPanel.propTypes = {
  currentTimeMs: PropTypes.number,
  onSeek: PropTypes.func.isRequired,
  sessionId: PropTypes.string.isRequired
};

export default SessionEvaluationPanel;
