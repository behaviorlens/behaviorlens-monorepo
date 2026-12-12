import React, {
  useCallback, useContext, useEffect, useState
} from 'react';
import {
  Alert, Button, ConfirmationDialog, FormControl, FormHelperText, FormLabel, InputNumber,
  InputText, Loader, Notification, Textarea
} from '../../ui';
import { IconCopyFilled } from '../../ui/icons';
import { ProjectContext } from '../../contexts/ProjectContext';
import { getProject, rotateIngestKey, updateProject } from '../../services/BehaviorLensService';
import {
  CodeBlock, ProjectActions, ProjectCard, ProjectCardTitle, ProjectCopy, ProjectForm, ProjectPage
} from './ScBehaviorLensProject';
import {
  apiErrorMessage, copyText, parseOrigins, PROJECT_NAME_MIN_LENGTH, toOrigin
} from './projectHelpers';

const toForm = project => ({
  name: project.name,
  siteUrl: project.site_url,
  origins: project.allowed_origins.join('\n'),
  retentionDays: String(project.retention_days)
});

// What is wrong with the settings as typed, or '' when they can be saved.
const validate = form => {
  if (!form.name.trim()) return 'Enter a project name.';
  if (form.name.trim().length < PROJECT_NAME_MIN_LENGTH) return 'Use at least 3 characters for the project name.';
  if (!toOrigin(form.siteUrl)) return 'Enter the full site address, starting with http:// or https://.';
  const { invalid } = parseOrigins(form.origins);
  if (invalid.length > 0) return `Not a web origin: ${invalid[0]}`;
  const days = Number(form.retentionDays);
  if (!Number.isInteger(days) || days < 1 || days > 3650) return 'Retention is 1 to 3650 days.';
  return '';
};

// The project's recorder snippet and settings. Every member can read them and
// copy the snippet; only owners can change them or issue a new ingest key.
const ProjectSettingsPage = () => {
  const { isOwner, reloadProjects } = useContext(ProjectContext);
  const [project, setProject] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmingKey, setConfirmingKey] = useState(false);
  const [rotating, setRotating] = useState(false);

  const load = useCallback(() => {
    setLoadError('');
    return getProject()
      .then(loaded => {
        setProject(loaded);
        setForm(toForm(loaded));
      })
      .catch(() => setLoadError('The project settings could not be loaded.'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setField = field => event => {
    const { value } = event.target;
    setForm(current => ({ ...current, [field]: value }));
  };

  const copy = (text, what) => copyText(text)
    .then(copied => Notification.show(copied
      ? { description: `${what} copied.`, colorStyle: 'success' }
      : { description: 'Copying is not available in this browser. Select the text instead.', colorStyle: 'error' }))
    .catch(() => Notification.show({ description: `${what} could not be copied.`, colorStyle: 'error' }));

  const save = event => {
    event.preventDefault();
    if (saving) return;
    const problem = validate(form);
    if (problem) {
      setFormError(problem);
      return;
    }
    setSaving(true);
    setFormError('');
    updateProject({
      name: form.name.trim(),
      siteUrl: form.siteUrl.trim(),
      allowedOrigins: parseOrigins(form.origins).origins,
      retentionDays: Number(form.retentionDays)
    })
      .then(saved => {
        setProject(saved);
        setForm(toForm(saved));
        Notification.show({ description: 'Project settings saved.', colorStyle: 'success' });
        // The header and project list show the name.
        return reloadProjects();
      })
      .catch(error => setFormError(apiErrorMessage(error, 'The settings could not be saved. Try again.')))
      .then(() => setSaving(false));
  };

  const rotate = () => {
    setRotating(true);
    rotateIngestKey()
      .then(updated => {
        setProject(updated);
        Notification.show({
          description: 'New ingest key issued. Update the snippet on your site.',
          colorStyle: 'success'
        });
      })
      .catch(error => Notification.show({
        description: apiErrorMessage(error, 'A new key could not be issued. Try again.'),
        colorStyle: 'error'
      }))
      .then(() => {
        setRotating(false);
        setConfirmingKey(false);
      });
  };

  if (loadError) {
    return (
      <ProjectPage>
        <Alert colorStyle="error" role="alert" description={loadError} />
        <ProjectActions>
          <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
        </ProjectActions>
      </ProjectPage>
    );
  }

  if (!project || !form) {
    return <ProjectPage aria-busy="true"><Loader /></ProjectPage>;
  }

  return (
    <ProjectPage>
      <ProjectCard aria-labelledby="project-install-title">
        <ProjectCardTitle id="project-install-title">Install the recorder</ProjectCardTitle>
        <ProjectCopy>
          Add this tag to every page of your site, before the closing body tag. Visits from the
          allowed origins below then appear in Sessions within a few seconds.
        </ProjectCopy>
        <CodeBlock data-testid="project-snippet">{project.snippet}</CodeBlock>
        <ProjectActions>
          <Button
            size="small"
            variant="outline"
            colorStyle="secondary"
            startIcon={IconCopyFilled}
            onClick={() => copy(project.snippet, 'Snippet')}
          >
            Copy snippet
          </Button>
        </ProjectActions>
      </ProjectCard>

      <ProjectCard aria-labelledby="project-key-title">
        <ProjectCardTitle id="project-key-title">Ingest key</ProjectCardTitle>
        <ProjectCopy>
          The key in the snippet. It is public by design: it only lets the allowed origins send
          recordings. Agent runners pass it as their project key.
        </ProjectCopy>
        <CodeBlock data-testid="project-ingest-key">{project.ingest_key}</CodeBlock>
        <ProjectActions>
          <Button
            size="small"
            variant="outline"
            colorStyle="secondary"
            startIcon={IconCopyFilled}
            onClick={() => copy(project.ingest_key, 'Ingest key')}
          >
            Copy key
          </Button>
          {isOwner && (
            <Button size="small" variant="outline" colorStyle="error" onClick={() => setConfirmingKey(true)}>
              Issue a new key
            </Button>
          )}
        </ProjectActions>
      </ProjectCard>

      <ProjectCard aria-labelledby="project-settings-title">
        <ProjectCardTitle id="project-settings-title">Project Settings</ProjectCardTitle>
        {!isOwner && <ProjectCopy>Only project owners can change these settings.</ProjectCopy>}
        <ProjectForm onSubmit={save} noValidate>
          {formError && <Alert colorStyle="error" compact role="alert" description={formError} />}
          <FormControl id="project-name" required>
            <FormLabel>Project name</FormLabel>
            <InputText name="name" value={form.name} onChange={setField('name')} disabled={!isOwner} />
          </FormControl>
          <FormControl id="project-site" required>
            <FormLabel>Site address</FormLabel>
            <InputText
              name="site_url"
              type="url"
              value={form.siteUrl}
              onChange={setField('siteUrl')}
              disabled={!isOwner}
            />
          </FormControl>
          <FormControl id="project-origins">
            <FormLabel>Allowed origins</FormLabel>
            <Textarea
              name="allowed_origins"
              aria-describedby="project-origins-helper"
              spellCheck={false}
              value={form.origins}
              onChange={setField('origins')}
              disabled={!isOwner}
            />
            <FormHelperText>
              One per line, such as https://www.example.com. Recordings from any other origin are refused.
            </FormHelperText>
          </FormControl>
          <FormControl id="project-retention" required>
            <FormLabel>Keep recordings for (days)</FormLabel>
            <InputNumber
              name="retention_days"
              min={1}
              max={3650}
              value={form.retentionDays}
              onChange={setField('retentionDays')}
              disabled={!isOwner}
            />
          </FormControl>
          {isOwner && (
            <ProjectActions>
              <Button type="submit" loader={saving} loaderText="Saving">Save settings</Button>
            </ProjectActions>
          )}
        </ProjectForm>
      </ProjectCard>

      <ConfirmationDialog
        isOpen={confirmingKey}
        title="Issue a new ingest key?"
        description="The current key stops working at once. Recording stops on every site and agent runner until they use the new key."
        confirmText="Issue new key"
        confirmLoadingText="Issuing"
        confirmButtonProps={{ colorStyle: 'error' }}
        isConfirming={rotating}
        onCancel={() => setConfirmingKey(false)}
        onConfirm={rotate}
      />
    </ProjectPage>
  );
};

export default ProjectSettingsPage;
