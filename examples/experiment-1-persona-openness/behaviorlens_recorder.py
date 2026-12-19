"""Records a Python Playwright browser context into BehaviorLens.

The Python counterpart of recorder/node/attach.mjs. The recorder bundle
(bl-agent.js, served by the BehaviorLens API) runs in every page of the context
and hands its event batches to a function this module exposes, __blBridge; the
batches are posted to the same ingest endpoint human visits use. The session
shows up in the dashboard as a persona session.

Recording is best effort: if BehaviorLens is not running, the run goes on
unrecorded and a warning is printed.

    recorder = BehaviorLensRecorder(run_id='task66-neutral-1', label='Neutral', task_id='66')
    recorder.attach(context)   # before the pages you want recorded load
    recorder.start_attempt(page, task_id)   # optional, once the start page is open
    ...
    recorder.end_attempt(page, 'done')      # or gave_up, time_limit, interrupted
    recorder.stop(page)        # sends the last events and ends the session
"""
import gzip
import json
import os
import secrets
import time
import urllib.error
import urllib.request

DEFAULT_API = os.environ.get('BEHAVIORLENS_API', 'http://localhost:8000')
# The seeded demo project's public ingest key; the dashboard shows this project.
DEFAULT_PROJECT_KEY = os.environ.get('BEHAVIORLENS_PROJECT_KEY', 'pk_demo_shop_local')


class BehaviorLensRecorder:
    def __init__(self, run_id, label, task_id=None, study_id=None,
                 api=DEFAULT_API, project_key=DEFAULT_PROJECT_KEY):
        self.api = api.rstrip('/')
        self.project_key = project_key
        # One session for the whole run, on every site it visits. Each site keeps its own
        # sessionStorage, so the pages cannot agree on an id or a sequence number: the
        # runner sets the id and numbers the batches as they arrive.
        self.session_id = secrets.token_hex(18)
        self._next_seq = 0
        self.config = {'sessionId': self.session_id, 'runId': run_id, 'label': label,
                       'taskId': task_id, 'studyId': study_id}
        self._sessions = []
        self._ended = set()
        self._failures = 0
        self._attempt = None

    @property
    def session_ids(self):
        return list(self._sessions)

    def attach(self, context):
        """Adds the recorder to every page the context opens from now on. Returns False if
        BehaviorLens cannot be reached, in which case nothing is recorded."""
        try:
            with urllib.request.urlopen(f'{self.api}/recorder/bl-agent.js', timeout=10) as response:
                bundle = response.read().decode('utf-8')
        except (urllib.error.URLError, OSError) as exc:
            print(f'Warning: BehaviorLens not reachable at {self.api} ({exc}); recording is off.', flush=True)
            return False
        context.expose_function('__blBridge', self._bridge)
        context.add_init_script(f'window.__BL_AGENT__ = {json.dumps(self.config)};')
        context.add_init_script(bundle)
        return True

    def start_attempt(self, page, task_id, variant=None):
        """Starts an attempt at a BehaviorLens task (its id on the Tasks page) and returns
        the attempt's id. Only one runs at a time. variant names the version of the site,
        when there are several to compare."""
        if self._attempt:
            raise RuntimeError('End the current attempt before starting another.')
        self._attempt = {'attemptId': secrets.token_hex(18), 'taskId': task_id}
        self._mark(page, 'bl.task.start', {**self._attempt, 'variant': variant})
        return self._attempt['attemptId']

    def end_attempt(self, page, reason):
        """reason: done | gave_up | time_limit | interrupted (the run broke down)."""
        if not self._attempt:
            return
        ending = {**self._attempt, 'reason': reason}
        self._attempt = None
        self._mark(page, 'bl.task.end', ending)

    def _mark(self, page, tag, payload):
        """Marks the start or end of an attempt. The runner writes the event, not the page,
        so it is recorded even when the page has crashed."""
        try:
            page.evaluate('() => window.BehaviorLens && window.BehaviorLens.flush()')
        except Exception:  # the page may be gone; the mark still counts
            pass
        meta = {'source': 'persona', 'personaRunId': self.config['runId'], 'username': self.config['label'],
                'taskId': self.config['taskId'], 'studyId': self.config['studyId']}
        event = {'type': 5, 'timestamp': int(time.time() * 1000), 'data': {'tag': tag, 'payload': payload}}
        self._bridge('events', self.session_id, {'meta': meta, 'events': [event]})

    def stop(self, page, timeout_ms=5000):
        """Ends the session; an attempt still open counts as interrupted. The page's last calls reach Python only while Playwright is
        working, so wait (briefly) until the end call has arrived."""
        try:
            page.evaluate('() => window.BehaviorLens && window.BehaviorLens.stop()')
            waited = 0
            while self._sessions and not set(self._sessions) <= self._ended and waited < timeout_ms:
                page.wait_for_timeout(100)
                waited += 100
        except Exception as exc:  # the page may already be closed
            print(f'Warning: could not end the BehaviorLens session cleanly ({exc}).', flush=True)

    def _bridge(self, kind, session_id, batch):
        try:
            if kind == 'events':
                if session_id not in self._sessions:
                    self._sessions.append(session_id)
                numbered = {**batch, 'seq': self._next_seq, 'key': self.project_key}
                self._next_seq += 1
                self._post(f'/ingest/v1/sessions/{session_id}/events', numbered, compress=True)
            elif kind == 'end':
                self._post(f'/ingest/v1/sessions/{session_id}/end', {'key': self.project_key})
                self._ended.add(session_id)
        except Exception as exc:  # never let recording break the agent
            self._failures += 1
            if self._failures <= 3:
                print(f'Warning: BehaviorLens upload failed ({exc}).', flush=True)

    def _post(self, path, body, compress=False, attempts=3):
        # Event batches are gzipped like the human snippet's uploads: a page's first batch
        # carries a full DOM snapshot, which on a long page is over the API's 1 MB limit
        # as plain JSON. The end call stays plain; that endpoint reads plain JSON.
        data = json.dumps(body).encode('utf-8')
        headers = {'Content-Type': 'application/json'}
        if compress:
            data = gzip.compress(data)
            headers['Content-Encoding'] = 'gzip'
        for attempt in range(1, attempts + 1):
            request = urllib.request.Request(
                f'{self.api}{path}', data=data, method='POST', headers=headers)
            try:
                with urllib.request.urlopen(request, timeout=10) as response:
                    return response.status
            except urllib.error.HTTPError as exc:
                if exc.code < 500 and exc.code != 429:
                    raise  # rejected (bad key, oversized): retrying will not help
                if attempt == attempts:
                    raise
            except (urllib.error.URLError, OSError):
                if attempt == attempts:
                    raise
        return None
