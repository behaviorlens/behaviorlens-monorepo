import React, {
  useCallback, useEffect, useMemo, useState
} from 'react';
import { Link } from 'react-router-dom';
import {
  Alert, Button, CenteredLoader
} from '../../ui';
import {
  IconCheck, IconMagnifyingGlass, IconPlus, IconXmark
} from '../../ui/icons';
import { listTasks } from '../../services/BehaviorLensService';
import {
  ProjectActions, ProjectCardTitle, ProjectCopy
} from '../project/ScBehaviorLensProject';
import { PageIntroSubtitle } from '../sessions/ScBehaviorLensDashboardPage';
import { newTaskPath, taskPath } from '../shared/behaviorLensPaths';
import { criteriaChips, criteriaText } from './taskCriteria';
import { timeLimitLabel } from './taskForm';
import {
  ItemList,
  Note,
  PageToolbar,
  RuleChip,
  RuleChipList,
  RuleChipMore,
  TaskCard,
  TaskListEmptySearch,
  TaskListFooter,
  TaskPlaylistBody,
  TaskPlaylistCard,
  TaskRow,
  TaskRowIdentity,
  TaskRowMeta,
  TaskRowTitle,
  TaskSearchBar,
  TaskSearchInput,
  TaskSearchWrap,
  WidePage
} from './ScBehaviorLensTasks';

const MAX_VISIBLE_CHIPS = 4;

const taskTimeLimit = seconds => (
  seconds ? `${timeLimitLabel(seconds)} time limit` : 'No time limit'
);

// The project's tasks: what people and agents are asked to do, and how it is graded.
const TasksPage = () => {
  const [tasks, setTasks] = useState(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(() => {
    setFailed(false);
    return listTasks().then(setTasks).catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const trimmedQuery = query.trim().toLowerCase();
  const visibleTasks = useMemo(() => {
    const items = tasks?.items || [];
    if (!trimmedQuery) return items;
    return items.filter(task => (
      `${task.title} ${criteriaText(task.success_criteria)} ${criteriaText(task.failure_criteria)}`
        .toLowerCase()
        .includes(trimmedQuery)
    ));
  }, [tasks, trimmedQuery]);

  const hasTasks = Boolean(tasks && tasks.items.length > 0);

  return (
    <WidePage>
      <PageToolbar>
        <PageIntroSubtitle>
          A task is something to do on your site, with rules that say when it has been done.
          Every attempt at it is graded by those rules.
        </PageIntroSubtitle>
        <Button as={Link} to={newTaskPath()} startIcon={IconPlus}>
          New task
        </Button>
      </PageToolbar>

      {failed && (
        <>
          <Alert colorStyle="error" role="alert" description="The tasks could not be loaded." />
          <ProjectActions>
            <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
          </ProjectActions>
        </>
      )}
      {!tasks && !failed && <CenteredLoader />}
      {tasks && tasks.items.length === 0 && (
        <TaskCard>
          <ProjectCardTitle>No tasks yet</ProjectCardTitle>
          <ProjectCopy>
            Start with something people come to your site for, such as buying a certain product.
            Then give it to people in a study.
          </ProjectCopy>
        </TaskCard>
      )}
      {hasTasks && (
        <TaskPlaylistCard aria-label="Tasks">
          <TaskSearchBar>
            <TaskSearchWrap>
              <IconMagnifyingGlass aria-hidden="true" />
              <TaskSearchInput
                type="search"
                value={query}
                aria-label="Search tasks"
                placeholder="Search tasks"
                onChange={event => setQuery(event.target.value)}
              />
            </TaskSearchWrap>
          </TaskSearchBar>
          <TaskPlaylistBody>
            {visibleTasks.length === 0 ? (
              <TaskListEmptySearch role="status">
                {`No tasks match “${query.trim()}”.`}
              </TaskListEmptySearch>
            ) : (
              <ItemList>
                {visibleTasks.map(task => {
                  const ruleChips = [
                    ...criteriaChips(task.success_criteria).map(text => ({ kind: 'success', text })),
                    ...criteriaChips(task.failure_criteria).map(text => ({ kind: 'failure', text }))
                  ];
                  const ruleCount = ruleChips.length;
                  const ruleCountLabel = `${ruleCount} ${ruleCount === 1 ? 'rule' : 'rules'}`;
                  const shownChips = ruleChips.slice(0, MAX_VISIBLE_CHIPS);
                  const extraChips = ruleChips.length - shownChips.length;
                  const meta = [
                    taskTimeLimit(task.time_limit_seconds), ruleCountLabel, `Version ${task.version}`
                  ].join(' · ');

                  return (
                    <TaskRow key={task.id} data-testid={`task-${task.id}`}>
                      <TaskRowIdentity>
                        <TaskRowTitle to={taskPath(task.id)}>{task.title}</TaskRowTitle>
                        <TaskRowMeta>{meta}</TaskRowMeta>
                      </TaskRowIdentity>
                      <RuleChipList>
                        {shownChips.map((chip, index) => (
                          <RuleChip
                            key={`${task.id}-${chip.kind}-${index}`}
                            $kind={chip.kind}
                            title={`${chip.kind === 'failure' ? 'Failure' : 'Success'} rule: ${chip.text}`}
                          >
                            {chip.kind === 'failure'
                              ? <IconXmark strokeWidth={3} aria-hidden="true" />
                              : <IconCheck strokeWidth={3} aria-hidden="true" />}
                            <span>{chip.text}</span>
                          </RuleChip>
                        ))}
                        {extraChips > 0 && (
                          <RuleChipMore>{`+${extraChips} more`}</RuleChipMore>
                        )}
                      </RuleChipList>
                    </TaskRow>
                  );
                })}
              </ItemList>
            )}
          </TaskPlaylistBody>
          {tasks.total > tasks.items.length && (
            <TaskListFooter>
              <Note>{`Showing the newest ${tasks.items.length} of ${tasks.total} tasks.`}</Note>
            </TaskListFooter>
          )}
        </TaskPlaylistCard>
      )}
    </WidePage>
  );
};

export default TasksPage;
