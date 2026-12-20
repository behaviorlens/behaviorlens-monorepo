import React, {
  useCallback, useEffect, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import {
  useHistory, useParams
} from 'react-router-dom';
import {
  Alert, Button, CenteredLoader, ConfirmationDialog, FormControl, FormHelperText, FormLabel,
  InputText, Textarea
} from '../../ui';
import { IconAngleLeft } from '../../ui/icons';
import {
  createTask, deleteTask, getProject, getTask, listTaskVersions, updateTask
} from '../../services/BehaviorLensService';
import {
  ProjectActions, ProjectCardTitle, ProjectForm
} from '../project/ScBehaviorLensProject';
import { apiErrorMessage, toOrigin } from '../project/projectHelpers';
import { tasksPath } from '../shared/behaviorLensPaths';
import CriteriaEditor from './CriteriaEditor';
import PickRuleDialog from './PickRuleDialog';
import TaskVersions from './TaskVersions';
import TestRulesDialog from './TestRulesDialog';
import { replaceRuleInGroup, ruleFromApi } from './taskCriteria';
import {
  formFromTask, gradingFromForm, gradingProblems, hasProblems, taskFromForm, taskProblems
} from './taskForm';
import {
  BackLink,
  FieldRow,
  GroupHeader,
  ProseField,
  TaskDetailsSection,
  TaskEditorCard,
  TaskFooterBar,
  VersionBadge,
  WidePage
} from './ScBehaviorLensTasks';

const FORM_ID = 'task-form';
const NO_PROBLEMS = { fields: {}, rules: {} };

const AllTasksLink = () => (
  <BackLink to={tasksPath()} aria-label="Back to Tasks">
    <IconAngleLeft aria-hidden="true" />
    Back
  </BackLink>
);

// Creates a task, or edits one. What an attempt is asked and graded by is versioned, so
// saving a change makes a new version, and earlier attempts are graded again.
const TaskEditor = ({ taskId = null }) => {
  const history = useHistory();
  const [task, setTask] = useState(null);
  const [project, setProject] = useState(null);
  const [versions, setVersions] = useState(null);
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [problems, setProblems] = useState(NO_PROBLEMS);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // Which element rule is being filled from a session: { section, ruleId } or null.
  const [picking, setPicking] = useState(null);
  const [pickSession, setPickSession] = useState(null);
  // The finished rules the test dialog is open for, or null.
  const [testing, setTesting] = useState(null);
  const [testSession, setTestSession] = useState(null);
  // Counts changes to what is graded, so a trial's result never outlives its criteria.
  const [revision, setRevision] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const messagesRef = useRef(null);
  const editorRef = useRef(null);
  // Counts the checks that found something, so each brings its first problem into view.
  const [failedChecks, setFailedChecks] = useState(0);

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

  useEffect(() => {
    if (saveError) messagesRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [saveError]);

  useEffect(() => {
    if (!failedChecks) return;
    editorRef.current?.querySelector('[role="alert"]')?.scrollIntoView?.({ block: 'center' });
  }, [failedChecks]);

  // Marks what is wrong where it is, and says whether nothing was.
  const passes = found => {
    setProblems(found);
    setSaveError('');
    if (!hasProblems(found)) return true;
    setFailedChecks(current => current + 1);
    return false;
  };

  const change = changes => {
    setForm(current => ({ ...current, ...changes }));
    const rulesChanged = 'success' in changes || 'failure' in changes;
    // What was changed is no longer marked; the rest stays until the next check.
    setProblems(current => ({
      fields: Object.fromEntries(
        Object.entries(current.fields).filter(([name]) => !(name in changes))
      ),
      rules: rulesChanged ? {} : current.rules
    }));
    if (rulesChanged || 'timeLimit' in changes) setRevision(current => current + 1);
  };

  // Starts empty each time, as the test dialog does.
  const openPicker = (section, rule) => {
    setPickSession(null);
    setPicking({ section, ruleId: rule.id });
  };

  const pick = rule => {
    if (!picking) return;
    change({
      [picking.section]: replaceRuleInGroup(form[picking.section], picking.ruleId, ruleFromApi(rule))
    });
    setPicking(null);
  };

  // Unfinished rules are marked on the page, as when saving, rather than tested.
  const testRules = () => {
    if (!passes(gradingProblems(form))) return;
    // It starts empty each time.
    setTestSession(null);
    setTesting(gradingFromForm(form));
  };

  const save = event => {
    event.preventDefault();
    if (saving) return;
    if (!passes(taskProblems(form))) return;
    setSaving(true);
    (task ? updateTask(task.id, taskFromForm(form)) : createTask(taskFromForm(form)))
      // A new task's empty form is not worth going back to.
      .then(() => (task ? history.push(tasksPath()) : history.replace(tasksPath())))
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
  if (!form) {
    return (
      <WidePage>
        <CenteredLoader />
      </WidePage>
    );
  }

  const origin = toOrigin(form.startUrl);
  const errorProps = (name, id) => ({
    'aria-invalid': Boolean(problems.fields[name]),
    'aria-describedby': problems.fields[name] ? `${id}-helper` : undefined
  });
  const notRecorded = Boolean(origin) && !project.allowed_origins.includes(origin);

  return (
    <WidePage>
      <AllTasksLink />
      {saveError && (
        <div ref={messagesRef}>
          <Alert colorStyle="error" compact role="alert" description={saveError} />
        </div>
      )}

      <TaskEditorCard ref={editorRef}>
        <TaskDetailsSection aria-labelledby="task-what-title">
          <GroupHeader>
            <ProjectCardTitle id="task-what-title">{task ? task.title : 'Task details'}</ProjectCardTitle>
            {task && <VersionBadge $current>{`Version ${task.version}`}</VersionBadge>}
          </GroupHeader>
          <ProjectForm id={FORM_ID} onSubmit={save} noValidate>
            <FormControl id="task-title" required colorStyle={problems.fields.title ? 'error' : undefined}>
              <FormLabel>Title</FormLabel>
              <InputText
                placeholder="Buy the desk lamp"
                value={form.title}
                onChange={event => change({ title: event.target.value })}
                {...errorProps('title', 'task-title')}
              />
              {problems.fields.title && <FormHelperText role="alert">{problems.fields.title}</FormHelperText>}
            </FormControl>
            <FormControl
              id="task-instructions"
              required
              colorStyle={problems.fields.instructions ? 'error' : undefined}
            >
              <FormLabel>Instructions</FormLabel>
              <ProseField>
                <Textarea
                  placeholder="Find a desk lamp and order it."
                  value={form.instructions}
                  onChange={event => change({ instructions: event.target.value })}
                  {...errorProps('instructions', 'task-instructions')}
                />
              </ProseField>
              <FormHelperText role={problems.fields.instructions ? 'alert' : undefined}>
                {problems.fields.instructions
                  || 'What the person reads. Say what to achieve, not which buttons to press.'}
              </FormHelperText>
            </FormControl>
            <FieldRow>
              <FormControl id="task-start" required colorStyle={problems.fields.startUrl ? 'error' : undefined}>
                <FormLabel>Start at</FormLabel>
                <InputText
                  type="url"
                  value={form.startUrl}
                  onChange={event => change({ startUrl: event.target.value })}
                  {...errorProps('startUrl', 'task-start')}
                />
                {problems.fields.startUrl && (
                  <FormHelperText role="alert">{problems.fields.startUrl}</FormHelperText>
                )}
                {notRecorded && (
                  <FormHelperText role="status">
                    {`Visits to ${origin} are not recorded: it is not one of the allowed origins in Project Settings.`}
                  </FormHelperText>
                )}
              </FormControl>
              <FormControl id="task-limit" colorStyle={problems.fields.timeLimit ? 'error' : undefined}>
                <FormLabel>Time limit in minutes</FormLabel>
                <InputText
                  inputMode="decimal"
                  placeholder="No limit"
                  value={form.timeLimit}
                  onChange={event => change({ timeLimit: event.target.value })}
                  {...errorProps('timeLimit', 'task-limit')}
                />
                <FormHelperText role={problems.fields.timeLimit ? 'alert' : undefined}>
                  {problems.fields.timeLimit || 'Timeouts count as failures.'}
                </FormHelperText>
              </FormControl>
            </FieldRow>
          </ProjectForm>
        </TaskDetailsSection>
        <CriteriaEditor
          title="Success rules"
          titleId="task-success-title"
          label="Success rules"
          description="Prefer what your site reports, such as a completed order or submitted form. A click on a button does not prove that it worked."
          group={form.success}
          problems={problems.rules}
          onChange={success => change({ success })}
          onPick={rule => openPicker('success', rule)}
        />
        <CriteriaEditor
          title="Failure rules"
          titleId="task-failure-title"
          optional
          label="Failure rules"
          description="Giving up, running out of time, leaving, and pressing “I’m done” too soon already count as failures. Add a rule only for something else that means it went wrong."
          group={form.failure}
          problems={problems.rules}
          onChange={failure => change({ failure })}
          onPick={rule => openPicker('failure', rule)}
        />
        <TaskFooterBar>
          <Button variant="outline" colorStyle="secondary" onClick={testRules}>Test rules</Button>
          {task && (
            <Button variant="outline" colorStyle="error" onClick={() => setConfirmingDelete(true)}>
              Delete task
            </Button>
          )}
          <Button type="submit" form={FORM_ID} loader={saving} loaderText="Saving">
            {task ? 'Save task' : 'Create task'}
          </Button>
        </TaskFooterBar>
      </TaskEditorCard>

      {versions && versions.length > 1 && <TaskVersions versions={versions} />}

      <PickRuleDialog
        isOpen={Boolean(picking)}
        session={pickSession}
        onSessionChange={setPickSession}
        onClose={() => setPicking(null)}
        onPick={pick}
      />
      <TestRulesDialog
        criteria={testing}
        isOpen={Boolean(testing)}
        revision={revision}
        session={testSession}
        onSessionChange={setTestSession}
        onClose={() => setTesting(null)}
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
