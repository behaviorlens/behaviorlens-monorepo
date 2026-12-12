import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import InboxItem, NoteMention, NoteReply
from app.saved_filters_api import SAVED_FILTER_LIMIT
from tests.conftest import OTHER_PROJECT_KEY, PROJECT_KEY, Harness

SESSION = "0123456789abcdef0123456789abcdef0123"
SECOND_SESSION = "1123456789abcdef0123456789abcdef0123"
OTHER_SESSION = "9123456789abcdef0123456789abcdef0123"
BASE = "/api/v1/projects/shop"
NOTES = f"{BASE}/sessions/{SESSION}/notes"
INBOX = f"{BASE}/mentions-and-notes"
ID = re.compile(r"^[0-9a-f]{36}$")
TIME = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")


def _record(harness: Harness, session_id: str = SESSION, key: str = PROJECT_KEY) -> None:
    response = harness.anonymous().post(
        f"/ingest/v1/sessions/{session_id}/events",
        json={"seq": 0, "events": [{"type": 4, "timestamp": 1_800_000_000_000, "data": {}}]},
        headers={"X-BL-Project-Key": key},
    )
    assert response.status_code == 202


@pytest.fixture
def team(harness: Harness) -> dict[str, TestClient]:
    """A recorded session in "shop", and three of its members."""
    _record(harness)
    return {
        "reviewer": harness.client,
        "bob": harness.signed_in("bob", "shop"),
        "carol": harness.signed_in("carol", "shop"),
    }


def _note(client: TestClient, text: str = "Checkout stalls", **fields) -> dict:
    response = client.post(NOTES, json={"text": text, "replay_time_ms": 42_000, **fields})
    assert response.status_code == 201, response.text
    return response.json()


def _reply(client: TestClient, note_id: str, text: str, **fields) -> dict:
    response = client.post(f"{BASE}/notes/{note_id}/replies", json={"text": text, **fields})
    assert response.status_code == 201, response.text
    return response.json()


def _inbox(client: TestClient, **params) -> dict:
    response = client.get(INBOX, params=params)
    assert response.status_code == 200, response.text
    return response.json()


# Notes


def test_a_note_is_stored_with_its_moment_and_seen_by_every_member(team) -> None:
    note = _note(
        team["reviewer"],
        "  Checkout stalls here  ",
        tags=["important", "bug"],
        replay_time_ms=42_000,
    )
    assert ID.match(note["id"])
    assert TIME.match(note["created_at"]) and note["updated_at"] == note["created_at"]
    assert note == {
        "id": note["id"],
        "session_id": SESSION,
        "text": "Checkout stalls here",
        # In the dashboard's own order, whatever order they were sent in.
        "tags": ["bug", "important"],
        "replay_time_ms": 42_000,
        "created_by": "reviewer",
        "created_at": note["created_at"],
        "updated_at": note["created_at"],
        "reply_count": 0,
    }
    assert team["bob"].get(NOTES).json() == [note]


def test_notes_are_listed_newest_first_with_their_reply_counts(team) -> None:
    first = _note(team["reviewer"], "first")
    second = _note(team["bob"], "second")
    _reply(team["bob"], first["id"], "one")
    removed = _reply(team["bob"], first["id"], "two")
    assert (
        team["bob"].delete(f"{BASE}/notes/{first['id']}/replies/{removed['id']}").status_code == 204
    )
    listed = team["carol"].get(NOTES).json()
    assert [(note["id"], note["reply_count"]) for note in listed] == [
        (second["id"], 0),
        (first["id"], 1),
    ]


@pytest.mark.parametrize(
    ("body", "status"),
    [
        ({"text": "  ", "replay_time_ms": 0}, 400),
        ({"text": "x", "replay_time_ms": -1}, 422),
        ({"text": "x"}, 422),
        ({"text": "x" * 5001, "replay_time_ms": 0}, 422),
        ({"text": "nul\0", "replay_time_ms": 0}, 422),
        ({"text": "x", "tags": ["not-a-tag"], "replay_time_ms": 0}, 422),
    ],
)
def test_note_validation(team, body: dict, status: int) -> None:
    assert team["reviewer"].post(NOTES, json=body).status_code == status
    assert team["reviewer"].get(NOTES).json() == []


def test_a_tag_alone_is_a_note(team) -> None:
    note = _note(team["reviewer"], "", tags=["rage-click"])
    assert note["text"] == "" and note["tags"] == ["rage-click"]
    # Its text can change but not to nothing, since the tags stay.
    updated = team["reviewer"].put(f"{NOTES}/{note['id']}", json={"text": ""})
    assert updated.status_code == 200


def test_only_the_author_edits_or_deletes_a_note(team) -> None:
    note = _note(team["reviewer"])
    url = f"{NOTES}/{note['id']}"
    for response in (team["bob"].put(url, json={"text": "mine now"}), team["bob"].delete(url)):
        assert response.status_code == 403
        assert response.json()["errorCode"] == "NOT_AUTHOR"
    edited = team["reviewer"].put(url, json={"text": "Checkout stalls at payment"})
    assert edited.status_code == 200
    assert edited.json()["text"] == "Checkout stalls at payment"
    assert edited.json()["updated_at"] >= note["created_at"]
    assert edited.json()["created_at"] == note["created_at"]
    assert team["reviewer"].delete(url).status_code == 204
    missing = team["reviewer"].put(url, json={"text": "gone"})
    assert missing.status_code == 404
    assert missing.json()["message"] == "This note no longer exists."


def test_deleting_a_note_removes_its_thread_and_inbox_rows(harness: Harness, team) -> None:
    note = _note(team["reviewer"], "@bob look")
    _reply(team["bob"], note["id"], "@reviewer seen")
    assert _inbox(team["bob"])["total"] == 2
    assert team["reviewer"].delete(f"{NOTES}/{note['id']}").status_code == 204
    assert _inbox(team["bob"])["total"] == 0
    assert _inbox(team["reviewer"])["total"] == 0
    with harness.make_session() as db:
        assert db.scalars(select(NoteReply)).all() == []
        assert db.scalars(select(NoteMention)).all() == []
        assert db.scalars(select(InboxItem)).all() == []


def test_a_note_belongs_to_its_session_and_project(harness: Harness, team) -> None:
    _record(harness, SECOND_SESSION)
    _record(harness, OTHER_SESSION, OTHER_PROJECT_KEY)
    note = _note(team["reviewer"])
    # Not under another session of the same project...
    wrong_session = f"{BASE}/sessions/{SECOND_SESSION}/notes/{note['id']}"
    assert team["reviewer"].put(wrong_session, json={"text": "x"}).status_code == 404
    assert team["reviewer"].delete(wrong_session).status_code == 404
    # ...not on a session of another project...
    assert team["reviewer"].get(f"{BASE}/sessions/{OTHER_SESSION}/notes").status_code == 404
    assert (
        team["reviewer"]
        .post(f"{BASE}/sessions/{OTHER_SESSION}/notes", json={"text": "x", "replay_time_ms": 0})
        .status_code
        == 404
    )
    # ...and a member of another project cannot reach it by id through their own project.
    outsider = harness.signed_in("outsider", "other")
    other = "/api/v1/projects/other"
    for response in (
        outsider.get(f"{other}/notes/{note['id']}/replies"),
        outsider.post(f"{other}/notes/{note['id']}/replies", json={"text": "hi"}),
        outsider.put(f"{other}/sessions/{OTHER_SESSION}/notes/{note['id']}", json={"text": "x"}),
        outsider.delete(f"{other}/sessions/{OTHER_SESSION}/notes/{note['id']}"),
    ):
        assert response.status_code == 404, response.text
    assert team["reviewer"].get(NOTES).json()[0]["text"] == "Checkout stalls"


# Replies


def test_replies_nest_and_a_deleted_reply_leaves_its_place(team) -> None:
    note = _note(team["reviewer"])
    replies = f"{BASE}/notes/{note['id']}/replies"
    first = _reply(team["bob"], note["id"], "@reviewer I see it too")
    assert ID.match(first["id"]) and TIME.match(first["created_at"])
    assert first["note_id"] == note["id"]
    assert first["created_by"] == "bob"
    assert first["reply_to_id"] is None and first["reply_to"] is None
    second = _reply(
        team["carol"],
        note["id"],
        "@bob same",
        reply_to_id=first["id"],
        origin_inbox_item_id="a" * 36,
    )
    assert second["reply_to"] == {
        "id": first["id"],
        "created_by": "bob",
        "text": "@reviewer I see it too",
        "deleted": False,
    }
    assert second["origin_inbox_item_id"] == "a" * 36
    listed = team["reviewer"].get(replies).json()
    assert listed["total"] == 2
    assert [item["id"] for item in listed["items"]] == [first["id"], second["id"]]

    assert team["bob"].delete(f"{replies}/{first['id']}").status_code == 204
    listed = team["reviewer"].get(replies).json()
    assert [item["id"] for item in listed["items"]] == [second["id"]]
    assert listed["items"][0]["reply_to"] == {
        "id": first["id"],
        "created_by": "bob",
        "text": "",
        "deleted": True,
    }
    # A deleted reply cannot be edited, deleted again, or replied to.
    assert team["bob"].put(f"{replies}/{first['id']}", json={"text": "x"}).status_code == 404
    assert team["bob"].delete(f"{replies}/{first['id']}").status_code == 404
    refused = team["carol"].post(replies, json={"text": "late", "reply_to_id": first["id"]})
    assert refused.status_code == 404


def test_only_the_author_edits_or_deletes_a_reply(team) -> None:
    note = _note(team["reviewer"])
    reply = _reply(team["bob"], note["id"], "first take")
    url = f"{BASE}/notes/{note['id']}/replies/{reply['id']}"
    assert team["carol"].put(url, json={"text": "x"}).status_code == 403
    assert team["carol"].delete(url).status_code == 403
    edited = team["bob"].put(url, json={"text": "second take"})
    assert edited.status_code == 200 and edited.json()["text"] == "second take"
    assert team["bob"].put(url, json={"text": "   "}).status_code == 400
    # A reply id under the wrong note is not found.
    other_note = _note(team["reviewer"], "another")
    wrong = f"{BASE}/notes/{other_note['id']}/replies/{reply['id']}"
    assert team["bob"].put(wrong, json={"text": "x"}).status_code == 404
    assert (
        team["bob"]
        .post(
            f"{BASE}/notes/{other_note['id']}/replies",
            json={"text": "x", "reply_to_id": reply["id"]},
        )
        .status_code
        == 404
    )


# Mentions and the inbox


def test_a_mention_reaches_the_mentioned_member_as_unread(team) -> None:
    note = _note(team["reviewer"], "@bob the button does nothing", tags=["bug"])
    inbox = _inbox(team["bob"])
    assert inbox["total"] == 1 and inbox["unread_count"] == 1
    item = inbox["items"][0]
    assert ID.match(item["id"]) and TIME.match(item["occurred_at"])
    assert item == {
        "id": item["id"],
        "category": "mention",
        "session_id": SESSION,
        "note_id": note["id"],
        "reply_id": None,
        "author": {"username": "reviewer", "display_name": "Reviewer"},
        "mentioned_usernames": ["bob"],
        "text": "@bob the button does nothing",
        "tags": ["bug"],
        "replay_time_ms": 42_000,
        "created_at": note["created_at"],
        "updated_at": note["updated_at"],
        "occurred_at": note["created_at"],
        "read": False,
        "flagged": False,
    }
    # The author sees it among their own notes, already read.
    own = _inbox(team["reviewer"])
    assert own["unread_count"] == 0
    assert [(row["category"], row["read"]) for row in own["items"]] == [("my_note", True)]
    assert own["items"][0]["mentioned_usernames"] == ["bob"]
    # Nobody else gets a row.
    assert _inbox(team["carol"])["total"] == 0


@pytest.mark.parametrize(
    ("text", "mentioned"),
    [
        ("@BOB and @carol, look", ["bob", "carol"]),
        ("(@bob) see @carol.", ["bob", "carol"]),
        ("@bob @bob @bob", ["bob"]),
        ("mail bob@example.test or x@bob", []),
        ("@bobby and @nobody are not members", []),
        ("@reviewer talking to myself", []),
        ("@outsider is in another project", []),
        ("@bob- trailing", ["bob"]),
    ],
)
def test_only_project_members_named_with_at_are_mentioned(
    harness: Harness, team, text: str, mentioned: list[str]
) -> None:
    harness.signed_in("outsider", "other")
    _note(team["reviewer"], text)
    assert _inbox(team["reviewer"])["items"][0]["mentioned_usernames"] == mentioned
    for name in ("bob", "carol"):
        assert _inbox(team[name])["total"] == (1 if name in mentioned else 0)


def test_editing_a_note_moves_its_mentions(team) -> None:
    note = _note(team["reviewer"], "@bob look")
    bob_item = _inbox(team["bob"])["items"][0]["id"]
    edited = team["reviewer"].put(f"{NOTES}/{note['id']}", json={"text": "@carol look instead"})
    assert edited.status_code == 200
    assert _inbox(team["bob"])["total"] == 0
    carol = _inbox(team["carol"])
    assert carol["unread_count"] == 1
    assert carol["items"][0]["text"] == "@carol look instead"
    assert carol["items"][0]["mentioned_usernames"] == ["carol"]
    # The row bob had is gone, not handed to carol.
    assert carol["items"][0]["id"] != bob_item
    assert team["bob"].put(f"{INBOX}/{bob_item}/read", json={"read": True}).status_code == 404
    # Saving the same text again changes nothing.
    team["reviewer"].put(f"{NOTES}/{note['id']}", json={"text": "@carol look instead"})
    assert _inbox(team["carol"])["total"] == 1


def test_a_reply_notifies_the_thread_once_each(team) -> None:
    note = _note(team["reviewer"], "Checkout stalls")
    first = _reply(team["bob"], note["id"], "I can reproduce it")
    # The note's author hears about a reply they were not named in: a thread update.
    reviewer_rows = _inbox(team["reviewer"])["items"]
    assert [(row["category"], row["reply_id"], row["read"]) for row in reviewer_rows] == [
        ("thread", first["id"], False),
        ("my_note", None, True),
    ]
    assert reviewer_rows[0]["author"]["username"] == "bob"
    assert reviewer_rows[0]["text"] == "I can reproduce it"
    assert reviewer_rows[0]["tags"] == []
    assert reviewer_rows[0]["replay_time_ms"] == 42_000

    # Carol names bob: bob gets a mention, the reviewer a thread update, carol her own row.
    second = _reply(team["carol"], note["id"], "@bob on Safari too", reply_to_id=first["id"])
    bob_rows = _inbox(team["bob"])["items"]
    assert [(row["category"], row["reply_id"]) for row in bob_rows] == [
        ("mention", second["id"]),
        ("my_note", first["id"]),
    ]
    assert [row["category"] for row in _inbox(team["reviewer"])["items"]] == [
        "thread",
        "thread",
        "my_note",
    ]
    assert [row["category"] for row in _inbox(team["carol"])["items"]] == ["my_note"]
    assert _inbox(team["reviewer"])["unread_count"] == 2

    # Deleting a reply takes its rows out of every list.
    assert (
        team["carol"].delete(f"{BASE}/notes/{note['id']}/replies/{second['id']}").status_code == 204
    )
    assert [row["reply_id"] for row in _inbox(team["bob"])["items"]] == [first["id"]]
    assert _inbox(team["reviewer"])["unread_count"] == 1
    assert _inbox(team["carol"])["total"] == 0


def test_editing_a_reply_moves_its_mentions(team) -> None:
    note = _note(team["reviewer"], "Checkout stalls")
    reply = _reply(team["bob"], note["id"], "@carol have you seen this?")
    assert _inbox(team["carol"])["items"][0]["category"] == "mention"
    url = f"{BASE}/notes/{note['id']}/replies/{reply['id']}"
    assert team["bob"].put(url, json={"text": "@reviewer have you seen this?"}).status_code == 200
    assert _inbox(team["carol"])["total"] == 0
    # The reviewer already had a thread update for this reply; it becomes a mention.
    rows = [row for row in _inbox(team["reviewer"])["items"] if row["reply_id"] == reply["id"]]
    assert [row["category"] for row in rows] == ["mention"]


def test_inbox_views_filters_search_and_paging(team) -> None:
    _note(team["reviewer"], "@bob first mention")
    _note(team["carol"], "@bob second mention from carol")
    own = _note(team["bob"], "bob's own note")
    all_rows = _inbox(team["bob"])
    assert all_rows["total"] == 3 and all_rows["unread_count"] == 2
    # Newest first.
    assert [row["text"] for row in all_rows["items"]] == [
        "bob's own note",
        "@bob second mention from carol",
        "@bob first mention",
    ]
    assert [row["category"] for row in _inbox(team["bob"], view="unread")["items"]] == [
        "mention",
        "mention",
    ]
    notes_view = _inbox(team["bob"], view="notes")
    assert [row["note_id"] for row in notes_view["items"]] == [own["id"]]
    # Counts describe the whole list, not the view.
    assert notes_view["total"] == 1 and notes_view["unread_count"] == 2

    assert [row["text"] for row in _inbox(team["bob"], q="CAROL")["items"]] == [
        "@bob second mention from carol"
    ]
    assert _inbox(team["bob"], q="reviewer")["total"] == 1  # matches the author's username
    assert _inbox(team["bob"], q="nothing like this")["total"] == 0

    page = _inbox(team["bob"], limit=1, offset=1)
    assert page["total"] == 3
    assert [row["text"] for row in page["items"]] == ["@bob second mention from carol"]
    assert team["bob"].get(INBOX, params={"view": "everything"}).status_code == 422


def test_read_and_flag_are_each_members_own(team) -> None:
    _note(team["reviewer"], "@bob @carol look")
    bob_item = _inbox(team["bob"])["items"][0]["id"]
    carol_item = _inbox(team["carol"])["items"][0]["id"]
    assert bob_item != carol_item

    read = team["bob"].put(f"{INBOX}/{bob_item}/read", json={"read": True})
    assert read.json() == {"id": bob_item, "read": True, "flagged": False}
    assert _inbox(team["bob"])["unread_count"] == 0
    assert _inbox(team["bob"], view="unread")["total"] == 0
    assert _inbox(team["carol"])["unread_count"] == 1

    flagged = team["bob"].put(f"{INBOX}/{bob_item}/flag", json={"flagged": True})
    assert flagged.json() == {"id": bob_item, "read": True, "flagged": True}
    assert [row["id"] for row in _inbox(team["bob"], flagged=True)["items"]] == [bob_item]
    assert _inbox(team["carol"], flagged=True)["total"] == 0

    team["bob"].put(f"{INBOX}/{bob_item}/read", json={"read": False})
    assert _inbox(team["bob"])["unread_count"] == 1

    # Someone else's row is not found, and stays as it was.
    for path, body in (
        (f"{INBOX}/{carol_item}/read", {"read": True}),
        (f"{INBOX}/{carol_item}/flag", {"flagged": True}),
    ):
        refused = team["bob"].put(path, json=body)
        assert refused.status_code == 404
        assert refused.json()["errorCode"] == "INBOX_ITEM_NOT_FOUND"
    carol_row = _inbox(team["carol"])["items"][0]
    assert carol_row["read"] is False and carol_row["flagged"] is False


# Reviews


def test_review_record_lifecycle(team) -> None:
    url = f"{BASE}/reviews/{SESSION}"
    missing = team["reviewer"].get(url)
    assert missing.status_code == 404
    assert missing.json()["errorCode"] == "REVIEW_NOT_FOUND"

    created = team["reviewer"].post(f"{BASE}/reviews", json={"session_id": SESSION})
    assert created.status_code == 201
    record = created.json()
    assert TIME.match(record["created_at"])
    assert record == {
        "session_id": SESSION,
        "review_status": "in_review",
        "priority": "medium",
        "reviewer": None,
        "created_by": "reviewer",
        "created_at": record["created_at"],
        "updated_by": "reviewer",
        "updated_at": record["created_at"],
    }
    again = team["bob"].post(f"{BASE}/reviews", json={"session_id": SESSION})
    assert again.status_code == 409
    assert team["bob"].get(url).json() == record

    # Only the fields that are sent change.
    assigned = team["bob"].put(url, json={"reviewer": "Carol"}).json()
    assert assigned["reviewer"] == "carol"
    assert assigned["priority"] == "medium" and assigned["review_status"] == "in_review"
    assert assigned["updated_by"] == "bob" and assigned["created_by"] == "reviewer"
    raised = team["carol"].put(url, json={"priority": "critical"}).json()
    assert raised["priority"] == "critical" and raised["reviewer"] == "carol"
    done = team["carol"].put(url, json={"review_status": "resolved"}).json()
    assert done["review_status"] == "resolved" and done["updated_by"] == "carol"
    cleared = team["reviewer"].put(url, json={"reviewer": None}).json()
    assert cleared["reviewer"] is None and cleared["review_status"] == "resolved"


def test_review_can_be_created_with_values(team) -> None:
    created = team["reviewer"].post(
        f"{BASE}/reviews",
        json={
            "session_id": SESSION,
            "review_status": "in_review",
            "priority": "high",
            "reviewer": "bob",
        },
    )
    assert created.status_code == 201
    assert (created.json()["priority"], created.json()["reviewer"]) == ("high", "bob")


@pytest.mark.parametrize(
    "changes",
    [
        {"review_status": "unreviewed"},
        {"review_status": None},
        {"priority": "urgent"},
        {"reviewer": "nobody"},
        {"reviewer": "outsider"},
    ],
)
def test_review_rejects_invalid_values(harness: Harness, team, changes: dict) -> None:
    harness.signed_in("outsider", "other")
    url = f"{BASE}/reviews/{SESSION}"
    team["reviewer"].post(f"{BASE}/reviews", json={"session_id": SESSION})
    before = team["reviewer"].get(url).json()
    refused = team["reviewer"].put(url, json={"priority": "low", **changes})
    assert refused.status_code == 400
    assert refused.json()["errorCode"] == "INVALID_VALUE"
    # Nothing from a refused request is kept, valid fields included.
    assert team["reviewer"].get(url).json() == before
    create = team["reviewer"].post(
        f"{BASE}/reviews", json={"session_id": SECOND_SESSION, **changes}
    )
    assert create.status_code in (400, 404)


def test_review_needs_a_session_of_this_project(harness: Harness, team) -> None:
    _record(harness, OTHER_SESSION, OTHER_PROJECT_KEY)
    for session_id in (OTHER_SESSION, "missing-session"):
        assert (
            team["reviewer"].post(f"{BASE}/reviews", json={"session_id": session_id}).status_code
            == 404
        )
        assert team["reviewer"].get(f"{BASE}/reviews/{session_id}").status_code == 404
        assert team["reviewer"].put(f"{BASE}/reviews/{session_id}", json={}).status_code == 404
    # A session without a record can be read but not updated.
    assert (
        team["reviewer"].put(f"{BASE}/reviews/{SESSION}", json={"priority": "low"}).status_code
        == 404
    )


def test_review_list_filters(harness: Harness, team) -> None:
    _record(harness, SECOND_SESSION)
    team["reviewer"].post(f"{BASE}/reviews", json={"session_id": SESSION, "reviewer": "bob"})
    team["reviewer"].post(
        f"{BASE}/reviews", json={"session_id": SECOND_SESSION, "review_status": "resolved"}
    )

    def ids(client: TestClient, **params) -> list[str]:
        response = client.get(f"{BASE}/reviews", params=params)
        assert response.status_code == 200, response.text
        assert response.json()["total"] == len(response.json()["items"])
        return sorted(item["session_id"] for item in response.json()["items"])

    assert ids(team["carol"]) == [SESSION, SECOND_SESSION]
    assert ids(team["carol"], review_status="resolved") == [SECOND_SESSION]
    assert ids(team["carol"], review_status="in_review,resolved") == [SESSION, SECOND_SESSION]
    assert ids(team["bob"], assigned_to_me="true") == [SESSION]
    assert ids(team["bob"], assigned_to_me="false") == [SECOND_SESSION]
    assert ids(team["carol"], assigned_to_me="true") == []
    assert ids(team["carol"], assigned_to_me="false") == [SESSION, SECOND_SESSION]
    paged = team["carol"].get(f"{BASE}/reviews", params={"limit": 1, "offset": 1}).json()
    assert paged["total"] == 2 and len(paged["items"]) == 1
    assert team["carol"].get(f"{BASE}/reviews", params={"review_status": "nope"}).status_code == 400


# Metadata, bookmarks, entered sessions


def test_session_tags_are_the_union_of_its_notes_tags(team) -> None:
    url = f"{BASE}/sessions/{SESSION}/metadata"
    assert team["bob"].get(url).json() == {"session_id": SESSION, "tags": [], "bookmarked": False}
    _note(team["reviewer"], "one", tags=["important"])
    mine = _note(team["bob"], "two", tags=["bug", "important"])
    assert team["carol"].get(url).json()["tags"] == ["bug", "important"]
    assert team["bob"].delete(f"{NOTES}/{mine['id']}").status_code == 204
    assert team["carol"].get(url).json()["tags"] == ["important"]


def test_bookmarks_are_each_members_own(team) -> None:
    url = f"{BASE}/sessions/{SESSION}/metadata"
    saved = team["bob"].put(url, json={"bookmarked": True})
    assert saved.status_code == 200
    assert saved.json() == {"session_id": SESSION, "tags": [], "bookmarked": True}
    assert team["bob"].put(url, json={"bookmarked": True}).json()["bookmarked"] is True
    assert team["bob"].get(url).json()["bookmarked"] is True
    assert team["carol"].get(url).json()["bookmarked"] is False
    assert team["bob"].put(url, json={"bookmarked": False}).json()["bookmarked"] is False
    assert team["bob"].put(url, json={}).status_code == 422


def test_entered_sessions_are_each_members_own(harness: Harness, team) -> None:
    _record(harness, SECOND_SESSION)
    listing = f"{BASE}/entered-sessions"
    assert team["bob"].get(listing).json() == {"total": 0, "items": []}
    entered = team["bob"].put(f"{BASE}/sessions/{SESSION}/entered", json={"entered": True})
    assert entered.json() == {"session_id": SESSION, "entered": True}
    team["bob"].put(f"{BASE}/sessions/{SESSION}/entered", json={"entered": True})
    team["bob"].put(f"{BASE}/sessions/{SECOND_SESSION}/entered", json={})
    found = team["bob"].get(listing).json()
    assert found["total"] == 2
    assert sorted(item["session_id"] for item in found["items"]) == [SESSION, SECOND_SESSION]
    assert team["carol"].get(listing).json()["total"] == 0
    assert team["bob"].put(f"{BASE}/sessions/missing/entered", json={}).status_code == 404


# Saved Filters


def test_saved_filter_lifecycle(team) -> None:
    url = f"{BASE}/saved-filters"
    assert team["bob"].get(url).json() == {"total": 0, "limit": SAVED_FILTER_LIMIT, "items": []}
    filters = {"q": "cart", "status": "completed", "tags": ["bug"], "minEvents": 5}
    created = team["bob"].post(url, json={"name": "  Cart problems  ", "filters": filters})
    assert created.status_code == 201
    saved = created.json()
    assert ID.match(saved["id"]) and TIME.match(saved["created_at"])
    assert saved["name"] == "Cart problems" and saved["filters"] == filters
    second = team["bob"].post(url, json={"name": "Everything", "filters": {}}).json()
    # Newest first.
    assert [item["id"] for item in team["bob"].get(url).json()["items"]] == [
        second["id"],
        saved["id"],
    ]

    replaced = team["bob"].put(
        f"{url}/{saved['id']}", json={"name": "Carts", "filters": {"q": "basket"}}
    )
    assert replaced.status_code == 200
    assert replaced.json()["id"] == saved["id"]
    assert (replaced.json()["name"], replaced.json()["filters"]) == ("Carts", {"q": "basket"})
    assert team["bob"].delete(f"{url}/{saved['id']}").status_code == 204
    gone = team["bob"].delete(f"{url}/{saved['id']}")
    assert gone.status_code == 404
    assert gone.json()["message"] == "This Saved Filter no longer exists."
    assert team["bob"].get(url).json()["total"] == 1


def test_saved_filters_are_each_members_own(team) -> None:
    url = f"{BASE}/saved-filters"
    saved = team["bob"].post(url, json={"name": "Mine", "filters": {"q": "x"}}).json()
    assert team["carol"].get(url).json()["total"] == 0
    assert (
        team["carol"].put(f"{url}/{saved['id']}", json={"name": "Hers", "filters": {}}).status_code
        == 404
    )
    assert team["carol"].delete(f"{url}/{saved['id']}").status_code == 404
    assert team["bob"].get(url).json()["items"][0]["name"] == "Mine"


@pytest.mark.parametrize(
    "body",
    [
        {"name": "   ", "filters": {}},
        {"name": "n" * 101, "filters": {}},
        {"name": "ok", "filters": ["not", "an", "object"]},
        {"name": "ok", "filters": {"q": "x" * 9000}},
        {"filters": {}},
    ],
)
def test_saved_filter_validation(team, body: dict) -> None:
    assert team["bob"].post(f"{BASE}/saved-filters", json=body).status_code == 422


def test_saved_filter_limit(team) -> None:
    url = f"{BASE}/saved-filters"
    for number in range(SAVED_FILTER_LIMIT):
        assert (
            team["bob"].post(url, json={"name": f"Filter {number}", "filters": {}}).status_code
            == 201
        )
    refused = team["bob"].post(url, json={"name": "One too many", "filters": {}})
    assert refused.status_code == 409
    assert refused.json()["errorCode"] == "SAVED_FILTER_LIMIT"
    # The limit is per member.
    assert team["carol"].post(url, json={"name": "Hers", "filters": {}}).status_code == 201


# AI Summary and the session list


def test_ai_summary_says_it_is_not_available(team) -> None:
    url = f"{BASE}/sessions/{SESSION}/ai-summary"
    state = team["bob"].get(url)
    assert state.status_code == 200
    assert state.json() == {"available": False, "message": "AI Summary is not available yet."}
    for response in (
        team["bob"].post(url, json={"context": {}}),
        team["bob"].put(url, json={"context": {}}),
    ):
        assert response.status_code == 503
        assert response.json()["errorCode"] == "AI_SUMMARY_UNAVAILABLE"
    assert team["bob"].get(f"{BASE}/sessions/missing/ai-summary").status_code == 404


def test_session_list_serves_a_thousand_rows_at_once(team) -> None:
    listing = team["bob"].get(f"{BASE}/sessions", params={"limit": 1000})
    assert listing.status_code == 200 and listing.json()["total"] == 1
    assert team["bob"].get(f"{BASE}/sessions", params={"limit": 1001}).status_code == 422
