import React from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { Dropdown, DropdownOption } from '../../ui';
import { IconArrowDown, IconArrowUp, IconXmark } from '../../ui/icons';
import { newTaskPath } from '../shared/behaviorLensPaths';
import { Note } from '../tasks/ScBehaviorLensTasks';
import { OrderButton, TaskOrder, TaskOrderRow } from './ScBehaviorLensStudies';

// The most tasks one study can have.
const MAX_TASKS = 20;

const moved = (ids, from, to) => {
  const next = [...ids];
  const [id] = next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
};

// A study's tasks, in the order participants get them. `versions` are the versions they
// get, in the same order; null while the study still follows its tasks.
const StudyTasksField = ({
  disabled = false, onChange, taskIds, tasks, versions = []
}) => {
  const titles = new Map(tasks.map(task => [task.id, task.title]));
  const current = new Map(tasks.map(task => [task.id, task.version]));
  const available = tasks.filter(task => !taskIds.includes(task.id));

  return (
    <>
      {taskIds.length > 0 && (
        <TaskOrder aria-label="Tasks, in order">
          {taskIds.map((id, index) => {
            const title = titles.get(id) || 'A deleted task';
            const version = versions[index];
            const edited = disabled && version && current.has(id) && current.get(id) !== version;
            return (
              <TaskOrderRow key={id} data-testid="study-task">
                <span>
                  {`${index + 1}. ${title}`}
                  {edited && (
                    <Note as="span" data-testid="study-task-version">
                      {` Edited since: participants still get version ${version}, the task is at version ${current.get(id)}.`}
                    </Note>
                  )}
                </span>
                {!disabled && (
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
                    <OrderButton
                      type="button"
                      aria-label={`Remove ${title}`}
                      onClick={() => onChange(taskIds.filter(other => other !== id))}
                    >
                      <IconXmark aria-hidden="true" />
                    </OrderButton>
                  </>
                )}
              </TaskOrderRow>
            );
          })}
        </TaskOrder>
      )}
      {!disabled && available.length > 0 && taskIds.length < MAX_TASKS && (
        <Dropdown
          id="study-add-task"
          value=""
          placeholder="Add a task"
          aria-label="Add a task"
          searchable={available.length > 8 ? 'Search tasks' : undefined}
          onChange={id => onChange([...taskIds, id])}
        >
          {available.map(task => (
            <DropdownOption key={task.id} value={task.id}>{task.title}</DropdownOption>
          ))}
        </Dropdown>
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
  disabled: PropTypes.bool,
  onChange: PropTypes.func.isRequired,
  taskIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  tasks: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    version: PropTypes.number
  })).isRequired,
  versions: PropTypes.arrayOf(PropTypes.number)
};

export default StudyTasksField;
