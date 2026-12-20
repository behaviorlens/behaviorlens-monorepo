import React, {
  useCallback, useEffect, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import BrandMark from '../auth/BrandMark';
import { useVisibleInterval } from '../lib/useVisibleInterval';
import {
  getStudyInvitation, joinStudy, reportTaskTabClosed, startStudyTask
} from '../services/BehaviorLensService';
import {
  Alert, Button, CenteredLoader, Loader
} from '../ui';
import {
  IconCheck, IconClock, IconExternalLink, IconShield
} from '../ui/icons';
import {
  currentTask, followTab, openInNewTab, readParticipantToken, storeParticipantToken, timeLimitText
} from './studyVisit';

// How often to ask whether the task in the other tab is finished.
export const PROGRESS_MS = 3000;

const messageOf = error => error?.response?.data?.message
  || 'Something went wrong. Check your connection and try again.';
const codeOf = error => error?.response?.data?.errorCode || '';

const StudyCard = ({
  children, eyebrow = '', eyebrowTone = 'muted', footer = null, note = '', pill = '', title, ...rest
}) => (
  <section className="study-card" {...rest}>
    <div className="study-body">
      <div className="study-header">
        {eyebrow && (
          <p className={`study-eyebrow${eyebrowTone === 'brand' ? ' is-brand' : ''}`}>
            {eyebrow}
          </p>
        )}
        <div className="study-heading">
          <h1 className="study-title">{title}</h1>
          {pill && <span className="study-pill">{pill}</span>}
        </div>
      </div>
      {children}
    </div>
    {footer && <div className="study-footer">{footer}</div>}
    {note && <p className="study-note">{note}</p>}
  </section>
);

StudyCard.propTypes = {
  children: PropTypes.node.isRequired,
  eyebrow: PropTypes.string,
  eyebrowTone: PropTypes.oneOf(['muted', 'brand']),
  footer: PropTypes.node,
  note: PropTypes.string,
  pill: PropTypes.string,
  title: PropTypes.string.isRequired
};

const Message = ({ title, children }) => (
  <StudyCard title={title} role="status">
    <p className="study-copy">{children}</p>
  </StudyCard>
);

Message.propTypes = {
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired
};

const CompleteMessage = ({ studyName }) => (
  <section className="study-card study-done" role="status">
    <div className="study-done-body">
      <span className="study-done-icon" aria-hidden="true">
        <IconCheck size={26} strokeWidth={2.5} />
      </span>
      <h1 className="study-title">All done, thank you!</h1>
      <p className="study-copy">
        You’ve finished
        {' '}
        <strong>{studyName}</strong>
        .
      </p>
    </div>
    <p className="study-note">You can close this page now.</p>
  </section>
);

CompleteMessage.propTypes = {
  studyName: PropTypes.string.isRequired
};

const Consent = ({
  error, onAgree, pending, study
}) => (
  <StudyCard
    eyebrow="Before you take part in"
    title={study.name}
    pill={study.tasks.length === 1 ? '1 task' : `${study.tasks.length} tasks`}
    footer={(
      <Button fullWidth loader={pending} loaderText="Joining" onClick={onAgree}>
        I agree and want to take part
      </Button>
    )}
    note="Don’t want to take part? You can simply close this page."
  >
    {/* Focusable, so it can be scrolled with the keyboard. */}
    <div className="study-text" role="region" aria-label="Consent text" tabIndex={0}>
      {study.consent_text}
    </div>
    <div className="study-meta-row">
      <IconShield size={15} aria-hidden="true" />
      <span>Nothing is recorded until you agree and start a task.</span>
    </div>
    {error && <Alert colorStyle="error" compact role="alert" description={error} />}
  </StudyCard>
);

const studyShape = PropTypes.shape({
  name: PropTypes.string,
  consent_text: PropTypes.string,
  tasks: PropTypes.arrayOf(PropTypes.object)
});

Consent.propTypes = {
  error: PropTypes.string.isRequired,
  onAgree: PropTypes.func.isRequired,
  pending: PropTypes.bool.isRequired,
  study: studyShape.isRequired
};

const TaskStep = ({
  address, error, onStart, pending, task
}) => {
  const running = task.state === 'running';
  return (
    <StudyCard
      eyebrow={`Task ${task.number} of ${task.total}`}
      eyebrowTone="brand"
      title={task.title}
      footer={running ? (
        <Button fullWidth variant="outline" colorStyle="secondary" loader={pending} loaderText="Opening" onClick={onStart}>
          Closed it by mistake? Start again
        </Button>
      ) : (
        <Button fullWidth endIcon={IconExternalLink} loader={pending} loaderText="Opening" onClick={onStart}>
          Start task
        </Button>
      )}
    >
      {running && (
        <div className="study-waiting" role="status">
          <Loader size="small" role="presentation" aria-label={undefined} />
          <span>The task is open in another tab. This page continues by itself when you finish.</span>
        </div>
      )}
      {/* Focusable, so it can be scrolled with the keyboard. */}
      <div
        className={`study-text ${running ? 'is-muted' : 'is-task'}`}
        role="region"
        aria-label="Instructions"
        tabIndex={0}
      >
        {task.instructions}
      </div>
      {!running ? (
        <div className="study-meta-list">
          {task.time_limit_seconds && (
            <div className="study-meta-row">
              <IconClock size={15} aria-hidden="true" />
              <span>{timeLimitText(task.time_limit_seconds)}</span>
            </div>
          )}
          <div className="study-meta-row is-top">
            <IconExternalLink size={15} aria-hidden="true" />
            <span>
              Opens in a new tab with a small task panel. Press
              {' '}
              <span className="study-kbd">I’m done</span>
              {' '}
              when finished, or
              {' '}
              <span className="study-kbd">Give up</span>
              {' '}
              if you cannot.
            </span>
          </div>
        </div>
      ) : (
        task.time_limit_seconds && (
          <div className="study-meta-row">
            <IconClock size={15} aria-hidden="true" />
            <span>{timeLimitText(task.time_limit_seconds)}</span>
          </div>
        )
      )}
      {error && <Alert colorStyle="error" compact role="alert" description={error} />}
      {address && (
        // The browser did not let this page open a tab itself.
        <a className="auth-link" href={address} target="_blank" rel="noopener noreferrer">
          Open the task in a new tab
        </a>
      )}
    </StudyCard>
  );
};

TaskStep.propTypes = {
  address: PropTypes.string.isRequired,
  error: PropTypes.string.isRequired,
  onStart: PropTypes.func.isRequired,
  pending: PropTypes.bool.isRequired,
  task: PropTypes.shape({
    title: PropTypes.string,
    instructions: PropTypes.string,
    time_limit_seconds: PropTypes.number,
    state: PropTypes.string,
    number: PropTypes.number,
    total: PropTypes.number
  }).isRequired
};

// What someone sees who opens a study's link: the consent text, then each task in turn.
// It needs no account, and nothing here is recorded.
const StudyPage = ({ token }) => {
  const [participantToken, setParticipantToken] = useState(() => readParticipantToken(token));
  const [study, setStudy] = useState(null);
  const [failure, setFailure] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [address, setAddress] = useState('');
  // What stops following each tab that was opened.
  const followed = useRef([]);

  const load = useCallback((participant = participantToken) => (
    getStudyInvitation(token, participant).then(found => {
      setStudy(found);
      setFailure(null);
    })
  ), [participantToken, token]);

  useEffect(() => {
    document.title = 'Study | BehaviorLens';
    // The site under test is not told where its visitor came from.
    const policy = document.createElement('meta');
    policy.name = 'referrer';
    policy.content = 'no-referrer';
    document.head.append(policy);
    return () => policy.remove();
  }, []);

  useEffect(() => () => followed.current.splice(0).forEach(stop => stop()), []);

  useEffect(() => {
    load().catch(setFailure);
    // Only once; joining and the refresh below load it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const task = study?.joined ? currentTask(study.tasks) : null;
  // A failed refresh is tried again, so it needs no message.
  useVisibleInterval(() => { load().catch(() => {}); }, PROGRESS_MS, { enabled: task?.state === 'running' });

  useEffect(() => {
    setAddress('');
    setError('');
  }, [task?.id]);

  const run = action => {
    if (pending) return;
    setPending(true);
    setError('');
    action()
      .catch(caught => {
        if (codeOf(caught) === 'STUDY_CLOSED') setFailure(caught);
        else setError(messageOf(caught));
      })
      .finally(() => setPending(false));
  };

  const agree = () => run(async () => {
    try {
      const { participant_token: joined } = await joinStudy(token, study.consent_version);
      storeParticipantToken(token, joined);
      setParticipantToken(joined);
      await load(joined);
    } catch (caught) {
      if (codeOf(caught) === 'CONSENT_CHANGED') await load();
      throw caught;
    }
  });

  const start = () => run(async () => {
    const starting = startStudyTask(token, participantToken, task.id);
    try {
      const { tab, address: startAddress } = await openInNewTab(starting.then(started => started.start_url));
      const { attempt_id: attemptId } = await starting;
      setAddress(tab ? '' : startAddress);
      if (tab) {
        followed.current.push(followTab(tab, closedAt => (
          reportTaskTabClosed(token, participantToken, attemptId, closedAt)
        )));
      }
    } finally {
      // Also after a refusal: the task may have been finished meanwhile.
      await load().catch(() => {});
    }
  });

  let content;
  if (failure) {
    const code = codeOf(failure);
    if (code === 'STUDY_CLOSED') {
      content = <Message title="This study has ended">It is not taking participants any more. Thank you for your interest.</Message>;
    } else if (code === 'STUDY_LINK_INVALID') {
      content = <Message title="This study link is not valid">Check that you copied all of it, or ask the person who sent it to you.</Message>;
    } else {
      content = (
        <StudyCard
          title="The study could not be opened"
          role="alert"
          footer={<Button fullWidth onClick={() => load().catch(setFailure)}>Try again</Button>}
        >
          <p className="study-copy">{messageOf(failure)}</p>
        </StudyCard>
      );
    }
  } else if (!study) {
    content = <CenteredLoader />;
  } else if (!study.joined) {
    content = <Consent study={study} error={error} pending={pending} onAgree={agree} />;
  } else if (!task) {
    content = <CompleteMessage studyName={study.name} />;
  } else {
    content = <TaskStep task={task} address={address} error={error} pending={pending} onStart={start} />;
  }
  return (
    <main className="study-page">
      <div className="study-stack">
        <BrandMark />
        {content}
      </div>
    </main>
  );
};

StudyPage.propTypes = {
  token: PropTypes.string.isRequired
};

export default StudyPage;
