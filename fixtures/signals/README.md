# Signal cases

Short recordings with the rage clicks and the inactivity that must be found in them, in
milliseconds from the first event. Two tests read `cases.json`, so that the server and the
dashboard keep giving the same answer:

- `backend/tests/test_signals.py`, for `backend/app/signals.py`
- `frontend/src/dashboard/replay/signals.test.js`, for `clusterRageClickZones` and
  `buildInactivityGaps`

When a threshold changes, change it on both sides and here.
