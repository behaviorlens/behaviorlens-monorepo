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

// What is wrong with the rules and the time limit: { message, rules: { ruleId: problem } }.
export const gradingProblems = form => {
  const rules = { ...criteriaProblems(form.success), ...criteriaProblems(form.failure) };
  if (form.success.rules.length === 0) return { message: 'Add at least one success rule.', rules };
  if (Object.keys(rules).length > 0) {
    return { message: 'Some rules are not finished. They are marked.', rules };
  }
  return { message: timeLimitProblem(form), rules };
};

const detailsProblem = form => {
  const title = form.title.trim();
  const instructions = form.instructions.trim();
  if (!title) return 'Enter a title.';
  if (title.length > 200) return 'A title can have at most 200 characters.';
  if (!instructions) return 'Write what the person should do.';
  if (instructions.length > 5000) return 'The instructions can have at most 5000 characters.';
  return toOrigin(form.startUrl)
    ? ''
    : 'Enter the full address to start at, beginning with http:// or https://.';
};

// The same, for the whole form.
export const taskProblems = form => {
  const grading = gradingProblems(form);
  return { message: detailsProblem(form) || grading.message, rules: grading.rules };
};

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
