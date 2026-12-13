import {
  useCallback, useEffect, useRef, useState
} from 'react';
import { createSessionReview, getSessionReview, updateSessionReview } from '../../services/BehaviorLensService';
import {
  getReviewQueueErrorMessage,
  getReviewQueueErrorStatus
} from './behaviorLensReviewQueue';

// Loading only reads. A session with no review record stays out of Review
// until someone saves Add Reviewer, which creates the record (see create).
const useSessionReviewQueue = ({ enabled = true, sessionId }) => {
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [saving, setSaving] = useState(false);
  const requestRef = useRef(0);
  const recordRef = useRef(null);
  const updateRequestRefs = useRef(new Map());
  const pendingUpdateTokens = useRef(new Set());

  useEffect(() => {
    recordRef.current = record;
  }, [record]);

  const update = useCallback(async changes => {
    const lane = Object.keys(changes).sort().join(',') || 'update';
    const mutationId = (updateRequestRefs.current.get(lane) || 0) + 1;
    const sessionRequestId = requestRef.current;
    const token = `${lane}:${mutationId}`;
    const currentRecord = recordRef.current;
    const previousChanges = Object.fromEntries(Object.keys(changes).map(field => [
      field,
      currentRecord?.[field]
    ]));
    updateRequestRefs.current.set(lane, mutationId);
    pendingUpdateTokens.current.add(token);
    setSaving(true);
    setMutationError('');
    const optimisticRecord = currentRecord ? { ...currentRecord, ...changes } : currentRecord;
    recordRef.current = optimisticRecord;
    setRecord(optimisticRecord);
    try {
      const response = await updateSessionReview(sessionId, changes);
      if (
        requestRef.current !== sessionRequestId
        || updateRequestRefs.current.get(lane) !== mutationId
      ) {
        return null;
      }
      recordRef.current = response;
      setRecord(response);
      return response;
    } catch (requestError) {
      if (
        requestRef.current !== sessionRequestId
        || updateRequestRefs.current.get(lane) !== mutationId
      ) {
        return null;
      }
      if (getReviewQueueErrorStatus(requestError) === 404) {
        recordRef.current = null;
        setRecord(null);
      } else {
        const rolledBackRecord = recordRef.current
          ? { ...recordRef.current, ...previousChanges }
          : recordRef.current;
        recordRef.current = rolledBackRecord;
        setRecord(rolledBackRecord);
        setMutationError(getReviewQueueErrorMessage(
          requestError,
          'The review record could not be updated.'
        ));
      }
      return null;
    } finally {
      pendingUpdateTokens.current.delete(token);
      setSaving(pendingUpdateTokens.current.size > 0);
    }
  }, [sessionId]);

  // Put the session in review with the reviewer and priority chosen in Add
  // Reviewer. If someone else created the record first, apply the same
  // choices to theirs.
  const create = useCallback(async fields => {
    const sessionRequestId = requestRef.current;
    setSaving(true);
    setMutationError('');
    try {
      let response;
      try {
        response = await createSessionReview(sessionId, { review_status: 'in_review', ...fields });
      } catch (createError) {
        if (getReviewQueueErrorStatus(createError) !== 409) {
          throw createError;
        }
        response = await updateSessionReview(sessionId, fields);
      }
      if (requestRef.current !== sessionRequestId) {
        return null;
      }
      recordRef.current = response;
      setRecord(response);
      return response;
    } catch (requestError) {
      if (requestRef.current === sessionRequestId) {
        setMutationError(getReviewQueueErrorMessage(
          requestError,
          'This session could not be added to Review.'
        ));
      }
      return null;
    } finally {
      setSaving(pendingUpdateTokens.current.size > 0);
    }
  }, [sessionId]);

  const load = useCallback(async () => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    setError('');
    try {
      const response = await getSessionReview(sessionId);
      if (requestRef.current === requestId) {
        recordRef.current = response;
        setRecord(response);
      }
    } catch (requestError) {
      if (requestRef.current !== requestId) {
        return;
      }
      if (getReviewQueueErrorStatus(requestError) === 404) {
        recordRef.current = null;
        setRecord(null);
      } else {
        setError(getReviewQueueErrorMessage(
          requestError,
          'Review status could not be loaded.'
        ));
      }
    } finally {
      if (requestRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [sessionId]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return undefined;
    }
    setRecord(null);
    setMutationError('');
    setSaving(false);
    load();
    return () => {
      requestRef.current += 1;
      updateRequestRefs.current.clear();
      pendingUpdateTokens.current.clear();
    };
  }, [enabled, load]);

  return {
    create,
    error,
    load,
    loading,
    mutationError,
    record,
    saving,
    update
  };
};

export default useSessionReviewQueue;
