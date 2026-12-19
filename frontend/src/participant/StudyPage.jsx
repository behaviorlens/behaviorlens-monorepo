import React, {
  useCallback, useEffect, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import AuthLayout from '../auth/AuthLayout';
import { useVisibleInterval } from '../lib/useVisibleInterval';
import {
  getStudyInvitation, joinStudy, reportTaskTabClosed, startStudyTask
} from '../services/BehaviorLensService';
import { Alert, Button, Loader } from '../ui';
import {
  currentTask, followTab, openInNewTab, readParticipantToken, storeParticipantToken, timeLimitText
} from './studyVisit';

// How often to ask whether the task in the other tab is finished.
export const PROGRESS_MS = 3000;

const messageOf = error => error?.response?.data?.message
  || 'Something went wrong. Check your connection and try again.';
const codeOf = error => error?.response?.data?.errorCode || '';

const Message = ({ title, children }) => (
  <div className="auth-card" role="status">
    <h1 className="auth-title study-center">{title}</h1>
    <p className="auth-copy study-center">{children}</p>
  </div>
);

Message.propTypes = {
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired
};

const Consent = ({
  error, onAgree, pending, study
}) => (
  <div className="auth-card study-card">
    <h1 className="auth-title">{study.name}</h1>
    <p className="auth-copy">
      {`This study has ${study.tasks.length === 1 ? 'one task' : `${study.tasks.length} tasks`} on a website. Please read this before you decide to take part.`}
    </p>
    {/* Focusable, so it can be scrolled with the keyboard. */}
    <div className="study-consent" role="region" aria-label="Consent text" tabIndex={0}>
      {study.consent_text}
    </div>
    <p className="auth-copy">If you do not want to take part, close this page. Nothing has been recorded.</p>
    {error && <Alert colorStyle="error" compact role="alert" description={error} />}
    <Button className="auth-submit" fullWidth loader={pending} loaderText="Joining" onClick={onAgree}>
      I agree and want to take part
    </Button>
  </div>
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
    <div className="auth-card study-card">
      <p className="study-progress">{`Task ${task.number} of ${task.total}`}</p>
      <h1 className="auth-title">{task.title}</h1>
      <p className="study-instructions">{task.instructions}</p>
      {task.time_limit_seconds && <p className="auth-copy">{timeLimitText(task.time_limit_seconds)}</p>}
      {!running && (
        <p className="auth-copy">
          The website opens in a new tab, with a small panel that repeats the task. Press
          {' '}
          <strong>I’m done</strong>
          {' '}
          there when you have finished, or
          {' '}
          <strong>Give up</strong>
          {' '}
          if you cannot.
        </p>
      )}
      {error && <Alert colorStyle="error" compact role="alert" description={error} />}
      {address && (
        // The browser did not let this page open a tab itself.
        <a className="auth-link" href={address} target="_blank" rel="noopener noreferrer">
          Open the task in a new tab
        </a>
      )}
      {running ? (
        <>
          <div className="study-waiting" role="status">
            <Loader size="small" role="presentation" aria-label={undefined} />
            <span>The task is open in another tab. This page continues by itself when you finish.</span>
          </div>
          <Button variant="outline" colorStyle="secondary" fullWidth loader={pending} loaderText="Opening" onClick={onStart}>
            Closed it by mistake? Start again
          </Button>
        </>
      ) : (
        <Button className="auth-submit" fullWidth loader={pending} loaderText="Opening" onClick={onStart}>
          Start task
        </Button>
      )}
    </div>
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
        <div className="auth-card" role="alert">
          <h1 className="auth-title study-center">The study could not be opened</h1>
          <p className="auth-copy study-center">{messageOf(failure)}</p>
          <Button onClick={() => load().catch(setFailure)}>Try again</Button>
        </div>
      );
    }
  } else if (!study) {
    content = <Loader />;
  } else if (!study.joined) {
    content = <Consent study={study} error={error} pending={pending} onAgree={agree} />;
  } else if (!task) {
    content = <Message title="That was everything">Thank you for taking part. You can close this page.</Message>;
  } else {
    content = <TaskStep task={task} address={address} error={error} pending={pending} onStart={start} />;
  }
  return <AuthLayout>{content}</AuthLayout>;
};

StudyPage.propTypes = {
  token: PropTypes.string.isRequired
};

export default StudyPage;
