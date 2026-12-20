import React, {
  useCallback, useEffect, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import { useParams } from 'react-router-dom';
import {
  Alert, Button, CenteredLoader, ConfirmationDialog, Tooltip
} from '../../ui';
import { IconCheck, IconCopyFilled } from '../../ui/icons';
import { COPY_FEEDBACK_MS, copyToClipboard } from '../../lib/clipboard';
import {
  closeStudy, getStudy, listTasks
} from '../../services/BehaviorLensService';
import { SelectorCopyIcon } from '../page-insights/ScBehaviorLensPageInsights';
import {
  CopyFailedNote, InvitationLinkBox, ProjectActions
} from '../project/ScBehaviorLensProject';
import { apiErrorMessage } from '../project/projectHelpers';
import { studyLinkPath } from '../shared/behaviorLensPaths';
import { TaskFooterBar, VersionBadge, WidePage } from '../tasks/ScBehaviorLensTasks';
import AllStudiesLink from './AllStudiesLink';
import {
  SetupLabel,
  SetupTask,
  SetupTasks,
  StatusTag,
  StudyHeaderCard,
  StudyHeaderIdentity,
  StudyHeaderRow,
  StudyHeaderSection,
  StudyHeaderTasksSection,
  StudyHeaderTitle,
  StudyLinkLabel,
  StudyLinkRow
} from './ScBehaviorLensStudies';
import StudyResults from './StudyResults';
import { STUDY_STATUS_LABELS } from './studyHelpers';

// Top card: study name, status pill, Close study action, participant link (while open),
// and the Tasks section showing the pinned task versions.
const StudyHeader = ({
  busy = false, onClose, study, tasks
}) => {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timerRef = useRef(null);
  const url = `${window.location.origin}${studyLinkPath(study.link_token)}`;
  const isOpen = study.status === 'open';

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const copy = () => copyToClipboard(url).then(done => {
    setFailed(!done);
    if (!done) return;
    setCopied(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
  });

  return (
    <StudyHeaderCard aria-labelledby="study-header-title">
      <StudyHeaderSection>
        <StudyHeaderRow>
          <StudyHeaderIdentity>
            <StudyHeaderTitle id="study-header-title">{study.name}</StudyHeaderTitle>
            <StatusTag size="small" $status={study.status}>
              {STUDY_STATUS_LABELS[study.status]}
            </StatusTag>
          </StudyHeaderIdentity>
        </StudyHeaderRow>
        {isOpen && (
          <>
            <StudyLinkRow>
              <StudyLinkLabel>Participant link</StudyLinkLabel>
              {/* The Members page's invitation link box: a click anywhere copies, the button's included. */}
              <InvitationLinkBox $copyable onClick={copy}>
                <input readOnly aria-label="Participant link" value={url} />
                <button type="button" aria-label={copied ? 'Link copied' : 'Copy link'}>
                  <SelectorCopyIcon aria-hidden="true">
                    {copied ? <IconCheck /> : <IconCopyFilled />}
                  </SelectorCopyIcon>
                </button>
              </InvitationLinkBox>
            </StudyLinkRow>
            {failed && (
              <CopyFailedNote role="status">
                Your browser blocked copying. Select the link and copy it yourself.
              </CopyFailedNote>
            )}
          </>
        )}
      </StudyHeaderSection>

      <StudyHeaderTasksSection aria-labelledby="study-tasks-heading">
        <SetupLabel id="study-tasks-heading">Tasks</SetupLabel>
        <SetupTasks aria-labelledby="study-tasks-heading">
          {tasks.map((task, index) => {
            const version = study.task_versions[index];
            const edited = Boolean(task.version && task.version !== version);
            const note = `Edited since, now at version ${task.version}. Participants still get version ${version}.`;
            return (
              <SetupTask key={task.id} data-testid="study-task">
                <span>{`${index + 1}. ${task.title}`}</span>
                {edited ? (
                  <Tooltip
                    as={VersionBadge}
                    title={note}
                    role="note"
                    aria-label={`Version ${version}. ${note}`}
                    data-testid="study-task-version"
                  >
                    {`Version ${version}`}
                  </Tooltip>
                ) : (
                  <VersionBadge $current>{`Version ${version}`}</VersionBadge>
                )}
              </SetupTask>
            );
          })}
        </SetupTasks>
      </StudyHeaderTasksSection>

      {isOpen && (
        <TaskFooterBar>
          <Button variant="outline" colorStyle="error" disabled={busy} onClick={onClose}>
            Close study
          </Button>
        </TaskFooterBar>
      )}
    </StudyHeaderCard>
  );
};

StudyHeader.propTypes = {
  busy: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  study: PropTypes.object.isRequired,
  // The study's own tasks, in its order.
  tasks: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    version: PropTypes.number
  })).isRequired
};

// A study: header + link + tasks card, and unified results card. It can only be read and closed.
const StudyView = ({ studyId }) => {
  const [study, setStudy] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [confirming, setConfirming] = useState(false);
  const messagesRef = useRef(null);

  const load = useCallback(() => {
    setLoadError('');
    return Promise.all([listTasks(), getStudy(studyId)])
      .then(([{ items }, loaded]) => {
        setTasks(items);
        setStudy(loaded);
      })
      .catch(problem => setLoadError(apiErrorMessage(problem, 'The study could not be loaded.')));
  }, [studyId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (error || saved) messagesRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error, saved]);

  const close = () => {
    if (closing) return;
    setClosing(true);
    setError('');
    closeStudy(studyId)
      .then(stored => {
        setStudy(stored);
        setSaved('The study is closed. Its results stay.');
      })
      .catch(problem => setError(apiErrorMessage(problem, 'The study could not be closed. Try again.')))
      .finally(() => {
        setClosing(false);
        setConfirming(false);
      });
  };

  if (loadError) {
    return (
      <WidePage>
        <AllStudiesLink />
        <Alert colorStyle="error" role="alert" description={loadError} />
        <ProjectActions>
          <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
        </ProjectActions>
      </WidePage>
    );
  }
  if (!study) {
    return (
      <WidePage>
        <CenteredLoader />
      </WidePage>
    );
  }

  const studyTasks = study.task_ids.map(id => tasks.find(task => task.id === id)
    || { id, title: 'Another task' });

  return (
    <WidePage>
      <AllStudiesLink />
      {(error || saved) && (
        <div ref={messagesRef}>
          {error && <Alert colorStyle="error" compact role="alert" description={error} />}
          {saved && <Alert colorStyle="success" compact role="status" description={saved} />}
        </div>
      )}

      <StudyHeader busy={closing} study={study} tasks={studyTasks} onClose={() => setConfirming(true)} />
      <StudyResults closed={study.status === 'closed'} studyId={study.id} tasks={studyTasks} />

      <ConfirmationDialog
        isOpen={confirming}
        title="Close this study?"
        description="Nobody can join, or start another task. Someone in the middle of a task can finish it. A closed study cannot be opened again."
        confirmText="Close study"
        confirmLoadingText="Closing"
        confirmButtonProps={{ colorStyle: 'error', variant: 'outline' }}
        isConfirming={closing}
        onCancel={() => setConfirming(false)}
        onConfirm={close}
      />
    </WidePage>
  );
};

StudyView.propTypes = {
  studyId: PropTypes.string.isRequired
};

// Each study starts with its own state.
const StudyPage = () => {
  const { studyId } = useParams();
  return <StudyView key={studyId} studyId={studyId} />;
};

export default StudyPage;
