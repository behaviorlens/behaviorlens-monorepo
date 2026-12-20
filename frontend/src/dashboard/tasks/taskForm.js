import { toOrigin } from '../project/projectHelpers';
import {
  criteriaFromGroup, criteriaProblems, emptyGroup, groupFromCriteria
} from './taskCriteria';

export const timeLimitLabel = seconds => {
  if (!seconds) return 'No time limit';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes ? `${minutes} min` : '', rest ? `${rest} s` : ''].filter(Boolean).join(' ');
};

// The form's fields for a stored task, or for a new one that starts at the site's address.
export const formFromTask = (task, siteUrl = '') => ({
  title: task?.title || '',
  instructions: task?.instructions || '',
  startUrl: task?.start_url || siteUrl,
  // Minutes are what people think in; the API keeps seconds.
  timeLimit: task?.time_limit_seconds ? String(Number((task.time_limit_seconds / 60).toFixed(2))) : '',
  success: task ? groupFromCriteria(task.success_criteria) : emptyGroup(),
  failure: groupFromCriteria(task?.failure_criteria)
});

const timeLimitSeconds = form => (
  form.timeLimit.trim() ? Math.round(Number(form.timeLimit) * 60) : null
);

const timeLimitProblem = form => {
  const seconds = timeLimitSeconds(form);
  return seconds === null || (seconds >= 10 && seconds <= 7200)
    ? ''
    : 'The time limit can be 10 seconds to 120 minutes, such as 5 or 0.5.';
};

const withoutEmpty = problems => Object.fromEntries(
  Object.entries(problems).filter(([, problem]) => problem)
);

// What is wrong with the rules and the time limit, each shown where it is:
// { fields: { field: problem }, rules: { ruleOrGroupId: problem } }.
export const gradingProblems = form => ({
  fields: withoutEmpty({ timeLimit: timeLimitProblem(form) }),
  rules: withoutEmpty({
    [form.success.id]: form.success.rules.length === 0 ? 'Add at least one success rule.' : '',
    ...criteriaProblems(form.success),
    ...criteriaProblems(form.failure)
  })
});

const titleProblem = title => {
  if (!title) return 'Enter a title.';
  return title.length > 200 ? 'A title can have at most 200 characters.' : '';
};

const instructionsProblem = instructions => {
  if (!instructions) return 'Write what the person should do.';
  return instructions.length > 5000 ? 'The instructions can have at most 5000 characters.' : '';
};

// The same, for the whole form.
export const taskProblems = form => {
  const grading = gradingProblems(form);
  return {
    fields: withoutEmpty({
      title: titleProblem(form.title.trim()),
      instructions: instructionsProblem(form.instructions.trim()),
      startUrl: toOrigin(form.startUrl)
        ? ''
        : 'Enter the full address to start at, beginning with http:// or https://.',
      ...grading.fields
    }),
    rules: grading.rules
  };
};

export const hasProblems = ({ fields, rules }) => (
  Object.keys(fields).length > 0 || Object.keys(rules).length > 0
);

export const gradingFromForm = form => ({
  successCriteria: criteriaFromGroup(form.success),
  failureCriteria: criteriaFromGroup(form.failure),
  timeLimitSeconds: timeLimitSeconds(form)
});

export const taskFromForm = form => ({
  title: form.title.trim(),
  instructions: form.instructions.trim(),
  startUrl: form.startUrl.trim(),
  ...gradingFromForm(form)
});
