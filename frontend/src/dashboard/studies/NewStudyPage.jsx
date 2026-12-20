import React, { useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';
import {
  Alert, Button, CenteredLoader, ConfirmationDialog, FormControl, FormHelperText, FormLabel, InputText, Textarea
} from '../../ui';
import { createStudy, listTasks } from '../../services/BehaviorLensService';
import { ProjectActions, ProjectCardTitle, ProjectForm } from '../project/ScBehaviorLensProject';
import { apiErrorMessage } from '../project/projectHelpers';
import { studyPath } from '../shared/behaviorLensPaths';
import {
  GradingSection,
  GradingSectionCopy,
  GradingSectionHeader,
  GradingSectionTitle,
  GradingSectionTitleRow,
  ProseField,
  TaskDetailsSection,
  TaskEditorCard,
  TaskFooterBar,
  WidePage
} from '../tasks/ScBehaviorLensTasks';
import AllStudiesLink from './AllStudiesLink';
import StudyTasksField, { MAX_STUDY_TASKS } from './StudyTasksField';
import { StudyTaskCount } from './ScBehaviorLensStudies';

const FORM_ID = 'study-form';

// Sets a study up and opens it in one step. Nothing is kept before that, so leaving with
// something filled in asks first.
const NewStudyPage = () => {
  const history = useHistory();
  const [tasks, setTasks] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ name: '', consentText: '', taskIds: [] });
  // What is wrong with a field, shown under it: { name, consentText, taskIds }.
  const [problems, setProblems] = useState({});
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  // Where the person was going when they were asked about leaving.
  const [leavingTo, setLeavingTo] = useState(null);
  const mayLeaveRef = useRef(false);
  const formRef = useRef(null);
  const errorRef = useRef(null);

  const load = () => {
    setLoadError('');
    listTasks()
      .then(({ items }) => setTasks(items))
      .catch(problem => setLoadError(apiErrorMessage(problem, 'The tasks could not be loaded.')));
  };

  useEffect(load, []);

  useEffect(() => {
    if (Object.keys(problems).length === 0) return;
    formRef.current?.querySelector('[role="alert"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [problems]);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);

  const filledIn = Boolean(form.name.trim() || form.consentText.trim() || form.taskIds.length > 0);
  useEffect(() => {
    if (!filledIn) return undefined;
    return history.block(location => {
      if (mayLeaveRef.current) return undefined;
      setLeavingTo(location);
      return false;
    });
  }, [filledIn, history]);

  const change = changes => {
    setForm(current => ({ ...current, ...changes }));
    setProblems(current => Object.fromEntries(
      Object.entries(current).filter(([name]) => !(name in changes))
    ));
  };

  // Marks what is missing, and says whether nothing is.
  const passes = () => {
    const found = {
      ...(form.name.trim() ? {} : { name: 'Enter a name.' }),
      ...(form.consentText.trim() ? {} : { consentText: 'Write the consent text.' }),
      ...(form.taskIds.length > 0 ? {} : { taskIds: 'Add at least one task.' })
    };
    setProblems(found);
    setError('');
    return Object.keys(found).length === 0;
  };

  const open = () => {
    if (busy) return;
    setBusy(true);
    createStudy({ name: form.name.trim(), consentText: form.consentText.trim(), taskIds: form.taskIds })
      .then(study => {
        mayLeaveRef.current = true;
        history.replace(studyPath(study.id));
      })
      .catch(problem => {
        setBusy(false);
        setConfirming(false);
        setError(apiErrorMessage(problem, 'The study could not be opened. Try again.'));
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
  if (!tasks) {
    return (
      <WidePage>
        <CenteredLoader />
      </WidePage>
    );
  }

  return (
    <WidePage>
      <AllStudiesLink />
      {error && (
        <div ref={errorRef}>
          <Alert colorStyle="error" compact role="alert" description={error} />
        </div>
      )}

      <TaskEditorCard ref={formRef}>
        <TaskDetailsSection aria-labelledby="study-setup-title">
          <ProjectCardTitle id="study-setup-title">Study details</ProjectCardTitle>
          <ProjectForm
            id={FORM_ID}
            noValidate
            onSubmit={event => {
              event.preventDefault();
              if (passes()) setConfirming(true);
            }}
          >
            <FormControl id="study-name" required colorStyle={problems.name ? 'error' : undefined}>
              <FormLabel>Name</FormLabel>
              <InputText
                maxLength={200}
                placeholder="Checkout study"
                value={form.name}
                onChange={event => change({ name: event.target.value })}
                aria-invalid={Boolean(problems.name)}
                aria-describedby={problems.name ? 'study-name-helper' : undefined}
              />
              {problems.name && <FormHelperText role="alert">{problems.name}</FormHelperText>}
            </FormControl>
            <FormControl id="study-consent" required colorStyle={problems.consentText ? 'error' : undefined}>
              <FormLabel>Consent text</FormLabel>
              <ProseField $rows={5}>
                <Textarea
                  maxLength={20000}
                  placeholder="Say who is asking, what is recorded, how long it is kept, and that they can stop at any time."
                  value={form.consentText}
                  onChange={event => change({ consentText: event.target.value })}
                  aria-invalid={Boolean(problems.consentText)}
                  aria-describedby={problems.consentText ? 'study-consent-helper' : undefined}
                />
              </ProseField>
              <FormHelperText role={problems.consentText ? 'alert' : undefined}>
                {problems.consentText || 'People read this and agree to it before anything is recorded.'}
              </FormHelperText>
            </FormControl>
          </ProjectForm>
        </TaskDetailsSection>

        <GradingSection aria-labelledby="study-tasks-title">
          <GradingSectionHeader>
            <GradingSectionTitleRow>
              <GradingSectionTitle id="study-tasks-title">Tasks</GradingSectionTitle>
            </GradingSectionTitleRow>
            {form.taskIds.length > 0 && (
              <StudyTaskCount>{`${form.taskIds.length} of ${MAX_STUDY_TASKS}`}</StudyTaskCount>
            )}
          </GradingSectionHeader>
          <GradingSectionCopy $problem={Boolean(problems.taskIds)} role={problems.taskIds ? 'alert' : undefined}>
            {problems.taskIds || 'Participants do these one at a time, from top to bottom.'}
          </GradingSectionCopy>
          <StudyTasksField
            tasks={tasks}
            taskIds={form.taskIds}
            onChange={taskIds => change({ taskIds })}
          />
        </GradingSection>

        <TaskFooterBar>
          <Button type="submit" form={FORM_ID} disabled={busy}>Open study</Button>
        </TaskFooterBar>
      </TaskEditorCard>

      <ConfirmationDialog
        isOpen={confirming}
        title="Open this study?"
        description="People with the link can then take part. The study cannot be changed or deleted after this."
        confirmText="Open study"
        confirmLoadingText="Opening"
        isConfirming={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={open}
      />
      <ConfirmationDialog
        isOpen={Boolean(leavingTo)}
        title="Discard this study?"
        description="It has not been opened, so what you entered will be lost."
        cancelText="Keep editing"
        confirmText="Discard"
        confirmButtonProps={{ colorStyle: 'error', variant: 'outline' }}
        onCancel={() => setLeavingTo(null)}
        onConfirm={() => {
          mayLeaveRef.current = true;
          history.push(leavingTo);
        }}
      />
    </WidePage>
  );
};

export default NewStudyPage;
