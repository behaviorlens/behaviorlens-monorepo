import React from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { DropdownOption, Tooltip } from '../../ui';
import {
  IconArrowDown, IconArrowUp, IconTrashFilled, IconXmark
} from '../../ui/icons';
import { newTaskPath } from '../shared/behaviorLensPaths';
import {
  Note,
  RemoveButton,
  RuleActionsBar,
  RuleAddButton,
  RuleClearAll
} from '../tasks/ScBehaviorLensTasks';
import {
  OrderButton,
  StudyTaskActions,
  StudyTaskSelect,
  TaskOrder,
  TaskOrderRow
} from './ScBehaviorLensStudies';

// The most tasks one study can have.
export const MAX_STUDY_TASKS = 20;

const moved = (ids, from, to) => {
  const next = [...ids];
  const [id] = next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
};

// A new study's tasks, in the order participants get them.
const StudyTasksField = ({ onChange, taskIds, tasks }) => {
  const titles = new Map(tasks.map(task => [task.id, task.title]));
  const available = tasks.filter(task => !taskIds.includes(task.id));
  const canAdd = available.length > 0 && taskIds.length < MAX_STUDY_TASKS;
  const showOrderButtons = taskIds.length > 1;

  const replaceAt = (index, nextId) => {
    if (!nextId || nextId === taskIds[index]) return;
    onChange(taskIds.map((item, i) => (i === index ? nextId : item)));
  };

  const addNextTask = () => {
    if (!canAdd) return;
    onChange([...taskIds, available[0].id]);
  };

  return (
    <>
      {taskIds.length > 0 && (
        <TaskOrder aria-label="Tasks, in order">
          {taskIds.map((id, index) => {
            const title = titles.get(id) || 'A deleted task';
            const choices = tasks.filter(task => task.id === id || !taskIds.includes(task.id));
            const missing = !titles.has(id);

            return (
              <TaskOrderRow key={id} data-testid="study-task">
                <StudyTaskSelect
                  $index={index + 1}
                  value={id}
                  aria-label={`Task ${index + 1}`}
                  searchable={choices.length > 8 ? 'Search tasks' : undefined}
                  onChange={nextId => replaceAt(index, nextId)}
                >
                  {missing && <DropdownOption value={id}>{title}</DropdownOption>}
                  {choices.map(task => (
                    <DropdownOption key={task.id} value={task.id}>{task.title}</DropdownOption>
                  ))}
                </StudyTaskSelect>
                <StudyTaskActions>
                  {showOrderButtons && (
                    <>
                      <OrderButton
                        type="button"
                        aria-label={`Move ${title} up`}
                        disabled={index === 0}
                        onClick={() => onChange(moved(taskIds, index, index - 1))}
                      >
                        <IconArrowUp aria-hidden="true" />
                      </OrderButton>
                      <OrderButton
                        type="button"
                        aria-label={`Move ${title} down`}
                        disabled={index === taskIds.length - 1}
                        onClick={() => onChange(moved(taskIds, index, index + 1))}
                      >
                        <IconArrowDown aria-hidden="true" />
                      </OrderButton>
                    </>
                  )}
                  <RemoveButton
                    type="button"
                    aria-label={`Remove ${title}`}
                    onClick={() => onChange(taskIds.filter(other => other !== id))}
                  >
                    <IconXmark aria-hidden="true" />
                  </RemoveButton>
                </StudyTaskActions>
              </TaskOrderRow>
            );
          })}
        </TaskOrder>
      )}
      {(canAdd || taskIds.length > 1) && (
        <RuleActionsBar>
          {canAdd && (
            <RuleAddButton
              type="button"
              onClick={addNextTask}
            >
              + Add task
            </RuleAddButton>
          )}
          {taskIds.length > 1 && (
            <Tooltip
              as={RuleClearAll}
              type="button"
              placement="top"
              title="Clear all"
              usePortal
              aria-label="Clear all tasks"
              onClick={() => onChange([])}
            >
              <IconTrashFilled aria-hidden="true" />
            </Tooltip>
          )}
        </RuleActionsBar>
      )}
      {tasks.length === 0 && (
        <Note>
          This project has no tasks yet.
          {' '}
          <Link to={newTaskPath()}>Create one</Link>
        </Note>
      )}
    </>
  );
};

StudyTasksField.propTypes = {
  onChange: PropTypes.func.isRequired,
  taskIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  tasks: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired
  })).isRequired
};

export default StudyTasksField;
