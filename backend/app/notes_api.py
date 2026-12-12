"""Notes on sessions, their reply threads, and each member's Mentions & Notes list.

GET    .../sessions/{session_id}/notes                    the session's notes
POST   .../sessions/{session_id}/notes                    add a note at a replay moment
PUT    .../sessions/{session_id}/notes/{note_id}          edit your note's text
DELETE .../sessions/{session_id}/notes/{note_id}          delete your note and its thread
GET    .../notes/{note_id}/replies                        the note's replies
POST   .../notes/{note_id}/replies                        reply to the note or to a reply
PUT    .../notes/{note_id}/replies/{reply_id}             edit your reply
DELETE .../notes/{note_id}/replies/{reply_id}             delete your reply
GET    .../mentions-and-notes                             your list: mentions, threads, own notes
PUT    .../mentions-and-notes/{item_id}/read              mark one row read or unread
PUT    .../mentions-and-notes/{item_id}/flag              flag or unflag one row

(All under /api/v1/projects/{project_ref}.)

Every member of the project sees every note. People are named by username: `@username`
in a note or reply mentions that member, if they belong to the project. Mentions are
stored as user ids and reach the mentioned member's list as an unread row.
"""

import re
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.auth import AuthError, CurrentUser, Db, MemberProject
from app.collab import (
    ProjectSession,
    iso,
    members_by_username,
    new_id,
    now,
    username_of,
    users_by_id,
)
from app.models import InboxItem, Note, NoteMention, NoteReply, Project, User

router = APIRouter(prefix="/api/v1/projects/{project_ref}", tags=["notes"])

# The dashboard's fixed tag vocabulary, in its display order.
SESSION_TAGS = ["bug", "ux-issue", "rage-click", "follow-up", "important", "false-positive"]
MAX_TEXT_LENGTH = 5000
# `@username`, not part of an email address or a longer word.
MENTION = re.compile(r"(?<![A-Za-z0-9_.@-])@([A-Za-z0-9_-]{3,32})")

InboxView = Literal["all", "unread", "notes"]


def _clean_text(value: str) -> str:
    if "\0" in value:
        raise ValueError("Text must not contain U+0000.")
    value = value.strip()
    if len(value) > MAX_TEXT_LENGTH:
        raise ValueError(f"Text can contain at most {MAX_TEXT_LENGTH} characters.")
    return value


class NoteCreate(BaseModel):
    text: str = ""
    tags: list[str] = Field(default_factory=list, max_length=20)
    replay_time_ms: int = Field(ge=0, le=86_400_000)

    _text = field_validator("text")(_clean_text)

    @field_validator("tags")
    @classmethod
    def _tags(cls, values: list[str]) -> list[str]:
        unknown = [value for value in values if value not in SESSION_TAGS]
        if unknown:
            raise ValueError(f"Unknown tag: {unknown[0]}")
        return [tag for tag in SESSION_TAGS if tag in values]


class TextBody(BaseModel):
    text: str

    _text = field_validator("text")(_clean_text)


class ReplyCreate(TextBody):
    reply_to_id: str | None = Field(default=None, max_length=36)
    origin_inbox_item_id: str | None = Field(default=None, max_length=36)


class NoteOut(BaseModel):
    id: str
    session_id: str
    text: str
    tags: list[str]
    replay_time_ms: int
    created_by: str
    created_at: str
    updated_at: str
    reply_count: int


class ReplyParent(BaseModel):
    id: str
    created_by: str
    text: str
    deleted: bool


class ReplyOut(BaseModel):
    id: str
    note_id: str
    text: str
    created_by: str
    created_at: str
    updated_at: str
    reply_to_id: str | None
    reply_to: ReplyParent | None
    origin_inbox_item_id: str | None


class ReplyList(BaseModel):
    total: int
    items: list[ReplyOut]


class InboxAuthor(BaseModel):
    username: str
    display_name: str


class InboxItemOut(BaseModel):
    id: str
    # mention | thread | my_note
    category: str
    session_id: str
    note_id: str
    reply_id: str | None
    author: InboxAuthor
    mentioned_usernames: list[str]
    text: str
    tags: list[str]
    replay_time_ms: int
    created_at: str
    updated_at: str
    occurred_at: str
    read: bool
    flagged: bool


class InboxList(BaseModel):
    total: int
    # Unread mentions and thread updates in the whole list, whatever the filters.
    unread_count: int
    items: list[InboxItemOut]


class ReadBody(BaseModel):
    read: bool


class FlagBody(BaseModel):
    flagged: bool


class InboxState(BaseModel):
    id: str
    read: bool
    flagged: bool


# Lookups


def _note_in_project(db: Session, project: Project, note_id: str) -> Note:
    note = db.get(Note, note_id)
    if note is None or note.project_id != project.id:
        raise AuthError(404, "NOTE_NOT_FOUND", "This note no longer exists.")
    return note


def _own(row: Note | NoteReply, user: User, what: str) -> None:
    if row.author_id != user.id:
        raise AuthError(403, "NOT_AUTHOR", f"Only the {what}'s author can change it.")


def _reply_in_note(db: Session, note: Note, reply_id: str) -> NoteReply:
    reply = db.get(NoteReply, reply_id)
    if reply is None or reply.note_id != note.id or reply.deleted_at is not None:
        raise AuthError(404, "REPLY_NOT_FOUND", "This reply no longer exists.")
    return reply


# Mentions and the inbox


def _mentioned(text: str, members: dict[str, User], author: User) -> dict[uuid.UUID, User]:
    """The project members a text names with @username, without the author."""
    found: dict[uuid.UUID, User] = {}
    for token in MENTION.findall(text):
        # "@ada-" and "@ada_" at the end of a word still mean ada.
        for name in (token.lower(), token.lower().rstrip("-_")):
            user = members.get(name)
            if user is not None:
                if user.id != author.id:
                    found[user.id] = user
                break
    return found


def _add_item(
    db: Session, note: Note, reply: NoteReply | None, user_id: uuid.UUID, category: str
) -> None:
    db.add(
        InboxItem(
            id=new_id(),
            project_id=note.project_id,
            user_id=user_id,
            note_id=note.id,
            reply_id=reply.id if reply else None,
            category=category,
            # What you wrote yourself has nothing for you to read.
            read=category == "my_note",
            flagged=False,
            occurred_at=reply.created_at if reply else note.created_at,
        )
    )


def _items_for(db: Session, note: Note, reply: NoteReply | None) -> list[InboxItem]:
    query = select(InboxItem).where(InboxItem.note_id == note.id)
    query = query.where(InboxItem.reply_id == reply.id if reply else InboxItem.reply_id.is_(None))
    return list(db.scalars(query))


def _sync_mentions(
    db: Session, project: Project, note: Note, reply: NoteReply | None, author: User
) -> set[uuid.UUID]:
    """Makes the stored mentions and the mentioned members' inbox rows match the text."""
    text = reply.text if reply else note.text
    wanted = _mentioned(text, members_by_username(db, project), author)
    query = select(NoteMention).where(NoteMention.note_id == note.id)
    query = query.where(
        NoteMention.reply_id == reply.id if reply else NoteMention.reply_id.is_(None)
    )
    stored = {mention.user_id: mention for mention in db.scalars(query)}
    items = {item.user_id: item for item in _items_for(db, note, reply)}

    for user_id, mention in stored.items():
        if user_id not in wanted:
            db.delete(mention)
            item = items.get(user_id)
            if item is not None and item.category == "mention":
                db.delete(item)
    for user_id in wanted:
        if user_id in stored:
            continue
        db.add(
            NoteMention(
                project_id=note.project_id,
                note_id=note.id,
                reply_id=reply.id if reply else None,
                user_id=user_id,
            )
        )
        item = items.get(user_id)
        if item is None:
            _add_item(db, note, reply, user_id, "mention")
        elif item.category == "thread":
            item.category = "mention"
    return set(wanted)


def _delete_reply_rows(db: Session, reply_ids: list[str]) -> None:
    if reply_ids:
        db.execute(delete(InboxItem).where(InboxItem.reply_id.in_(reply_ids)))
        db.execute(delete(NoteMention).where(NoteMention.reply_id.in_(reply_ids)))


# Serializers


def _note_out(note: Note, users: dict[uuid.UUID, User], reply_count: int) -> NoteOut:
    return NoteOut(
        id=note.id,
        session_id=note.session_id,
        text=note.text,
        tags=list(note.tags),
        replay_time_ms=note.replay_time_ms,
        created_by=username_of(users, note.author_id),
        created_at=iso(note.created_at),
        updated_at=iso(note.updated_at),
        reply_count=reply_count,
    )


def _reply_out(
    reply: NoteReply, parents: dict[str, NoteReply], users: dict[uuid.UUID, User]
) -> ReplyOut:
    parent = parents.get(reply.reply_to_id) if reply.reply_to_id else None
    return ReplyOut(
        id=reply.id,
        note_id=reply.note_id,
        text=reply.text,
        created_by=username_of(users, reply.author_id),
        created_at=iso(reply.created_at),
        updated_at=iso(reply.updated_at),
        reply_to_id=reply.reply_to_id,
        reply_to=ReplyParent(
            id=parent.id,
            created_by=username_of(users, parent.author_id),
            # A deleted reply keeps its place in the thread but not its words.
            text="" if parent.deleted_at else parent.text,
            deleted=parent.deleted_at is not None,
        )
        if parent
        else None,
        origin_inbox_item_id=reply.origin_inbox_item_id,
    )


def _one_reply_out(db: Session, reply: NoteReply) -> ReplyOut:
    parent = db.get(NoteReply, reply.reply_to_id) if reply.reply_to_id else None
    parents = {parent.id: parent} if parent else {}
    users = users_by_id(db, [reply.author_id, parent.author_id if parent else None])
    return _reply_out(reply, parents, users)


# Notes


@router.get(
    "/sessions/{session_id}/notes", response_model=list[NoteOut], operation_id="listSessionNotes"
)
def list_session_notes(session: ProjectSession, db: Db) -> list[NoteOut]:
    notes = db.scalars(
        select(Note).where(Note.session_id == session.id).order_by(Note.created_at.desc(), Note.id)
    ).all()
    counts: dict[str, int] = {}
    if notes:
        rows = db.execute(
            select(NoteReply.note_id, func.count())
            .where(NoteReply.note_id.in_([note.id for note in notes]))
            .where(NoteReply.deleted_at.is_(None))
            .group_by(NoteReply.note_id)
        ).all()
        counts = {note_id: count for note_id, count in rows}
    users = users_by_id(db, [note.author_id for note in notes])
    return [_note_out(note, users, counts.get(note.id, 0)) for note in notes]


@router.post(
    "/sessions/{session_id}/notes",
    response_model=NoteOut,
    status_code=201,
    operation_id="createSessionNote",
)
def create_session_note(
    body: NoteCreate, session: ProjectSession, project: MemberProject, user: CurrentUser, db: Db
) -> NoteOut:
    if not body.text and not body.tags:
        raise AuthError(400, "NOTE_EMPTY", "Enter a note or select at least one tag.")
    moment = now()
    note = Note(
        id=new_id(),
        project_id=project.id,
        session_id=session.id,
        author_id=user.id,
        text=body.text,
        tags=body.tags,
        replay_time_ms=body.replay_time_ms,
        created_at=moment,
        updated_at=moment,
    )
    db.add(note)
    db.flush()
    _add_item(db, note, None, user.id, "my_note")
    _sync_mentions(db, project, note, None, user)
    db.commit()
    return _note_out(note, {user.id: user}, 0)


@router.put(
    "/sessions/{session_id}/notes/{note_id}",
    response_model=NoteOut,
    operation_id="replaceSessionNote",
)
def replace_session_note(
    note_id: str,
    body: TextBody,
    session: ProjectSession,
    project: MemberProject,
    user: CurrentUser,
    db: Db,
) -> NoteOut:
    note = _note_in_project(db, project, note_id)
    if note.session_id != session.id:
        raise AuthError(404, "NOTE_NOT_FOUND", "This note no longer exists.")
    _own(note, user, "note")
    if not body.text and not note.tags:
        raise AuthError(400, "NOTE_EMPTY", "Enter a note or select at least one tag.")
    note.text = body.text
    note.updated_at = now()
    _sync_mentions(db, project, note, None, user)
    db.commit()
    reply_count = db.scalar(
        select(func.count())
        .select_from(NoteReply)
        .where(NoteReply.note_id == note.id, NoteReply.deleted_at.is_(None))
    )
    return _note_out(note, {user.id: user}, reply_count or 0)


@router.delete(
    "/sessions/{session_id}/notes/{note_id}", status_code=204, operation_id="deleteSessionNote"
)
def delete_session_note(
    note_id: str, session: ProjectSession, project: MemberProject, user: CurrentUser, db: Db
) -> Response:
    note = _note_in_project(db, project, note_id)
    if note.session_id != session.id:
        raise AuthError(404, "NOTE_NOT_FOUND", "This note no longer exists.")
    _own(note, user, "note")
    # Explicit deletes, so the thread goes with the note on every database.
    db.execute(delete(InboxItem).where(InboxItem.note_id == note.id))
    db.execute(delete(NoteMention).where(NoteMention.note_id == note.id))
    db.execute(delete(NoteReply).where(NoteReply.note_id == note.id))
    db.delete(note)
    db.commit()
    return Response(status_code=204)


# Replies


@router.get("/notes/{note_id}/replies", response_model=ReplyList, operation_id="listNoteReplies")
def list_note_replies(note_id: str, project: MemberProject, db: Db) -> ReplyList:
    note = _note_in_project(db, project, note_id)
    rows = db.scalars(
        select(NoteReply).where(NoteReply.note_id == note.id).order_by(NoteReply.created_at)
    ).all()
    by_id = {reply.id: reply for reply in rows}
    users = users_by_id(db, [reply.author_id for reply in rows])
    items = [_reply_out(reply, by_id, users) for reply in rows if reply.deleted_at is None]
    return ReplyList(total=len(items), items=items)


@router.post(
    "/notes/{note_id}/replies",
    response_model=ReplyOut,
    status_code=201,
    operation_id="createNoteReply",
)
def create_note_reply(
    note_id: str, body: ReplyCreate, project: MemberProject, user: CurrentUser, db: Db
) -> ReplyOut:
    note = _note_in_project(db, project, note_id)
    if not body.text:
        raise AuthError(400, "REPLY_EMPTY", "Enter a reply.")
    if body.reply_to_id:
        _reply_in_note(db, note, body.reply_to_id)
    earlier = db.scalars(
        select(NoteReply).where(NoteReply.note_id == note.id, NoteReply.deleted_at.is_(None))
    ).all()
    moment = now()
    reply = NoteReply(
        id=new_id(),
        project_id=project.id,
        note_id=note.id,
        author_id=user.id,
        text=body.text,
        reply_to_id=body.reply_to_id,
        origin_inbox_item_id=body.origin_inbox_item_id,
        created_at=moment,
        updated_at=moment,
    )
    db.add(reply)
    db.flush()
    _add_item(db, note, reply, user.id, "my_note")
    mentioned = _sync_mentions(db, project, note, reply, user)
    # Everyone already in the thread hears about it, unless the reply names them anyway.
    participants = {note.author_id, *(row.author_id for row in earlier)}
    for participant in participants - mentioned - {user.id, None}:
        assert participant is not None
        _add_item(db, note, reply, participant, "thread")
    db.commit()
    return _one_reply_out(db, reply)


@router.put(
    "/notes/{note_id}/replies/{reply_id}",
    response_model=ReplyOut,
    operation_id="replaceNoteReply",
)
def replace_note_reply(
    note_id: str,
    reply_id: str,
    body: TextBody,
    project: MemberProject,
    user: CurrentUser,
    db: Db,
) -> ReplyOut:
    note = _note_in_project(db, project, note_id)
    reply = _reply_in_note(db, note, reply_id)
    _own(reply, user, "reply")
    if not body.text:
        raise AuthError(400, "REPLY_EMPTY", "Enter a reply.")
    reply.text = body.text
    reply.updated_at = now()
    _sync_mentions(db, project, note, reply, user)
    db.commit()
    return _one_reply_out(db, reply)


@router.delete(
    "/notes/{note_id}/replies/{reply_id}", status_code=204, operation_id="deleteNoteReply"
)
def delete_note_reply(
    note_id: str, reply_id: str, project: MemberProject, user: CurrentUser, db: Db
) -> Response:
    note = _note_in_project(db, project, note_id)
    reply = _reply_in_note(db, note, reply_id)
    _own(reply, user, "reply")
    reply.deleted_at = now()
    _delete_reply_rows(db, [reply.id])
    db.commit()
    return Response(status_code=204)


# Mentions & Notes


def _inbox_items(db: Session, project: Project, user: User) -> list[InboxItemOut]:
    """Every row of the member's list, newest first."""
    rows = db.scalars(
        select(InboxItem)
        .where(InboxItem.project_id == project.id, InboxItem.user_id == user.id)
        .order_by(InboxItem.occurred_at.desc(), InboxItem.id)
    ).all()
    if not rows:
        return []
    note_ids = {row.note_id for row in rows}
    reply_ids = {row.reply_id for row in rows if row.reply_id}
    notes = {note.id: note for note in db.scalars(select(Note).where(Note.id.in_(note_ids)))}
    replies = (
        {
            reply.id: reply
            for reply in db.scalars(select(NoteReply).where(NoteReply.id.in_(reply_ids)))
        }
        if reply_ids
        else {}
    )
    mentions: dict[tuple[str, str | None], list[uuid.UUID]] = {}
    for mention in db.scalars(select(NoteMention).where(NoteMention.note_id.in_(note_ids))):
        mentions.setdefault((mention.note_id, mention.reply_id), []).append(mention.user_id)
    users = users_by_id(
        db,
        [
            *(note.author_id for note in notes.values()),
            *(reply.author_id for reply in replies.values()),
            *(user_id for ids in mentions.values() for user_id in ids),
        ],
    )

    items: list[InboxItemOut] = []
    for row in rows:
        note = notes.get(row.note_id)
        reply = replies.get(row.reply_id) if row.reply_id else None
        if note is None or (row.reply_id and (reply is None or reply.deleted_at)):
            continue
        source = reply or note
        author = users.get(source.author_id) if source.author_id else None
        named = sorted(
            username_of(users, user_id) for user_id in mentions.get((note.id, row.reply_id), [])
        )
        items.append(
            InboxItemOut(
                id=row.id,
                category=row.category,
                session_id=note.session_id,
                note_id=note.id,
                reply_id=row.reply_id,
                author=InboxAuthor(
                    username=author.username if author else "",
                    display_name=author.display_name if author else "",
                ),
                mentioned_usernames=[name for name in named if name],
                text=source.text,
                # Tags belong to the note; a reply has none of its own.
                tags=[] if reply else list(note.tags),
                replay_time_ms=note.replay_time_ms,
                created_at=iso(source.created_at),
                updated_at=iso(source.updated_at),
                occurred_at=iso(row.occurred_at),
                read=row.read,
                flagged=row.flagged,
            )
        )
    return items


def _is_unread(item: InboxItemOut) -> bool:
    return item.category in ("mention", "thread") and not item.read


def _matches(item: InboxItemOut, term: str) -> bool:
    haystack = " ".join([item.text, item.author.username, item.author.display_name]).lower()
    return term in haystack


@router.get("/mentions-and-notes", response_model=InboxList, operation_id="listMentionsAndNotes")
def list_mentions_and_notes(
    project: MemberProject,
    user: CurrentUser,
    db: Db,
    view: InboxView = "all",
    q: str | None = None,
    flagged: bool = False,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> InboxList:
    items = _inbox_items(db, project, user)
    unread_count = sum(1 for item in items if _is_unread(item))
    if view == "unread":
        items = [item for item in items if _is_unread(item)]
    elif view == "notes":
        items = [item for item in items if item.category == "my_note"]
    if flagged:
        items = [item for item in items if item.flagged]
    term = (q or "").strip().lower()
    if term:
        items = [item for item in items if _matches(item, term)]
    return InboxList(
        total=len(items), unread_count=unread_count, items=items[offset : offset + limit]
    )


def _own_item(db: Session, project: Project, user: User, item_id: str) -> InboxItem:
    item = db.get(InboxItem, item_id)
    # Someone else's row is as absent as a row that does not exist.
    if item is None or item.project_id != project.id or item.user_id != user.id:
        raise AuthError(404, "INBOX_ITEM_NOT_FOUND", "This item no longer exists.")
    return item


@router.put(
    "/mentions-and-notes/{item_id}/read",
    response_model=InboxState,
    operation_id="setMentionsAndNotesRead",
)
def set_inbox_item_read(
    item_id: str, body: ReadBody, project: MemberProject, user: CurrentUser, db: Db
) -> InboxState:
    item = _own_item(db, project, user, item_id)
    item.read = body.read
    db.commit()
    return InboxState(id=item.id, read=item.read, flagged=item.flagged)


@router.put(
    "/mentions-and-notes/{item_id}/flag",
    response_model=InboxState,
    operation_id="setMentionsAndNotesFlagged",
)
def set_inbox_item_flagged(
    item_id: str, body: FlagBody, project: MemberProject, user: CurrentUser, db: Db
) -> InboxState:
    item = _own_item(db, project, user, item_id)
    item.flagged = body.flagged
    db.commit()
    return InboxState(id=item.id, read=item.read, flagged=item.flagged)
