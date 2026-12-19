import React from 'react';
import PropTypes from 'prop-types';
import { ProjectCard, ProjectCardTitle } from '../project/ScBehaviorLensProject';
import { criteriaText } from './taskCriteria';
import { timeLimitLabel } from './taskForm';
import { VersionList } from './ScBehaviorLensTasks';

const formatMoment = value => new Date(value).toLocaleString(undefined, {
  day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short', year: 'numeric'
});

const summaryOf = (version, isCurrent) => [
  `Version ${version.version}${isCurrent ? ' (current)' : ''}`,
  formatMoment(version.created_at),
  version.created_by
].filter(Boolean).join(' · ');

// Every version of a task, newest first. They never change.
const TaskVersions = ({ versions }) => (
  <ProjectCard aria-labelledby="task-versions-title">
    <ProjectCardTitle id="task-versions-title">Versions</ProjectCardTitle>
    <VersionList>
      {versions.map((version, index) => (
        <li key={version.version} data-testid={`task-version-${version.version}`}>
          <details>
            <summary>{summaryOf(version, index === 0)}</summary>
            <dl>
              <dt>Instructions</dt>
              <dd>{version.instructions}</dd>
              <dt>Starts at</dt>
              <dd>{version.start_url}</dd>
              <dt>Success</dt>
              <dd>{criteriaText(version.success_criteria)}</dd>
              {version.failure_criteria && (
                <>
                  <dt>Failure</dt>
                  <dd>{criteriaText(version.failure_criteria)}</dd>
                </>
              )}
              <dt>Time limit</dt>
              <dd>{timeLimitLabel(version.time_limit_seconds)}</dd>
            </dl>
          </details>
        </li>
      ))}
    </VersionList>
  </ProjectCard>
);

TaskVersions.propTypes = {
  versions: PropTypes.arrayOf(PropTypes.object).isRequired
};

export default TaskVersions;
