import React, {
  useCallback, useEffect, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import {
  Link, useHistory, useLocation, useParams
} from 'react-router-dom';
import {
  Alert, Button, ConfirmationDialog, FormControl, FormHelperText, FormLabel, InputText, Loader, Textarea
} from '../../ui';
import { IconAngleLeft } from '../../ui/icons';
import {
  createTask, deleteTask, getProject, getTask, listTaskVersions, updateTask
} from '../../services/BehaviorLensService';
import {
  ProjectActions, ProjectCard, ProjectCardTitle, ProjectCopy, ProjectForm
} from '../project/ScBehaviorLensProject';
import { apiErrorMessage, toOrigin } from '../project/projectHelpers';
import { sessionListPath, taskPath, tasksPath } from '../shared/behaviorLensPaths';
import CriteriaEditor from './CriteriaEditor';
import PickRuleDialog from './PickRuleDialog';
import TaskVersions from './TaskVersions';
import TryCriteriaCard from './TryCriteriaCard';
import { ruleFromApi } from './taskCriteria';
import {
  formFromTask, gradingFromForm, gradingProblems, taskFromForm, taskProblems
} from './taskForm';
import {
  BackLink, FieldRow, Note, ProseField, WidePage
} from './ScBehaviorLensTasks';

const FORM_ID = 'task-form';
const NO_PROBLEMS = { message: '', rules: {} };

const AllTasksLink = () => (
  <BackLink to={tasksPath()}>
    <IconAngleLeft aria-hidden="true" />
    All tasks
  </BackLink>
);

// Creates a task, or edits one. What an attempt is asked and graded by is versioned, so
// saving a change makes a new version, and earlier attempts are graded again.
const TaskEditor = ({ taskId = null }) => {
  const history = useHistory();
  const location = useLocation();
  const [task, setTask] = useState(null);
  const [project, setProject] = useState(null);
  const [versions, setVersions] = useState(null);
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [problems, setProblems] = useState(NO_PROBLEMS);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(location.state?.created ? 'The task was created.' : '');
  // Which criteria the rule chosen from a session goes to: 'success', 'failure' or none.
  const [picking, setPicking] = useState('');
  const [example, setExample] = useState(null);
  // Counts changes to what is graded, so a trial's result never outlives its criteria.
  const [revision, setRevision] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const messagesRef = useRef(null);

  const load = useCallback(() => {
    setLoadError('');
    return Promise.all([getProject(), taskId ? getTask(taskId) : null])
      .then(([loadedProject, loadedTask]) => {
        setProject(loadedProject);
        setTask(loadedTask);
        // Never over something typed meanwhile.
        setForm(current => current || formFromTask(loadedTask, loadedProject.site_url));
      })
      .catch(error => setLoadError(apiErrorMessage(error, 'The task could not be loaded.')));
  }, [taskId]);

  const loadVersions = useCallback(() => {
    if (!taskId) return;
    // Only a record of the past: without it the rest of the page still works.
    listTaskVersions(taskId).then(({ items }) => setVersions(items)).catch(() => {});
  }, [taskId]);

  useEffect(() => {
    load();
    loadVersions();
  }, [load, loadVersions]);

  const formError = problems.message || saveError;
  useEffect(() => {
    if (formError || saved) messagesRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [formError, problems, saved]);

  const change = changes => {
    setForm(current => ({ ...current, ...changes }));
    setSaved('');
    if ('success' in changes || 'failure' in changes || 'timeLimit' in changes) {
      setRevision(current => current + 1);
      setProblems(NO_PROBLEMS);
    }
  };

  const pick = rule => {
    change({ [picking]: { ...form[picking], rules: [...form[picking].rules, ruleFromApi(rule)] } });
    setPicking('');
  };

  const checkCriteria = () => {
    const { message, rules } = gradingProblems(form);
    // The card that asked shows the message; here only the rules are marked.
    setProblems({ message: '', rules });
    return message ? { problem: message } : { criteria: gradingFromForm(form) };
  };

  const save = event => {
    event.preventDefault();
    if (saving) return;
    const found = taskProblems(form);
    setProblems(found);
    setSaveError('');
    setSaved('');
    if (found.message) return;
    setSaving(true);
    (task ? updateTask(task.id, taskFromForm(form)) : createTask(taskFromForm(form)))
      .then(stored => {
        if (!task) {
          history.replace(taskPath(stored.id), { created: true });
          return;
        }
        setSaved(stored.version > task.version
          ? `Saved as version ${stored.version}. Earlier attempts are graded again within about a minute.`
          : 'Saved.');
        setTask(stored);
        setSaving(false);
        loadVersions();
      })
      .catch(error => {
        setSaveError(apiErrorMessage(error, 'The task could not be saved. Try again.'));
        setSaving(false);
      });
  };

  const remove = () => {
    setDeleting(true);
    setSaveError('');
    deleteTask(task.id)
      .then(() => history.replace(tasksPath()))
      .catch(error => {
        setSaveError(apiErrorMessage(error, 'The task could not be deleted. Try again.'));
        setDeleting(false);
        setConfirmingDelete(false);
      });
  };

  if (loadError) {
    return (
      <WidePage>
        <AllTasksLink />
        <Alert colorStyle="error" role="alert" description={loadError} />
        <ProjectActions>
          <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
        </ProjectActions>
      </WidePage>
    );
  }
  if (!form) return <WidePage aria-busy="true"><Loader /></WidePage>;

  const origin = toOrigin(form.startUrl);
  const notRecorded = Boolean(origin) && !project.allowed_origins.includes(origin);

  return (
    <WidePage>
      <AllTasksLink />
      {(formError || saved) && (
        <div ref={messagesRef}>
          {formError && <Alert colorStyle="error" compact role="alert" description={formError} />}
          {saved && <Alert colorStyle="success" compact role="status" description={saved} />}
        </div>
      )}

      <ProjectCard aria-labelledby="task-what-title">
        <ProjectCardTitle id="task-what-title">What to do</ProjectCardTitle>
        <ProjectForm id={FORM_ID} onSubmit={save} noValidate>
          <FormControl id="task-title" required>
            <FormLabel>Title</FormLabel>
            <InputText
              placeholder="Buy the desk lamp"
              value={form.title}
              onChange={event => change({ title: event.target.value })}
            />
          </FormControl>
          <FormControl id="task-instructions" required>
            <FormLabel>Instructions</FormLabel>
            <ProseField>
              <Textarea
                placeholder="Find a desk lamp and order it."
                value={form.instructions}
                onChange={event => change({ instructions: event.target.value })}
              />
            </ProseField>
            <FormHelperText>
              What the person reads. Say what to achieve, not which buttons to press.
            </FormHelperText>
          </FormControl>
          <FieldRow>
            <FormControl id="task-start" required>
              <FormLabel>Start at</FormLabel>
              <InputText
                type="url"
                value={form.startUrl}
                onChange={event => change({ startUrl: event.target.value })}
              />
              {notRecorded && (
                <FormHelperText role="status">
                  {`Visits to ${origin} are not recorded: it is not one of the allowed origins in Project Settings.`}
                </FormHelperText>
              )}
            </FormControl>
            <FormControl id="task-limit">
              <FormLabel>Time limit in minutes</FormLabel>
              <InputText
                inputMode="decimal"
                placeholder="No limit"
                value={form.timeLimit}
                onChange={event => change({ timeLimit: event.target.value })}
              />
              <FormHelperText>Running out of time counts as a failure.</FormHelperText>
            </FormControl>
          </FieldRow>
        </ProjectForm>
      </ProjectCard>

      <ProjectCard aria-labelledby="task-success-title">
        <ProjectCardTitle id="task-success-title">It is a success when</ProjectCardTitle>
        <ProjectCopy>
          Prefer what your site reports, such as an order that went through. A click on a button
          does not prove that it worked.
        </ProjectCopy>
        <CriteriaEditor
          label="Success rules"
          group={form.success}
          problems={problems.rules}
          onChange={success => change({ success })}
          onPick={() => setPicking('success')}
        />
      </ProjectCard>

      <ProjectCard aria-labelledby="task-failure-title">
        <ProjectCardTitle id="task-failure-title">It is also a failure when (optional)</ProjectCardTitle>
        <ProjectCopy>
          Giving up, running out of time, leaving, and pressing “I’m done” too soon already count
          as failures. Add a rule only for something else that means it went wrong.
        </ProjectCopy>
        <CriteriaEditor
          label="Failure rules"
          group={form.failure}
          problems={problems.rules}
          onChange={failure => change({ failure })}
          onPick={() => setPicking('failure')}
        />
      </ProjectCard>

      <TryCriteriaCard
        checkCriteria={checkCriteria}
        revision={revision}
        session={example}
        onSessionChange={setExample}
      />

      {task && (
        <Note>
          Changing anything but the title makes a new version. Studies that people already take
          part in keep the version they started with. Earlier attempts are graded again by the new
          one, and their earlier results are kept.
        </Note>
      )}
      <ProjectActions>
        <Button type="submit" form={FORM_ID} loader={saving} loaderText="Saving">
          {task ? 'Save task' : 'Create task'}
        </Button>
        {task && (
          <Button variant="outline" colorStyle="error" onClick={() => setConfirmingDelete(true)}>
            Delete task
          </Button>
        )}
        {task && <Link to={`${sessionListPath()}?task=${task.id}`}>See its sessions</Link>}
      </ProjectActions>

      {versions && versions.length > 1 && <TaskVersions versions={versions} />}

      <PickRuleDialog
        isOpen={Boolean(picking)}
        title={picking === 'failure' ? 'Choose a failure rule' : 'Choose a success rule'}
        session={example}
        onSessionChange={setExample}
        onClose={() => setPicking('')}
        onPick={pick}
      />
      <ConfirmationDialog
        isOpen={confirmingDelete}
        title="Delete this task?"
        description="It cannot be undone. A task that is in a study or has attempts cannot be deleted."
        confirmText="Delete task"
        confirmLoadingText="Deleting"
        confirmButtonProps={{ colorStyle: 'error', variant: 'outline' }}
        isConfirming={deleting}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={remove}
      />
    </WidePage>
  );
};

TaskEditor.propTypes = {
  taskId: PropTypes.string
};

// Each task, and the new one, starts with its own state.
const TaskPage = () => {
  const { taskId } = useParams();
  return <TaskEditor key={taskId || 'new'} taskId={taskId || null} />;
};

export default TaskPage;
