import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { useHistory } from 'react-router-dom';
import {
  Alert, Button, FormControl, FormHelperText, FormLabel, InputText
} from '../../ui';
import { IconLinkDiagonal } from '../../ui/icons';
import { createProject } from '../../services/BehaviorLensService';
import { projectSettingsPath } from '../shared/behaviorLensPaths';
import {
  apiErrorMessage, projectNameProblem, slugFromName, toOrigin
} from './projectHelpers';

// Creates a project the signed-in user owns, then opens its settings, where the
// recorder snippet is. Rendered outside any project (/app/new-project).
const NewProjectPage = ({ hasProjects, onCreated }) => {
  const history = useHistory();
  const [name, setName] = useState('');
  const [siteUrl, setSiteUrl] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  // A field's rule shows only once it has been broken (on submit, or on leaving the
  // field) and hides again as soon as the user types, until the next check.
  const [checkName, setCheckName] = useState(false);
  const nameProblem = projectNameProblem(name);
  const shownNameProblem = checkName ? nameProblem : '';
  const [checkSite, setCheckSite] = useState(false);
  const siteProblem = toOrigin(siteUrl)
    ? ''
    : 'Enter the full address of the site, starting with http:// or https://.';
  const shownSiteProblem = checkSite ? siteProblem : '';
  // The API makes the URL name from the project name; this previews it.
  const previewSlug = slugFromName(name);

  const submit = event => {
    event.preventDefault();
    if (pending) return;
    setError('');
    if (nameProblem || siteProblem) {
      setCheckName(true);
      setCheckSite(true);
      return;
    }
    setPending(true);
    createProject({ name: name.trim(), siteUrl: siteUrl.trim() })
      .then(project => Promise.resolve(onCreated()).then(() => {
        history.push(projectSettingsPath(project.slug));
      }))
      .catch(createError => {
        setError(apiErrorMessage(createError, 'The project could not be created. Try again.'));
        setPending(false);
      });
  };

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit} aria-labelledby="new-project-title" noValidate>
        <h1 id="new-project-title" className="auth-title">
          {hasProjects ? 'New project' : 'Create your first project'}
        </h1>
        <p className="auth-copy">
          A project is one website you record. You will own it and can invite teammates.
          {!hasProjects && ' To join an existing project instead, ask one of its owners for an invitation link.'}
        </p>
        {error && <Alert colorStyle="error" compact role="alert" description={error} />}
        <FormControl id="new-project-name" required colorStyle={shownNameProblem ? 'error' : undefined}>
          <FormLabel>Project name</FormLabel>
          <InputText
            name="name"
            autoFocus
            value={name}
            aria-invalid={Boolean(shownNameProblem)}
            aria-describedby="new-project-name-helper"
            onChange={event => {
              setName(event.target.value);
              setCheckName(false);
            }}
            onBlur={() => {
              if (name.trim()) setCheckName(true);
            }}
          />
          {shownNameProblem ? (
            <FormHelperText role="alert">{shownNameProblem}</FormHelperText>
          ) : (
            <FormHelperText className="project-link-hint">
              <IconLinkDiagonal role="img" aria-label="Link" />
              <code>{`/app/p/${previewSlug || 'project-name'}`}</code>
            </FormHelperText>
          )}
        </FormControl>
        <FormControl id="new-project-site" required colorStyle={shownSiteProblem ? 'error' : undefined}>
          <FormLabel>Site address</FormLabel>
          <InputText
            name="site_url"
            type="url"
            placeholder="https://www.example.com"
            value={siteUrl}
            aria-invalid={Boolean(shownSiteProblem)}
            aria-describedby="new-project-site-helper"
            onChange={event => {
              setSiteUrl(event.target.value);
              setCheckSite(false);
            }}
            onBlur={() => {
              if (siteUrl.trim()) setCheckSite(true);
            }}
          />
          {shownSiteProblem ? (
            <FormHelperText role="alert">{shownSiteProblem}</FormHelperText>
          ) : (
            <FormHelperText>Recordings are accepted from this origin. You can add more later.</FormHelperText>
          )}
        </FormControl>
        <Button type="submit" fullWidth loader={pending} loaderText="Creating project">
          Create project
        </Button>
        {hasProjects && (
          <Button variant="outline" colorStyle="secondary" fullWidth onClick={() => history.goBack()}>
            Cancel
          </Button>
        )}
      </form>
    </main>
  );
};

NewProjectPage.propTypes = {
  hasProjects: PropTypes.bool.isRequired,
  // Reads the user's projects again; resolves when they include the new one.
  onCreated: PropTypes.func.isRequired
};

export default NewProjectPage;
