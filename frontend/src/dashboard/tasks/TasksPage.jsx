import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert, Button, Loader, Tag
} from '../../ui';
import { IconPlus } from '../../ui/icons';
import { listTasks } from '../../services/BehaviorLensService';
import {
  ProjectActions, ProjectCard, ProjectCardTitle, ProjectCopy
} from '../project/ScBehaviorLensProject';
import { newTaskPath, taskPath } from '../shared/behaviorLensPaths';
import { criteriaText } from './taskCriteria';
import { timeLimitLabel } from './taskForm';
import {
  ItemDetail, ItemList, ItemMain, ItemRow, ItemSide, ItemTitle, Note, PageToolbar, WidePage
} from './ScBehaviorLensTasks';

// The project's tasks: what people and agents are asked to do, and how it is graded.
const TasksPage = () => {
  const [tasks, setTasks] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    return listTasks().then(setTasks).catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <WidePage>
      <PageToolbar>
        <p>
          A task is something to do on your site, with rules that say when it has been done.
          Every attempt at it is graded by those rules.
        </p>
        <Button as={Link} to={newTaskPath()} startIcon={IconPlus}>New task</Button>
      </PageToolbar>
      {failed && (
        <>
          <Alert colorStyle="error" role="alert" description="The tasks could not be loaded." />
          <ProjectActions>
            <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
          </ProjectActions>
        </>
      )}
      {!tasks && !failed && <Loader />}
      {tasks && tasks.items.length === 0 && (
        <ProjectCard>
          <ProjectCardTitle>No tasks yet</ProjectCardTitle>
          <ProjectCopy>
            Start with something people come to your site for, such as buying a certain product.
            Then give it to people in a study.
          </ProjectCopy>
        </ProjectCard>
      )}
      {tasks && tasks.items.length > 0 && (
        <ProjectCard aria-label="Tasks">
          <ItemList>
            {tasks.items.map(task => (
              <ItemRow key={task.id} data-testid={`task-${task.id}`}>
                <ItemMain>
                  <ItemTitle to={taskPath(task.id)}>{task.title}</ItemTitle>
                  <ItemDetail title={criteriaText(task.success_criteria)}>
                    {`Success: ${criteriaText(task.success_criteria)}`}
                  </ItemDetail>
                </ItemMain>
                <ItemSide>
                  <span>{timeLimitLabel(task.time_limit_seconds)}</span>
                  <Tag size="small">{`Version ${task.version}`}</Tag>
                </ItemSide>
              </ItemRow>
            ))}
          </ItemList>
          {tasks.total > tasks.items.length && (
            <Note>{`Showing the newest ${tasks.items.length} of ${tasks.total} tasks.`}</Note>
          )}
        </ProjectCard>
      )}
    </WidePage>
  );
};

export default TasksPage;
