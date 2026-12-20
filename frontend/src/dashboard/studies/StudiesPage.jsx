import React, {
  useCallback, useEffect, useMemo, useState
} from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, CenteredLoader } from '../../ui';
import { IconMagnifyingGlass, IconPlus } from '../../ui/icons';
import { listStudies, listTasks } from '../../services/BehaviorLensService';
import {
  ProjectActions, ProjectCardTitle, ProjectCopy
} from '../project/ScBehaviorLensProject';
import { PageIntroSubtitle } from '../sessions/ScBehaviorLensDashboardPage';
import { newStudyPath, studyPath } from '../shared/behaviorLensPaths';
import {
  ItemList,
  Note,
  PageToolbar,
  RuleChipList,
  RuleChipMore,
  TaskCard,
  TaskListEmptySearch,
  TaskListFooter,
  TaskPlaylistBody,
  TaskPlaylistCard,
  TaskRowIdentity,
  TaskRowMeta,
  TaskRowTitle,
  TaskSearchBar,
  TaskSearchInput,
  TaskSearchWrap,
  WidePage
} from '../tasks/ScBehaviorLensTasks';
import {
  StatusTag,
  StudyRow,
  StudyRowTitleRow,
  StudyTaskChip,
  StudyTaskChipIndex
} from './ScBehaviorLensStudies';
import { STUDY_STATUS_LABELS } from './studyHelpers';

const MAX_VISIBLE_TASKS = 3;

const counted = (count, one, several) => `${count} ${count === 1 ? one : several}`;

const formatUpdated = value => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const formatted = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' })
  });
  return `Updated ${formatted}`;
};

// The project's studies: tasks given to people through a link.
const StudiesPage = () => {
  const [studies, setStudies] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(() => {
    setFailed(false);
    // Task titles enrich each row with chips; if they fail to load, the studies list still renders.
    return Promise.all([
      listStudies(),
      listTasks().catch(() => null)
    ])
      .then(([loadedStudies, loadedTasks]) => {
        setStudies(loadedStudies);
        if (loadedTasks) setTasks(loadedTasks);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const taskTitles = useMemo(
    () => new Map((tasks?.items || []).map(task => [task.id, task.title])),
    [tasks]
  );

  const trimmedQuery = query.trim().toLowerCase();
  const visibleStudies = useMemo(() => {
    const items = studies?.items || [];
    if (!trimmedQuery) return items;
    return items.filter(study => {
      const statusLabel = STUDY_STATUS_LABELS[study.status] || study.status || '';
      const studyTaskTitles = (study.task_ids || [])
        .map(id => taskTitles.get(id) || '')
        .join(' ');
      return `${study.name} ${statusLabel} ${studyTaskTitles}`
        .toLowerCase()
        .includes(trimmedQuery);
    });
  }, [studies, taskTitles, trimmedQuery]);

  const hasStudies = Boolean(studies && studies.items.length > 0);

  return (
    <WidePage>
      <PageToolbar>
        <PageIntroSubtitle>
          A study gives tasks to people. Send them its link: they agree to be recorded, do the
          tasks on your site, and you see here how each attempt went.
        </PageIntroSubtitle>
        <Button as={Link} to={newStudyPath()} startIcon={IconPlus}>New study</Button>
      </PageToolbar>

      {failed && (
        <>
          <Alert colorStyle="error" role="alert" description="The studies could not be loaded." />
          <ProjectActions>
            <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
          </ProjectActions>
        </>
      )}
      {!studies && !failed && <CenteredLoader />}
      {studies && studies.items.length === 0 && (
        <TaskCard>
          <ProjectCardTitle>No studies yet</ProjectCardTitle>
          <ProjectCopy>Create a task first, then a study that asks people to do it.</ProjectCopy>
        </TaskCard>
      )}
      {hasStudies && (
        <TaskPlaylistCard aria-label="Studies">
          <TaskSearchBar>
            <TaskSearchWrap>
              <IconMagnifyingGlass aria-hidden="true" />
              <TaskSearchInput
                type="search"
                value={query}
                aria-label="Search studies"
                placeholder="Search studies"
                onChange={event => setQuery(event.target.value)}
              />
            </TaskSearchWrap>
          </TaskSearchBar>
          <TaskPlaylistBody>
            {visibleStudies.length === 0 ? (
              <TaskListEmptySearch role="status">
                {`No studies match “${query.trim()}”.`}
              </TaskListEmptySearch>
            ) : (
              <ItemList>
                {visibleStudies.map(study => {
                  const taskChips = (study.task_ids || [])
                    .map((id, index) => (taskTitles.has(id)
                      ? { id, index, title: taskTitles.get(id) }
                      : null))
                    .filter(Boolean);
                  const shownChips = taskChips.slice(0, MAX_VISIBLE_TASKS);
                  const extraChips = taskChips.length - shownChips.length;
                  const meta = [
                    counted(study.task_ids.length, 'task', 'tasks'),
                    counted(study.participant_count, 'participant', 'participants'),
                    formatUpdated(study.updated_at)
                  ].filter(Boolean).join(' · ');

                  return (
                    <StudyRow key={study.id} data-testid={`study-${study.id}`}>
                      <TaskRowIdentity>
                        <StudyRowTitleRow>
                          <TaskRowTitle to={studyPath(study.id)}>{study.name}</TaskRowTitle>
                          <StatusTag size="small" $status={study.status}>
                            {STUDY_STATUS_LABELS[study.status]}
                          </StatusTag>
                        </StudyRowTitleRow>
                        <TaskRowMeta>{meta}</TaskRowMeta>
                      </TaskRowIdentity>
                      {shownChips.length > 0 && (
                        <RuleChipList>
                          {shownChips.map(chip => (
                            <StudyTaskChip
                              key={`${study.id}-${chip.id}`}
                              title={`Task ${chip.index + 1}: ${chip.title}`}
                            >
                              <StudyTaskChipIndex>{`${chip.index + 1}.`}</StudyTaskChipIndex>
                              <span>{chip.title}</span>
                            </StudyTaskChip>
                          ))}
                          {extraChips > 0 && (
                            <RuleChipMore>{`+${extraChips} more`}</RuleChipMore>
                          )}
                        </RuleChipList>
                      )}
                    </StudyRow>
                  );
                })}
              </ItemList>
            )}
          </TaskPlaylistBody>
          {studies.total > studies.items.length && (
            <TaskListFooter>
              <Note>{`Showing the newest ${studies.items.length} of ${studies.total} studies.`}</Note>
            </TaskListFooter>
          )}
        </TaskPlaylistCard>
      )}
    </WidePage>
  );
};

export default StudiesPage;
