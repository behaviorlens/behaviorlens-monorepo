import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { IconCheck, IconChevronDown, IconXmark } from '../../ui/icons';
import { criteriaRules } from './taskCriteria';
import { timeLimitLabel } from './taskForm';
import {
  GradingSectionTitle,
  FullRuleChip,
  FullRuleChips,
  TaskListCardHeader,
  VersionBadge,
  VersionCard,
  VersionChevron,
  VersionDetails,
  VersionList,
  VersionRow,
  VersionSummary,
  VersionToggle
} from './ScBehaviorLensTasks';

const formatMoment = value => new Date(value).toLocaleString(undefined, {
  day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short', year: 'numeric'
});

const RuleChips = ({ criteria, kind }) => {
  const { anyOf, labels } = criteriaRules(criteria);
  const Icon = kind === 'failure' ? IconXmark : IconCheck;
  return (
    <FullRuleChips>
      {anyOf && <span>Any of</span>}
      {labels.map((label, index) => (
        <FullRuleChip key={`${index}-${label}`} $kind={kind}>
          <Icon strokeWidth={3} aria-hidden="true" />
          <span>{label}</span>
        </FullRuleChip>
      ))}
    </FullRuleChips>
  );
};

RuleChips.propTypes = {
  criteria: PropTypes.object.isRequired,
  kind: PropTypes.oneOf(['success', 'failure']).isRequired
};

// Every version of a task, newest first. They never change.
const TaskVersions = ({ versions }) => {
  const [openVersion, setOpenVersion] = useState(null);

  return (
    <VersionCard aria-labelledby="task-versions-title">
      <TaskListCardHeader>
        <GradingSectionTitle id="task-versions-title">Versions</GradingSectionTitle>
      </TaskListCardHeader>
      <VersionList>
        {versions.map((version, index) => {
          const isCurrent = index === 0;
          const isOpen = openVersion === version.version;
          const meta = [formatMoment(version.created_at), version.created_by]
            .filter(Boolean)
            .join(' · ');
          return (
            <VersionRow key={version.version} data-testid={`task-version-${version.version}`}>
              <VersionToggle
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenVersion(current => (
                  current === version.version ? null : version.version
                ))}
              >
                <VersionSummary>
                  <VersionBadge $current={isCurrent}>
                    {`Version ${version.version}${isCurrent ? ' · Current' : ''}`}
                  </VersionBadge>
                  <span>{meta}</span>
                </VersionSummary>
                <VersionChevron $open={isOpen} aria-hidden="true">
                  <IconChevronDown />
                </VersionChevron>
              </VersionToggle>
              {isOpen && (
                <VersionDetails>
                  <dt>Instructions</dt>
                  <dd>{version.instructions}</dd>
                  <dt>Start at</dt>
                  <dd>{version.start_url}</dd>
                  <dt>Success rules</dt>
                  <dd><RuleChips criteria={version.success_criteria} kind="success" /></dd>
                  {version.failure_criteria && (
                    <>
                      <dt>Failure rules</dt>
                      <dd><RuleChips criteria={version.failure_criteria} kind="failure" /></dd>
                    </>
                  )}
                  <dt>Time limit</dt>
                  <dd>{timeLimitLabel(version.time_limit_seconds)}</dd>
                </VersionDetails>
              )}
            </VersionRow>
          );
        })}
      </VersionList>
    </VersionCard>
  );
};

TaskVersions.propTypes = {
  versions: PropTypes.arrayOf(PropTypes.object).isRequired
};

export default TaskVersions;
