"""Saved Filters: a member's own named sets of session-list filters.

GET    .../saved-filters          your Saved Filters, newest first
POST   .../saved-filters          save one
PUT    .../saved-filters/{id}     replace its name and filters
DELETE .../saved-filters/{id}     delete it

(All under /api/v1/projects/{project_ref}.)

The filter values are the dashboard's own and are stored as sent; the dashboard
normalizes them when it reads them back.
"""

import json
from typing import Any

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import AuthError, CurrentUser, Db, MemberProject
from app.collab import iso, new_id, now
from app.models import Project, SavedFilter, User

router = APIRouter(prefix="/api/v1/projects/{project_ref}", tags=["saved-filters"])

# Per member and project.
SAVED_FILTER_LIMIT = 50
MAX_NAME_LENGTH = 100
MAX_FILTERS_BYTES = 8192


class SavedFilterBody(BaseModel):
    name: str
    filters: dict[str, Any] = Field(default_factory=dict)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter a name for this Saved Filter.")
        if len(value) > MAX_NAME_LENGTH:
            raise ValueError(
                f"Saved Filter names can contain at most {MAX_NAME_LENGTH} characters."
            )
        return value

    @field_validator("filters")
    @classmethod
    def _filters(cls, value: dict[str, Any]) -> dict[str, Any]:
        if len(json.dumps(value)) > MAX_FILTERS_BYTES:
            raise ValueError("These filters are too large to save.")
        return value


class SavedFilterOut(BaseModel):
    id: str
    name: str
    filters: dict[str, Any]
    created_at: str
    updated_at: str


class SavedFilterList(BaseModel):
    total: int
    # The most Saved Filters one member can keep in a project.
    limit: int
    items: list[SavedFilterOut]


def _out(saved: SavedFilter) -> SavedFilterOut:
    return SavedFilterOut(
        id=saved.id,
        name=saved.name,
        filters=dict(saved.filters),
        created_at=iso(saved.created_at),
        updated_at=iso(saved.updated_at),
    )


def _mine(project: Project, user: User):
    return (SavedFilter.project_id == project.id, SavedFilter.user_id == user.id)


def _own_filter(db: Session, project: Project, user: User, filter_id: str) -> SavedFilter:
    saved = db.get(SavedFilter, filter_id)
    # Someone else's Saved Filter is as absent as one that does not exist.
    if saved is None or saved.project_id != project.id or saved.user_id != user.id:
        raise AuthError(404, "SAVED_FILTER_NOT_FOUND", "This Saved Filter no longer exists.")
    return saved


@router.get("/saved-filters", response_model=SavedFilterList, operation_id="listSavedFilters")
def list_saved_filters(project: MemberProject, user: CurrentUser, db: Db) -> SavedFilterList:
    rows = db.scalars(
        select(SavedFilter)
        .where(*_mine(project, user))
        .order_by(SavedFilter.created_at.desc(), SavedFilter.id)
    ).all()
    return SavedFilterList(
        total=len(rows), limit=SAVED_FILTER_LIMIT, items=[_out(row) for row in rows]
    )


@router.post(
    "/saved-filters",
    response_model=SavedFilterOut,
    status_code=201,
    operation_id="createSavedFilter",
)
def create_saved_filter(
    body: SavedFilterBody, project: MemberProject, user: CurrentUser, db: Db
) -> SavedFilterOut:
    count = db.scalar(select(func.count()).select_from(SavedFilter).where(*_mine(project, user)))
    if (count or 0) >= SAVED_FILTER_LIMIT:
        raise AuthError(
            409,
            "SAVED_FILTER_LIMIT",
            f"The maximum of {SAVED_FILTER_LIMIT} Saved Filters has been reached.",
        )
    moment = now()
    saved = SavedFilter(
        id=new_id(),
        project_id=project.id,
        user_id=user.id,
        name=body.name,
        filters=body.filters,
        created_at=moment,
        updated_at=moment,
    )
    db.add(saved)
    db.commit()
    return _out(saved)


@router.put(
    "/saved-filters/{filter_id}", response_model=SavedFilterOut, operation_id="replaceSavedFilter"
)
def replace_saved_filter(
    filter_id: str, body: SavedFilterBody, project: MemberProject, user: CurrentUser, db: Db
) -> SavedFilterOut:
    saved = _own_filter(db, project, user, filter_id)
    saved.name = body.name
    saved.filters = body.filters
    saved.updated_at = now()
    db.commit()
    return _out(saved)


@router.delete("/saved-filters/{filter_id}", status_code=204, operation_id="deleteSavedFilter")
def delete_saved_filter(
    filter_id: str, project: MemberProject, user: CurrentUser, db: Db
) -> Response:
    db.delete(_own_filter(db, project, user, filter_id))
    db.commit()
    return Response(status_code=204)
