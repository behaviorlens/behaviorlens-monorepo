import React, {
  useCallback, useEffect, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import { useHistory, useLocation, useParams } from 'react-router-dom';
import {
  Alert, Button, ConfirmationDialog, FormControl, FormHelperText, FormLabel, InputText, CenteredLoader, Textarea
} from '../../ui';
import { IconAngleLeft, IconCheck, IconCopyFilled } from '../../ui/icons';
import { COPY_FEEDBACK_MS, copyToClipboard } from '../../lib/clipboard';
import {
  createStudy, deleteStudy, getStudy, listTasks, updateStudy
} from '../../services/BehaviorLensService';
import {
  CopyFailedNote, ProjectActions, ProjectCard, ProjectCardTitle, ProjectCopy, ProjectForm
} from '../project/ScBehaviorLensProject';
import { apiErrorMessage } from '../project/projectHelpers';
import { studiesPath, studyLinkPath, studyPath } from '../shared/behaviorLensPaths';
import {
  BackLink, GroupHeader, Note, ProseField, WidePage
} from '../tasks/ScBehaviorLensTasks';
import StudyResults from './StudyResults';
import StudyTasksField from './StudyTasksField';
import { StatusTag } from './ScBehaviorLensStudies';
import { STUDY_STATUS_LABELS } from './studyHelpers';


const toForm = study => ({
  name: study?.name || '',
  consentText: study?.consent_text || '',
  taskIds: study?.task_ids || []
});

const AllStudiesLink = () => (
  <BackLink to={studiesPath()} aria-label="Back to Studies">
    <IconAngleLeft aria-hidden="true" />
    Back
  </BackLink>
);

// The link participants open. It works while the study is open.
const StudyLinkCard = ({ study }) => {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timerRef = useRef(null);
  const url = `${window.location.origin}${studyLinkPath(study.link_token)}`;

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const copy = () => copyToClipboard(url).then(done => {
    setFailed(!done);
    if (!done) return;
    setCopied(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
  });

  return (
    <ProjectCard aria-labelledby="study-link-title">
      <ProjectCardTitle id="study-link-title">Participant link</ProjectCardTitle>
      <ProjectCopy>
        {study.status === 'open'
          ? 'Send this to the people who take part. They need no account, and one link is for everyone.'
          : 'The study is closed, so this link does not work now.'}
      </ProjectCopy>
      <ProjectActions>
        <InputText
          readOnly
          aria-label="Participant link"
          value={url}
          style={{ flex: '1 1 320px' }}
          onFocus={event => event.target.select()}
        />
        <Button
          variant="outline"
          colorStyle="secondary"
          startIcon={copied ? IconCheck : IconCopyFilled}
          onClick={copy}
        >
          Copy link
        </Button>
      </ProjectActions>
      {failed && (
        <CopyFailedNote role="status">
          Your browser blocked copying. Select the link and copy it yourself.
        </CopyFailedNote>
      )}
    </ProjectCard>
  );
};

StudyLinkCard.propTypes = {
  study: PropTypes.object.isRequired
};

// Creates a study, or shows one: its tasks, its link once it is open, and its results.
const StudyEditor = ({ studyId = null }) => {
  const history = useHistory();
  const location = useLocation();
  const [study, setStudy] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState('');
  // Which button is at work: 'save', 'open', 'close' or none.
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(location.state?.created ? 'The study was created.' : '');
  const [confirming, setConfirming] = useState('');
  const messagesRef = useRef(null);

  const load = useCallback(() => {
    setLoadError('');
    return Promise.all([listTasks(), studyId ? getStudy(studyId) : null])
      .then(([{ items }, loaded]) => {
        setTasks(items);
        setStudy(loaded);
        // Never over something typed meanwhile.
        setForm(current => current || toForm(loaded));
      })
      .catch(problem => setLoadError(apiErrorMessage(problem, 'The study could not be loaded.')));
  }, [studyId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (error || saved) messagesRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error, saved]);

  const change = changes => {
    setForm(current => ({ ...current, ...changes }));
    setSaved('');
  };

  const send = (action, request, message) => {
    if (busy) return;
    setBusy(action);
    setError('');
    setSaved('');
    request()
      .then(stored => {
        setBusy('');
        setConfirming('');
        if (!study) {
          history.replace(studyPath(stored.id), { created: true });
          return;
        }
        setStudy(stored);
        setForm(toForm(stored));
        setSaved(message);
      })
      .catch(problem => {
        setBusy('');
        setConfirming('');
        setError(apiErrorMessage(problem, 'The study could not be saved. Try again.'));
        // Someone may have taken part since this page was opened.
        if (problem?.response?.data?.errorCode === 'STUDY_HAS_PARTICIPANTS') {
          getStudy(study.id).then(setStudy).catch(() => {});
        }
      });
  };

  const save = (action, status, message) => {
    if (!form.name.trim()) {
      setError('Enter a name.');
      return;
    }
    const body = { name: form.name.trim(), consentText: form.consentText.trim(), taskIds: form.taskIds };
    send(
      action,
      () => (study ? updateStudy(study.id, { ...body, status }) : createStudy(body)),
      message
    );
  };

  // Closing keeps what is stored: it never saves edits that are still being typed.
  const close = () => send(
    'close',
    () => updateStudy(study.id, {
      name: study.name, consentText: study.consent_text, taskIds: study.task_ids, status: 'closed'
    }),
    'The study is closed. Its results stay.'
  );

  const remove = () => {
    setBusy('delete');
    setError('');
    deleteStudy(study.id)
      .then(() => history.replace(studiesPath()))
      .catch(problem => {
        setBusy('');
        setConfirming('');
        setError(apiErrorMessage(problem, 'The study could not be deleted. Try again.'));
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
  if (!form) {
    return (
      <WidePage>
        <CenteredLoader />
      </WidePage>
    );
  }

  const status = study?.status || 'draft';
  const fixed = Boolean(study?.participant_count);
  const studyTasks = (study?.task_ids || []).map(id => tasks.find(task => task.id === id)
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

      {study && status !== 'draft' && <StudyLinkCard study={study} />}
      {study && status !== 'draft' && <StudyResults studyId={study.id} tasks={studyTasks} />}

      <ProjectCard aria-labelledby="study-setup-title">
        <GroupHeader>
          <ProjectCardTitle id="study-setup-title">{study ? study.name : 'New study'}</ProjectCardTitle>
          {study && (
            <StatusTag size="small" $status={status}>{STUDY_STATUS_LABELS[status]}</StatusTag>
          )}
        </GroupHeader>
        <ProjectForm
          noValidate
          onSubmit={event => {
            event.preventDefault();
            save('save', status, 'Saved.');
          }}
        >
          <FormControl id="study-name" required>
            <FormLabel>Name</FormLabel>
            <InputText
              maxLength={200}
              placeholder="Checkout study"
              value={form.name}
              onChange={event => change({ name: event.target.value })}
            />
            <FormHelperText>Participants see it too.</FormHelperText>
          </FormControl>
          <FormControl id="study-consent">
            <FormLabel>Consent text</FormLabel>
            <ProseField $rows={6}>
              <Textarea
                disabled={fixed}
                maxLength={20000}
                placeholder="Say who is asking, what is recorded, how long it is kept, and that they can stop at any time."
                value={form.consentText}
                onChange={event => change({ consentText: event.target.value })}
              />
            </ProseField>
            <FormHelperText>People read this and agree to it before anything is recorded.</FormHelperText>
          </FormControl>
          <FormControl>
            <FormLabel htmlFor="study-add-task">Tasks, in the order people get them</FormLabel>
            <StudyTasksField
              disabled={fixed}
              tasks={tasks}
              taskIds={form.taskIds}
              versions={study?.task_versions}
              onChange={taskIds => change({ taskIds })}
            />
          </FormControl>
          {fixed && (
            <Note>
              People have taken part, so the tasks and the consent text are fixed. Editing a task
              does not change what participants of this study are asked. You can still rename the
              study, close it or open it again.
            </Note>
          )}
          <ProjectActions>
            <Button type="submit" loader={busy === 'save'} loaderText="Saving" disabled={Boolean(busy)}>
              {study ? 'Save study' : 'Create study'}
            </Button>
            {study && status !== 'open' && (
              <Button
                variant="outline"
                colorStyle="secondary"
                loader={busy === 'open'}
                loaderText="Opening"
                disabled={Boolean(busy)}
                onClick={() => save('open', 'open', 'The study is open. Send the link to the people who take part.')}
              >
                {status === 'closed' ? 'Save and open again' : 'Save and open'}
              </Button>
            )}
            {study && status === 'open' && (
              <Button
                variant="outline"
                colorStyle="secondary"
                disabled={Boolean(busy)}
                onClick={() => setConfirming('close')}
              >
                Close study
              </Button>
            )}
            {study && !fixed && (
              <Button
                variant="outline"
                colorStyle="error"
                disabled={Boolean(busy)}
                onClick={() => setConfirming('delete')}
              >
                Delete study
              </Button>
            )}
          </ProjectActions>
        </ProjectForm>
      </ProjectCard>

      <ConfirmationDialog
        isOpen={confirming === 'close'}
        title="Close this study?"
        description="Nobody can join, or start another task. Someone in the middle of a task can finish it. You can open the study again."
        confirmText="Close study"
        confirmLoadingText="Closing"
        isConfirming={busy === 'close'}
        onCancel={() => setConfirming('')}
        onConfirm={close}
      />
      <ConfirmationDialog
        isOpen={confirming === 'delete'}
        title="Delete this study?"
        description="Its link stops working. The tasks stay. It cannot be undone."
        confirmText="Delete study"
        confirmLoadingText="Deleting"
        confirmButtonProps={{ colorStyle: 'error', variant: 'outline' }}
        isConfirming={busy === 'delete'}
        onCancel={() => setConfirming('')}
        onConfirm={remove}
      />
    </WidePage>
  );
};

StudyEditor.propTypes = {
  studyId: PropTypes.string
};

// Each study, and the new one, starts with its own state.
const StudyPage = () => {
  const { studyId } = useParams();
  return <StudyEditor key={studyId || 'new'} studyId={studyId || null} />;
};

export default StudyPage;
