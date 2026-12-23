# BehaviorLens browser test checklist

Every use case to check by hand in a browser: recording, the dashboard, collaboration,
and the agent session from the Phase 2 spike (section 14).

## Before you start

- Start the stack with the demo shop: `docker compose --profile demo up --build`
- Create sessions to test with: `npm run seed:sessions`
- Dashboard: http://localhost:5173/app · Demo shop: http://localhost:5174
- Several cases need a second account: register it through an invitation link (section 2).

### 1. Sign-in, accounts and projects
- [ ] Open `/app` signed out → the Sign in page appears.
- [ ] Wrong password → "Wrong username or password." error, and you stay on the page.
- [ ] Sign in with the username, then again with the email → both work.
- [ ] Many wrong attempts in a row → a rate-limit message.
- [ ] Register a new account → you're signed in and land on project creation (no projects yet).
- [ ] Register with a taken username, then a taken email → specific errors; "Sign in instead" switches pages.
- [ ] New project with a name under 3 characters → refused; with a valid name and site URL → it opens at `/app/p/<slug>`.
- [ ] New project → the address preview under the name (`/app/p/<slug>`) follows what you type.
- [ ] Create a second project with the same name → its address gets a number (`-2`).
- [ ] Project switcher in the top bar → lists your projects; switching does a full page load into the other one.
- [ ] Cross-project isolation:
  - Switching to a second project shows none of the first project's sessions, notes, mentions, reviews, bookmarks, or Saved Filters.
  - Opening a session ID (or shared-moment link) from Project A under Project B's URL (`/app/p/<project-b>/<session-from-a>`) → not found (404), not Project A's replay.
  - `@mention` autocomplete and the Add reviewer picker list only members of the current project.
- [ ] `/app` → opens the last project used in this browser.
- [ ] An address for a project you're not in → "Project not found".
- [ ] Account menu → shows your name, photo and role (Owner, Admin or Member); Sign out returns you to Sign in.
- [ ] After signing out, the Back button and dashboard URLs → still the sign-in page.
- [ ] Multi-tab sign-out: sign out in one tab, then trigger an action (e.g. bookmark or save a note) in another tab → returns cleanly to Sign in.

### 2. Members and invitations
- [ ] Owner: create a Member invitation link, then an Admin one. An Admin gets Member links only, with no role choice.
- [ ] Copy link → the icon becomes a check mark for about 2 seconds.
- [ ] Open the link in a private window → shows the project, role and who invited you, with their photo; the register form opens first.
- [ ] Accept by registering ("Create account and join") → you land in the project with that role, with no second Join press.
- [ ] Accept by signing in to an existing account from the link → same result.
- [ ] Already signed in, open a link → a "Join <project>" button; nothing happens until you press it.
- [ ] Open a used or invalid link → an "invalid invitation" message.
- [ ] As a Member: no invite form, no Remove buttons, only Leave on your own row; Settings read-only.
- [ ] As an Admin: Remove on members' rows only, not on other admins or the owner; Settings read-only.
- [ ] Owner: a role control on each admin and member row → changing it saves; Remove on everyone else.
- [ ] Remove someone (red outline Remove) → dialog, then they disappear from the list.
- [ ] Removed member reloads → they lose access to the project.
- [ ] Admin or member: Leave (Members row or "Leave project" in Settings) → dialog, then you're sent to `/app`.
- [ ] The owner has no Leave anywhere.
- [ ] Owner: "Delete project" in Settings → dialog asking you to type the project's name; a wrong name keeps Delete off; the right name deletes it and sends you to `/app`.

### 3. Project Settings
- [ ] The snippet shows the recorder script, project key and endpoints; Copy snippet → check mark.
- [ ] Copy key → check mark.
- [ ] "Issue a new key" (red outline) → dialog; confirming changes the key, and the snippet updates.
- [ ] After rotating, the demo shop with the old key stops recording; with the new key it records again.
- [ ] Edit name, site URL, allowed origins and retention, then save → kept after reload; the name updates in the header.
- [ ] Remove `http://localhost:5174` from allowed origins and save → demo shop recordings are refused (403); add it back → recording resumes.
- [ ] Bad values (empty name, invalid URL or origin, retention out of range) → inline error, nothing saved.
- [ ] As a Member → read-only, with no Save or Issue key.

### 4. Recording (demo shop on :5174)
- [ ] Browse the shop: search, product, add to cart, checkout, place order → a new session appears in the list within seconds.
- [ ] Inputs are masked in the replay, including the checkout fields; password fields never show text.
- [ ] Elements marked `bl-block` don't show in the replay.
- [ ] Leave the shop idle for more than 10 minutes, then act again → a new session starts.
- [ ] Reload and navigate between pages within 10 minutes → stays one session with several page views.
- [ ] `?defect=<name>` turns a planted defect on, it lasts for the tab, and `?defect=none` clears it; the replay shows the defect.

### 5. Session list (Sessions page)
- [ ] Stats cards (Total, Live, Avg events, Avg duration) → match the filtered list, not just the visible page.
- [ ] Search box → narrows the list; the query is in the URL; a reload keeps it.
- [ ] Filters popover → add conditions for every field:
  - Username, Site Path, Status (Active / Completed / Limit reached), Date Range (Today / 7 / 30 days)
  - Events, Duration (30 s to 30 min), Review Status, Reviewer, Priority
  - Device, Country (also shown next to date before events count and searchable), OS
- [ ] Apply filter → chips appear under Active Filters.
- [ ] Click a chip → the popover opens on that field; ✕ on a chip → that filter is removed.
- [ ] Sort menu → Most Recent / Oldest, Longest / Shortest Duration, Most / Fewest Events, A to Z / Z to A username.
- [ ] "Only Bookmarked Sessions" switch → only bookmarked sessions; a "Bookmarked only" chip appears; its ✕ turns the switch off.
- [ ] Filters that match nothing → the "No session data yet" screen, with chips still visible to remove.
- [ ] Pagination and page size → pages keep matching the stats total.
- [ ] Bookmark icon on a row → toggles, and the change survives a reload.
- [ ] Sessions you've opened → shown as entered or seen.
- [ ] Open a session from a filtered list, then press Back → the same filters, sort and page return.
- [ ] Agent and persona sessions show their label (e.g. "Low curiosity · run 15").

### 6. Saved Filters
- [ ] Filters popover → Save filter → name dialog (Cancel is a navy outline) → it appears in the sidebar under Saved Filters.
- [ ] Click a saved filter → its filters apply and the subtitle reads "Showing only filtered data".
- [ ] Saved filter with no matching sessions → the empty screen, with no pop-up.
- [ ] Delete a saved filter → confirmation dialog (red Delete filter) → removed from the sidebar.
- [ ] Clicking Saved Filters with none saved → nothing happens.
- [ ] Collapsed sidebar → clicking Saved Filters expands the sidebar.
- [ ] Another member doesn't see your saved filters.

### 7. Shell and layout
- [ ] Sidebar collapse arrow → it becomes an icon rail; the state survives a reload.
- [ ] Window narrower than 860px → compact layout: header, then sidebar, then page.
- [ ] Session page header → logo and "BehaviorLens", no project switcher; the logo link goes to the session list.
- [ ] Every sidebar link → the right page, and the active row is highlighted.

### 8. Session Replay
- [ ] Opening a session → loading state, then the replay; Play / Pause works.
- [ ] Clock shows current / total time.
- [ ] Timeline: clicking jumps there; the playhead moves smoothly; inactive stretches are shaded.
- [ ] Activity bars above the timeline → clicking jumps there.
- [ ] Speed menu (1x, 2x, …) → playback speed changes.
- [ ] "Skip inactivity" → idle gaps are skipped; the setting is remembered.
- [ ] Fullscreen button → enters and leaves fullscreen; controls still work.
- [ ] Previous / Next session arrows and "n of N" → move through the list you came from.
- [ ] Back link → returns to the list with its filters.
- [ ] At the end: the "Up next in N seconds" card appears and counts down.
  - Countdown reaches zero → the next session opens.
  - Play next → the next session opens now.
  - Cancel or Esc → the card closes and you stay on this session.
  - Seeking on the timeline, the Activity Log or a note → the card closes.
  - Clicking the dimmed area → the card closes and this session restarts from 0:00.
- [ ] A very large recording → the "replay too large" state, not a crash.
- [ ] Stop the API while on the list or replay → optional parts fail quietly; the list and replay stay usable.

### 9. Activity Log and AI Summary (right rail)
- [ ] The Activity Log lists clicks, inputs (masked), page views, text selection and so on, with times.
- [ ] While playing, clicking an entry jumps there and keeps playing; while paused, it jumps and stays paused.
- [ ] The current entry is highlighted as playback passes it.
- [ ] Event-type filter → only the chosen kinds show.
- [ ] Rail splitter → drag to resize the rail.
- [ ] AI Summary tab → a "not available" state, with no Generate button.
- [ ] The Activity Log count matches the session's event count in the list.

### 10. Review: reviewer, priority, status, bookmark
- [ ] Add reviewer → a 260px box, opening under the button.
  - The Reviewer picker opens under the field with a search box; choosing someone shows their photo and name, centred and left-aligned.
  - Priority dropdown (Low / Medium / High / Critical).
  - Once a reviewer is picked, Status appears below Priority: an In review / Reviewed switch, In review by default.
  - Save → the box closes, with no pop-up.
- [ ] The button becomes a review pill: an "In review" badge (amber dot) or "Reviewed" badge (green check), the reviewer's photo and name, and a chevron; its popover opens under the pill.
- [ ] The list row reads "in review by <name>" (amber) or "reviewed by <name>" (green); the Review Status, Reviewer and Priority filters match.
- [ ] Any member, not only the reviewer, can switch the status and Save; leaving the session never changes it.
- [ ] Bookmark button in the header → toggles and matches the list's bookmark.
- [ ] A second member sees the same review record, but their own bookmarks.

### 11. Notes, replies and sharing
- [ ] Notes & Share → the replay pauses; the popover shows "Start at mm:ss".
- [ ] Empty note → Save is disabled (faded blue); a 5000-character limit and counter.
- [ ] Save a note → you're taken to the Session Notes tab, from both Session Replay and Page Insights.
- [ ] Share this moment:
  - The link field is one clean box.
  - The copy icon darkens on hover with no background, and turns into a check mark when clicked.
  - Clicking the field copies the link too.
  - Opening the link → the replay at that moment.
- [ ] A note mark appears on the timeline at its time; clicking it jumps there.
- [ ] Session Notes rail: notes newest first with time and author.
  - Clicking a note's time → jumps the replay.
  - Edit your own note (Cancel is a navy outline) → saved.
  - Delete → dialog with "Delete note" in red → removed, along with its replies.
- [ ] Another member's note → no Edit or Delete for you.
- [ ] Reply: the composer opens (the Reply icon is 8px from its text) → Reply.
  - An empty reply has the button disabled.
  - Edit your own reply → saved.
  - Delete → dialog → removed.
- [ ] @mention someone in a note or reply → it shows in their Mentions & Notes, unread.
- [ ] With the tab visible, a note added by another member appears within about 30 seconds, without flicker; nothing refreshes over text you're typing.

### 12. Mentions & Notes page
- [ ] Tabs: All, Unread, My Notes.
- [ ] The unread count matches; opening an item marks it read.
- [ ] Search → narrows the list.
- [ ] No match → "No notes or mentions match this view" with Clear all filters.
- [ ] Flag a note → the flag icon turns on; "Only Flagged Notes" switch → only flagged ones, on every tab.
- [ ] Only flagged, tab has notes but none flagged → "No flagged notes yet" with the switch visible.
- [ ] Only flagged, tab completely empty → that tab's own empty screen ("You're all caught up", "No notes from you yet", "No notes yet") with no switch.
- [ ] Wide window → a preview pane opens beside the list; "Go to session" opens the replay at that moment.
- [ ] Preview pane fullscreen button → modal opens with the timeline and playback controls visible and working; closing returns to the note's timestamp.
- [ ] Narrow window → rows link straight to the replay.
- [ ] Replying from the preview → the reply appears in the session thread; replying to a reply, editing, and deleting a reply work cleanly with intact thread connector lines and unclipped focus ring.
- [ ] Tab, search and selected item are in the URL; reload and Back keep them.
- [ ] A new mention arrives within about 30 seconds while the tab is visible.

### 13. Page Insights
- [ ] Page Insights tab → opens paused at the same moment; Play hands back to Session Replay at that time.
- [ ] Page view dropdown → switch between the page views in this recording.
- [ ] Click Maps:
  - Heat glow and numbered hotspot bubbles, with no red box around the element.
  - Selecting a hotspot → the blue "N clicks · %" label sits above it, or below if it's at the top of the page.
  - Interaction Overview lists the clicked elements; "Only Rage Clicks" filters to rage clicks.
  - The rank rail on the right → scrolls to the hotspot.
- [ ] Scroll Maps → scroll-depth colouring; playback controls locked but showing the same time.
- [ ] Inspect Mode:
  - Most Interacted Elements list: no html, body or main row; clicked text marked Not clickable.
  - Click an element on the page → its selector appears.
  - Optimized / Full selector toggle.
  - Copy → check mark.
- [ ] Numbers are only about this recording and page view: no user counts or geography.

### 14. Agent spike (the "Phase 2" report)
- [ ] Run `examples/agent-spike/spike.py --persona neutral --policy scripted` with the stack up → one new persona session.
- [ ] It replays from the search to the order confirmation as one session, labelled with the persona.
- [ ] Its Activity Log, Page Insights and notes all work like a human session.
- [ ] An experiment-2 run (curiosity personas; requires an OpenAI API key and its shop on `:5175`) records through the Node recorder and replays the same way.
