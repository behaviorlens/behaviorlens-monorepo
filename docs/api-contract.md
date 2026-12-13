# Dashboard API contract

What the dashboard's service layer (`frontend/src/services/BehaviorLensService.js`)
sends and what the API answers. It covers every service function the dashboard
calls, and nothing else: a function with no caller has no endpoint.

Two tests keep this document honest:

- `tests/e2e/contract.spec.mjs` runs the real service layer in a browser against the
  live API and checks the shapes below. It fails when a service function is added
  without a contract test.
- `backend/tests/test_authorization.py` checks every declared route for sign-in and
  project membership.

`backend/openapi.json` is the machine-readable version of the response schemas.

## Rules that hold everywhere

- **Base path.** Every route is under `/api/v1`. Every route except health, sign-in and profile
  pictures is under `/api/v1/projects/{project_ref}`, where `project_ref` is the project's slug or id.
  "`…/x`" below means `/api/v1/projects/{project_ref}/x`.
- **Sign-in.** A session cookie (`bl_session`, httpOnly). Without it: `401`.
- **Profile pictures** are public. A user's `avatar_url` (`avatar` in the people list) is
  `/api/v1/avatars/{user_id}` once a picture is stored: `GET` it with no sign-in for the
  image (JPEG, PNG or WebP), or `404 AVATAR_NOT_FOUND`. The dashboard loads it in an
  `<img>`, so it has no service function. Pictures live in object storage.
- **Membership.** A project the signed-in user does not belong to answers `404`
  `{"detail": "Project not found"}`, the same as a project that does not exist. A session
  of another project answers `404` `{"detail": "Session not found"}`.
- **Roles.** A project has one **owner**, the user who created it, plus **admins** and
  **members**. The owner changes the settings and roles, removes anyone else, and deletes
  the project; it cannot leave or be removed. Admins invite members and remove members.
  Admins and members can leave. A role the user lacks answers `403`.
- **Writes** (`POST`, `PUT`, `DELETE`) must send the CSRF token in `X-BL-CSRF`. The
  dashboard's HTTP client copies it from the `bl_csrf` cookie. Without it: `403`.
- **Methods.** `GET`, `POST`, `PUT`, `DELETE` only. A `PUT` that changes part of a
  record says so below.
- **Errors the dashboard tells apart** are `{"errorCode": "...", "message": "..."}`.
  The dashboard shows `message`. Invalid request bodies answer `422` in FastAPI's
  own shape.
- **People are named by username.** `created_by`, `reviewer`, `author.username` and
  `mentioned_usernames` are usernames: lower-case, 3 to 32 of `[a-z0-9_-]`, fixed once
  chosen. Mentions are stored as user ids on the server.
- **Ids.** Session ids are the recorder's: 8 to 64 of `[A-Za-z0-9_-]`. Note, reply,
  inbox item and Saved Filter ids are 36 hexadecimal characters.
- **Times** are ISO 8601 in UTC with milliseconds and a trailing `Z`
  (`2026-11-13T09:48:40.123Z`). Session `started_at` has no milliseconds.
- **Responses are plain JSON.** There is no envelope: the HTTP client resolves with the
  body itself.

## Decisions the dashboard left open

Decided on 13 November 2026. Each can change without touching the dashboard's code,
only the queries on the server.

| Question | Decision | Why |
| --- | --- | --- |
| Who sees a note? | Every member of the project | Notes are how a team discusses a session. A note with no mention is labelled "Your note" in Mentions & Notes, not "Private note" |
| Bookmarks | Per member | Nobody's bookmark changes another member's list |
| Saved Filters | Per member, 50 each per project | The sidebar shows no owner, so a shared list would let anyone delete anyone's filter |
| Entered sessions | Per member | "Seen" is about one person |
| Review record | One per session, shared | A session has one reviewer and one status |
| Who edits a note or reply? | Its author only | Owners and admins moderate by removing members, not by editing others' words |

## Sign-in and projects

| Service function | Request | Answers |
| --- | --- | --- |
| `getMe` | `GET /me` | `Me` |
| `signIn` | `POST /auth/login` `{username, password}` (username or email) | `Me`; `401 INVALID_CREDENTIALS`; `429 RATE_LIMITED` |
| `register` | `POST /auth/register` `{username, email, display_name, password}` | `201 Me`; `409 USERNAME_TAKEN` or `EMAIL_TAKEN`; `429` |
| `signOut` | `POST /auth/logout` | `204` |
| `getInvitation` | `GET /auth/invitations/{token}` (no sign-in) | `{project_name, role, invited_by, invited_by_avatar_url}` (`role`: `"admin"` or `"member"`; `invited_by`: the inviter's display name, or `null` once that account is gone; `invited_by_avatar_url`: their picture, or `null`); `404 INVITATION_INVALID` |
| `acceptInvitation` | `POST /auth/invitations/{token}/accept` | `{project: ProjectRef}`; `404 INVITATION_INVALID` |
| `createInvitation` | `POST …/invitations` `{role}` (`"admin"` or `"member"`; the owner, or an admin inviting a member) | `201 {token, role, project, expires_at}`; `403 ADMIN_REQUIRED` (a member) or `OWNER_REQUIRED` (an admin inviting an admin) |
| `createProject` | `POST /projects` `{name, site_url}` (name of 3+ characters; the API makes the slug from it, numbered when taken: `shop-2`) | `201 Project`; `422 SLUG_INVALID` (no 3 letters or digits in the name); `409 SLUG_TAKEN` only when two requests race |
| `getProject` | `GET …` | `Project` |
| `updateProject` | `PUT …` `{name, site_url, allowed_origins, retention_days}` (the owner; all four) | `Project`; `403 OWNER_REQUIRED` |
| `deleteProject` | `DELETE …` `{name}` (the owner; the project's name, typed to confirm) | `204`, with its sessions, recordings, notes, reviews, Saved Filters and invitations; `422 PROJECT_NAME_MISMATCH`; `403 OWNER_REQUIRED` |
| `rotateIngestKey` | `POST …/ingest-key` (the owner) | `Project` with a new `ingest_key`; `403 OWNER_REQUIRED` |
| `listProjectMembers`, `listReviewUsers` | `GET …/users` | `{total, items: [User]}` |
| `setProjectMemberRole` | `PUT …/users/{username}` `{role}` (`"admin"` or `"member"`; the owner) | `User`; `404 MEMBER_NOT_FOUND`; `409 OWNER_ROLE_FIXED`; `403 OWNER_REQUIRED` |
| `removeProjectMember` | `DELETE …/users/{username}` (the owner removes anyone else, admins remove members; your own username leaves) | `204`; `404 MEMBER_NOT_FOUND`; `403 ADMIN_REQUIRED`, `OWNER_REQUIRED` (an admin removing an admin) or `OWNER_CANNOT_BE_REMOVED`; `409 OWNER_CANNOT_LEAVE` |

```
Me         { user: {username, display_name, email, avatar_url}, projects: [ProjectRef], csrf_token }
ProjectRef { id, slug, name, role }                      role: "owner" | "admin" | "member"
Project    { id, name, slug, site_url, ingest_key, allowed_origins, retention_days,
             recorder_url, api_url, snippet }
User       { username, display_name, email, avatar_url, role }
```

`listReviewUsers` maps each `User` to `{name, username, email, avatar}` for the mention
picker and reviewer menus; `listProjectMembers` maps it to
`{username, displayName, email, avatarUrl, role}` for the Members page.

## Sessions

| Service function | Request | Answers |
| --- | --- | --- |
| `listSessions` | `GET …/sessions?limit&offset&q&status&site_path&username&min_events&date_from&date_to&source&sort` (`limit` up to 1000) | `{total, sessions: [SessionRow]}` |
| `getReplay` | `GET …/sessions/{session_id}/replay` | `{session_id, event_count, raw_event_count, meta, events}`; `413 BEHAVIORLENS_REPLAY_TOO_LARGE` |
| `setSessionEntered` | `PUT …/sessions/{session_id}/entered` `{entered: true}` | `{session_id, entered}` |
| `listEnteredSessions` | `GET …/entered-sessions` | `{total, items: [{session_id}]}` |
| `getSessionMetadata` | `GET …/sessions/{session_id}/metadata` | `{session_id, bookmarked}` |
| `setSessionBookmark` | `PUT …/sessions/{session_id}/metadata` `{bookmarked}` | `{session_id, bookmarked}` |

`event_count` is the Activity Log count; `raw_event_count` is the rrweb event count.

## Notes and replies

| Service function | Request | Answers |
| --- | --- | --- |
| `listSessionNotes` | `GET …/sessions/{session_id}/notes` | `[Note]`, newest first |
| `createSessionNote` | `POST …/sessions/{session_id}/notes` `{text, replay_time_ms}` | `201 Note`; `400 NOTE_EMPTY` (no text) |
| `replaceSessionNote` | `PUT …/sessions/{session_id}/notes/{note_id}` `{text}` | `Note`; `400 NOTE_EMPTY`; `403 NOT_AUTHOR`; `404 NOTE_NOT_FOUND` |
| `deleteSessionNote` | `DELETE …/sessions/{session_id}/notes/{note_id}` | `204`; `403`; `404`. Deletes the thread and its inbox rows |
| `listNoteReplies` | `GET …/notes/{note_id}/replies` | `{total, items: [Reply]}`, oldest first |
| `createNoteReply` | `POST …/notes/{note_id}/replies` `{text, reply_to_id?, origin_inbox_item_id?}` | `201 Reply`; `400 REPLY_EMPTY` (no text); `404 REPLY_NOT_FOUND` (the reply answered is gone) |
| `replaceNoteReply` | `PUT …/notes/{note_id}/replies/{reply_id}` `{text}` | `Reply`; `400 REPLY_EMPTY`; `403`; `404` |
| `deleteNoteReply` | `DELETE …/notes/{note_id}/replies/{reply_id}` | `204`; `403`; `404` |

```
Note  { id, session_id, text, replay_time_ms, created_by, created_at, updated_at, reply_count }
Reply { id, note_id, text, created_by, created_at, updated_at, reply_to_id,
        reply_to: null | {id, created_by, text, deleted}, origin_inbox_item_id }
```

- Text is trimmed, at most 5000 characters, with no U+0000. A note's `updated_at`
  changes only when its text is edited.
- A deleted reply leaves the thread, but replies to it keep `reply_to` with
  `deleted: true` and empty `text`.
- `@username` names a member of the project. It must not be part of a longer word or an
  email address. Naming yourself, a non-member, or the same person twice adds nothing.
  Editing a text moves its mentions: people newly named get an inbox row, people no
  longer named lose theirs.

## Mentions & Notes

Each member has their own list. A row is one note or reply, and why that member sees it.

| Service function | Request | Answers |
| --- | --- | --- |
| `listMentionsAndNotes` | `GET …/mentions-and-notes?view&q&flagged&limit&offset` | `{total, unread_count, items: [InboxItem]}`, newest first |
| `setMentionsAndNotesRead` | `PUT …/mentions-and-notes/{item_id}/read` `{read}` | `{id, read, flagged}`; `404 INBOX_ITEM_NOT_FOUND` |
| `setMentionsAndNotesFlagged` | `PUT …/mentions-and-notes/{item_id}/flag` `{flagged}` | `{id, read, flagged}`; `404` |

```
InboxItem { id, category, session_id, note_id, reply_id, author: {username, display_name},
            mentioned_usernames, text, replay_time_ms,
            created_at, updated_at, occurred_at, read, flagged }
```

| `category` | The member sees the row because | Starts |
| --- | --- | --- |
| `mention` | someone named them in the note or reply | unread |
| `thread` | someone replied in a thread they are part of (they wrote the note or an earlier reply) without naming them | unread |
| `my_note` | they wrote the note or reply | read |

- `view`: `all` (default), `unread` (unread `mention` and `thread` rows), `notes`
  (`my_note` rows). `flagged=true` keeps flagged rows. `q` matches the text and the
  author's username or name, ignoring case.
- `total` counts the filtered rows. `unread_count` counts unread `mention` and `thread`
  rows in the whole list, whatever the filters.
- For a reply row, `text`, `author` and the timestamps are the reply's, and
  `replay_time_ms` is the note's.
- Another member's row answers `404`.

## Reviews

| Service function | Request | Answers |
| --- | --- | --- |
| `getSessionReview` | `GET …/reviews/{session_id}` | `Review`; `404 REVIEW_NOT_FOUND` means "unreviewed" |
| `createSessionReview` | `POST …/reviews` `{session_id, review_status?, priority?, reviewer?}` | `201 Review`; `409 REVIEW_EXISTS` |
| `updateSessionReview` | `PUT …/reviews/{session_id}` with any of `review_status`, `priority`, `reviewer` | `Review`; `404`. Only the fields sent change |
| `listSessionReviews` | `GET …/reviews?review_status&assigned_to_me&limit&offset` | `{total, items: [Review]}` |

```
Review { session_id, review_status, priority, reviewer, created_by, created_at, updated_by, updated_at }
```

- `review_status`: `in_review` (default) or `resolved`. `priority`: `low`, `medium`
  (default), `high`, `critical`. `reviewer`: a member's username, or `null`.
- An unknown status or priority, or a reviewer who is not a member, answers
  `400 INVALID_VALUE` and changes nothing.
- `review_status` in the list is comma-separated. `assigned_to_me=true` keeps the
  caller's reviews; `false` keeps everyone else's and unassigned ones.

## Saved Filters

| Service function | Request | Answers |
| --- | --- | --- |
| `listSavedFilters` | `GET …/saved-filters` | `{total, limit, items: [SavedFilter]}`, newest first |
| `createSavedFilter` | `POST …/saved-filters` `{name, filters}` | `201 SavedFilter`; `409 SAVED_FILTER_LIMIT` |
| `deleteSavedFilter` | `DELETE …/saved-filters/{id}` | `204`; `404` |

```
SavedFilter { id, name, filters, created_at, updated_at }
```

`name` is trimmed, 1 to 100 characters. `filters` is the dashboard's filter object,
stored as sent (at most 8 KB); the dashboard normalizes it when reading it back.

## AI Summary

Generation arrives in Phase 5. Until then the routes exist and say so.

| Service function | Request | Answers |
| --- | --- | --- |
| `getSessionAiSummary` | `GET …/sessions/{session_id}/ai-summary` | `{available: false, message}` |
| `createSessionAiSummary`, `regenerateSessionAiSummary` | `POST`, `PUT` the same path | `503 AI_SUMMARY_UNAVAILABLE` |

The card shows "AI Summary Is Not Available Yet" and no Generate button.

## Not in the contract

Removed from the service layer because nothing called them: `getSessionStats`,
`getSavedFilter`, `getSessionInsights`, `getSessionInsightSummary`,
`normalizeSessionInsightSummary`, `reconcileMentionsAndNotes`, `restoreNoteReply` and
`bulkUpdateSessionReviews`. `GET …/sessions/stats` still exists on the API; the dashboard
computes its metrics from the full session catalog instead.
