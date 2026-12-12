"""The review queue, and each member's own marks on sessions.

GET  .../reviews                              review records, optionally filtered
POST .../reviews                              put a session in review
GET  .../reviews/{session_id}                 one session's review record
PUT  .../reviews/{session_id}                 change status, priority or reviewer
GET  .../sessions/{session_id}/metadata       the session's tags and your bookmark
PUT  .../sessions/{session_id}/metadata       set or clear your bookmark
GET  .../entered-sessions                     the sessions you have opened
PUT  .../sessions/{session_id}/entered        mark a session as opened by you

(All under /api/v1/projects/{project_ref}.)

A review record is shared by the project: one per session. A session with no record
is "unreviewed". Bookmarks and entered marks are per member. A session's tags are the
union of its notes' tags; nothing sets them directly.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import AuthError, CurrentUser, Db, MemberProject
from app.collab import (
    ProjectSession,
    iso,
    members_by_username,
    now,
    session_in_project,
    username_of,
    users_by_id,
)
from app.models import Bookmark, EnteredSession, Note, Project, Review, User
from app.notes_api import SESSION_TAGS

router = APIRouter(prefix="/api/v1/projects/{project_ref}", tags=["reviews"])

REVIEW_STATUSES = ("in_review", "resolved")
PRIORITIES = ("low", "medium", "high", "critical")


class ReviewChanges(BaseModel):
    """Only the fields that are sent change."""

    review_status: str | None = None
    priority: str | None = None
    # A project member's username; null or "" clears the assignment.
    reviewer: str | None = Field(default=None, max_length=64)


class ReviewCreate(ReviewChanges):
    session_id: str = Field(min_length=1, max_length=64)


class ReviewOut(BaseModel):
    session_id: str
    review_status: str
    priority: str
    reviewer: str | None
    created_by: str
    created_at: str
    updated_by: str
    updated_at: str


class ReviewList(BaseModel):
    total: int
    items: list[ReviewOut]


class SessionMetadata(BaseModel):
    session_id: str
    tags: list[str]
    bookmarked: bool


class BookmarkBody(BaseModel):
    bookmarked: bool


class EnteredBody(BaseModel):
    entered: bool = True


class EnteredOut(BaseModel):
    session_id: str
    entered: bool


class EnteredItem(BaseModel):
    session_id: str


class EnteredList(BaseModel):
    total: int
    items: list[EnteredItem]


def _invalid(message: str) -> AuthError:
    return AuthError(400, "INVALID_VALUE", message)


def _review_out(review: Review, users: dict[uuid.UUID, User]) -> ReviewOut:
    return ReviewOut(
        session_id=review.session_id,
        review_status=review.review_status,
        priority=review.priority,
        reviewer=username_of(users, review.reviewer_id) or None,
        created_by=username_of(users, review.created_by_id),
        created_at=iso(review.created_at),
        updated_by=username_of(users, review.updated_by_id),
        updated_at=iso(review.updated_at),
    )


def _one_review_out(db: Session, review: Review) -> ReviewOut:
    users = users_by_id(db, [review.reviewer_id, review.created_by_id, review.updated_by_id])
    return _review_out(review, users)


def _apply(db: Session, project: Project, review: Review, changes: ReviewChanges) -> None:
    """Applies the fields the request sent, after checking each one."""
    sent = changes.model_fields_set
    if "review_status" in sent:
        if changes.review_status not in REVIEW_STATUSES:
            raise _invalid("The review status is in_review or resolved.")
        review.review_status = changes.review_status
    if "priority" in sent:
        if changes.priority not in PRIORITIES:
            raise _invalid("The priority is low, medium, high or critical.")
        review.priority = changes.priority
    if "reviewer" in sent:
        name = (changes.reviewer or "").strip().lower()
        if not name:
            review.reviewer_id = None
        else:
            reviewer = members_by_username(db, project).get(name)
            if reviewer is None:
                raise _invalid("The reviewer must be a member of this project.")
            review.reviewer_id = reviewer.id


def _review_of(db: Session, project: Project, session_id: str) -> Review:
    review = db.get(Review, session_id)
    if review is None or review.project_id != project.id:
        raise AuthError(404, "REVIEW_NOT_FOUND", "This session is not in review.")
    return review


@router.get("/reviews", response_model=ReviewList, operation_id="listSessionReviews")
def list_session_reviews(
    project: MemberProject,
    user: CurrentUser,
    db: Db,
    # Comma-separated statuses, such as "in_review,resolved".
    review_status: str | None = None,
    assigned_to_me: bool | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ReviewList:
    query = select(Review).where(Review.project_id == project.id)
    statuses = [value for value in (review_status or "").split(",") if value]
    if statuses:
        if any(value not in REVIEW_STATUSES for value in statuses):
            raise _invalid("The review status is in_review or resolved.")
        query = query.where(Review.review_status.in_(statuses))
    if assigned_to_me is True:
        query = query.where(Review.reviewer_id == user.id)
    elif assigned_to_me is False:
        query = query.where(func.coalesce(Review.reviewer_id != user.id, True))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    reviews = db.scalars(
        query.order_by(Review.updated_at.desc(), Review.session_id).limit(limit).offset(offset)
    ).all()
    users = users_by_id(
        db,
        [
            user_id
            for review in reviews
            for user_id in (review.reviewer_id, review.created_by_id, review.updated_by_id)
        ],
    )
    return ReviewList(total=total, items=[_review_out(review, users) for review in reviews])


@router.post(
    "/reviews", response_model=ReviewOut, status_code=201, operation_id="createSessionReview"
)
def create_session_review(
    body: ReviewCreate, project: MemberProject, user: CurrentUser, db: Db
) -> ReviewOut:
    session = session_in_project(db, project, body.session_id)
    if db.get(Review, session.id) is not None:
        raise AuthError(409, "REVIEW_EXISTS", "This session is already in review.")
    moment = now()
    review = Review(
        session_id=session.id,
        project_id=project.id,
        review_status="in_review",
        priority="medium",
        created_by_id=user.id,
        updated_by_id=user.id,
        created_at=moment,
        updated_at=moment,
    )
    _apply(db, project, review, body)
    db.add(review)
    try:
        db.commit()
    except IntegrityError as error:
        # Someone else put the session in review at the same moment.
        db.rollback()
        raise AuthError(409, "REVIEW_EXISTS", "This session is already in review.") from error
    return _one_review_out(db, review)


@router.get("/reviews/{session_id}", response_model=ReviewOut, operation_id="getSessionReview")
def get_session_review(session: ProjectSession, project: MemberProject, db: Db) -> ReviewOut:
    return _one_review_out(db, _review_of(db, project, session.id))


@router.put("/reviews/{session_id}", response_model=ReviewOut, operation_id="updateSessionReview")
def update_session_review(
    body: ReviewChanges, session: ProjectSession, project: MemberProject, user: CurrentUser, db: Db
) -> ReviewOut:
    review = _review_of(db, project, session.id)
    _apply(db, project, review, body)
    review.updated_by_id = user.id
    review.updated_at = now()
    db.commit()
    return _one_review_out(db, review)


def _metadata(db: Session, session_id: str, user: User) -> SessionMetadata:
    used = {
        tag
        for tags in db.scalars(select(Note.tags).where(Note.session_id == session_id))
        for tag in tags
    }
    bookmark = db.get(Bookmark, (session_id, user.id))
    return SessionMetadata(
        session_id=session_id,
        tags=[tag for tag in SESSION_TAGS if tag in used],
        bookmarked=bookmark is not None,
    )


@router.get(
    "/sessions/{session_id}/metadata",
    response_model=SessionMetadata,
    operation_id="getSessionMetadata",
)
def get_session_metadata(session: ProjectSession, user: CurrentUser, db: Db) -> SessionMetadata:
    return _metadata(db, session.id, user)


@router.put(
    "/sessions/{session_id}/metadata",
    response_model=SessionMetadata,
    operation_id="setSessionBookmark",
)
def set_session_bookmark(
    body: BookmarkBody, session: ProjectSession, project: MemberProject, user: CurrentUser, db: Db
) -> SessionMetadata:
    bookmark = db.get(Bookmark, (session.id, user.id))
    if body.bookmarked and bookmark is None:
        db.add(Bookmark(session_id=session.id, user_id=user.id, project_id=project.id))
    elif not body.bookmarked and bookmark is not None:
        db.delete(bookmark)
    db.commit()
    return _metadata(db, session.id, user)


@router.get("/entered-sessions", response_model=EnteredList, operation_id="listEnteredSessions")
def list_entered_sessions(project: MemberProject, user: CurrentUser, db: Db) -> EnteredList:
    ids = db.scalars(
        select(EnteredSession.session_id)
        .where(EnteredSession.project_id == project.id, EnteredSession.user_id == user.id)
        .order_by(EnteredSession.created_at.desc())
    ).all()
    return EnteredList(total=len(ids), items=[EnteredItem(session_id=value) for value in ids])


@router.put(
    "/sessions/{session_id}/entered", response_model=EnteredOut, operation_id="setSessionEntered"
)
def set_session_entered(
    body: EnteredBody, session: ProjectSession, project: MemberProject, user: CurrentUser, db: Db
) -> EnteredOut:
    entered = db.get(EnteredSession, (session.id, user.id))
    if body.entered and entered is None:
        db.add(EnteredSession(session_id=session.id, user_id=user.id, project_id=project.id))
    elif not body.entered and entered is not None:
        db.delete(entered)
    db.commit()
    return EnteredOut(session_id=session.id, entered=body.entered)
