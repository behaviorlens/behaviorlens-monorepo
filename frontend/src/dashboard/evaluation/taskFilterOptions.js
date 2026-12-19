import { listTasks } from '../../services/BehaviorLensService';

// The project's tasks as options for the session list's Task filter. Kept, so that the
// filter's chip can name the task as well. Switching project loads the page again.
let options = [];

export const loadTaskFilterOptions = () => listTasks()
  .then(({ items }) => {
    options = items.map(task => ({ label: task.title, value: task.id }));
    return options;
  })
  .catch(() => options);

export const getTaskFilterLabel = value => (
  options.find(option => option.value === value)?.label || 'A task'
);
