import { listAttempts } from '../../services/BehaviorLensService';

const PAGE = 200;

export const STUDY_STATUS_LABELS = { draft: 'Draft', open: 'Open', closed: 'Closed' };

// Every attempt of a study, so its counts are never those of one page.
export const loadStudyAttempts = async studyId => {
  const found = new Map();
  let offset = 0;
  let total = 1;
  while (offset < total) {
    const page = await listAttempts({ studyId, limit: PAGE, offset });
    // A new attempt can push one onto the next page as well.
    page.items.forEach(item => found.set(item.id, item));
    if (page.items.length === 0) break;
    offset += page.items.length;
    total = page.total;
  }
  return [...found.values()];
};

export const countOutcomes = attempts => attempts.reduce((counts, { evaluation }) => {
  const key = evaluation?.outcome || 'waiting';
  return { ...counts, [key]: counts[key] + 1 };
}, {
  success: 0, failure: 0, inconclusive: 0, technical_interruption: 0, waiting: 0
});

// [{ taskId, title, attempts, counts }], in the study's order.
export const resultsByTask = (attempts, tasks) => tasks.map(task => {
  const own = attempts.filter(attempt => attempt.task_id === task.id);
  return {
    taskId: task.id, title: task.title, attempts: own.length, counts: countOutcomes(own)
  };
});

// How many of every 100 graded attempts were inconclusive, or null before the first one.
export const inconclusiveShare = attempts => {
  const graded = attempts.filter(attempt => attempt.evaluation).length;
  return graded ? Math.round((100 * countOutcomes(attempts).inconclusive) / graded) : null;
};

// Participants are anonymous: they are numbered by when they first started a task.
export const numberParticipants = attempts => {
  const numbers = new Map();
  [...attempts]
    .filter(attempt => attempt.participant_id)
    .sort((a, b) => a.started_at.localeCompare(b.started_at) || a.id.localeCompare(b.id))
    .forEach(({ participant_id: id }) => {
      if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
    });
  return numbers;
};

// How long an ended attempt took, as m:ss, or ''.
export const attemptDuration = ({ started_at: started, ended_at: ended }) => {
  const seconds = Math.round((Date.parse(ended) - Date.parse(started)) / 1000);
  if (!ended || !Number.isFinite(seconds) || seconds < 0) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
