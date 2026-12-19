"""Projects and their members.

POST   /api/v1/projects                                create a project; the creator owns it
GET    /api/v1/projects/{project_ref}                  settings and the recorder snippet
PUT    /api/v1/projects/{project_ref}                  replace the settings (owner)
DELETE /api/v1/projects/{project_ref}                  delete it and everything in it (owner)
POST   /api/v1/projects/{project_ref}/ingest-key       issue a new ingest key (owner)
GET    /api/v1/projects/{project_ref}/users            the project's members
PUT    /api/v1/projects/{project_ref}/users/{username} make someone an admin or a member (owner)
DELETE /api/v1/projects/{project_ref}/users/{username} remove someone, or leave

Roles: the project's one owner (its creator) does everything and cannot leave or be
removed: deleting the project is the way out. Admins invite people and remove members.
Members take part. Admins and members can leave. Invitations live in app/auth.py.
"""

import logging
import re
import secrets
import unicodedata
import uuid
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import (
    AuthError,
    CurrentUser,
    Db,
    InvitationRole,
    MemberProject,
    MyMembership,
    OwnerProject,
    Role,
    role_of,
)
from app.config import get_settings
from app.models import Base, Membership, Organization, Project, RecordedSession, User
from app.storage import ObjectStore, get_object_store

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/projects", tags=["projects"])

SLUG_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$")
SLUG_MAX_LENGTH = 48
NAME_MIN_LENGTH = 3
# Letters that lose their meaning when accents are simply stripped.
TRANSLITERATIONS = str.maketrans(
    {"ı": "i", "İ": "i", "ß": "ss", "æ": "ae", "ø": "o", "đ": "d", "ł": "l"}
)
MAX_ORIGINS = 20


class ProjectInfo(BaseModel):
    id: str
    name: str
    slug: str
    site_url: str
    ingest_key: str
    allowed_origins: list[str]
    retention_days: int
    recorder_url: str
    api_url: str
    snippet: str


class ProjectUser(BaseModel):
    username: str
    display_name: str
    email: str
    avatar_url: str | None
    role: Role


class ProjectUsers(BaseModel):
    total: int
    items: list[ProjectUser]


class ProjectUserRole(BaseModel):
    role: InvitationRole


class ProjectDeletion(BaseModel):
    # The project's name, typed by the owner to confirm: deleting cannot be undone.
    name: str = Field(max_length=200)


def origin_of(value: str) -> str:
    """`scheme://host[:port]` of an http(s) URL, lower-cased; raises ValueError otherwise."""
    parts = urlsplit(value.strip())
    if parts.scheme not in ("http", "https") or not parts.netloc:
        raise ValueError("Enter a full http:// or https:// address.")
    return f"{parts.scheme}://{parts.netloc}".lower()


def _site_url(value: str) -> str:
    value = value.strip()
    origin_of(value)
    return value


def _name(value: str) -> str:
    value = value.strip()
    if len(value) < NAME_MIN_LENGTH:
        raise ValueError(f"Use at least {NAME_MIN_LENGTH} characters.")
    return value


class ProjectCreate(BaseModel):
    name: str = Field(min_length=NAME_MIN_LENGTH, max_length=200)
    site_url: str = Field(min_length=1, max_length=2048)
    # The name in dashboard and API URLs. Left out, it is made from the project name and
    # numbered (shop-2, shop-3) when that is taken.
    slug: str | None = Field(default=None, max_length=SLUG_MAX_LENGTH)

    _check_name = field_validator("name")(_name)
    _check_site_url = field_validator("site_url")(_site_url)


class ProjectUpdate(BaseModel):
    name: str = Field(min_length=NAME_MIN_LENGTH, max_length=200)
    site_url: str = Field(min_length=1, max_length=2048)
    # Browser origins allowed to record with this project's ingest key.
    allowed_origins: list[str] = Field(max_length=MAX_ORIGINS)
    retention_days: int = Field(ge=1, le=3650)

    _check_name = field_validator("name")(_name)
    _check_site_url = field_validator("site_url")(_site_url)

    @field_validator("allowed_origins")
    @classmethod
    def _origins(cls, values: list[str]) -> list[str]:
        origins: list[str] = []
        for value in values:
            origin = origin_of(value)
            if origin not in origins:
                origins.append(origin)
        return origins


def project_info(project: Project) -> ProjectInfo:
    api_url = get_settings().public_api_url.rstrip("/")
    recorder_url = f"{api_url}/recorder/bl.js"
    snippet = (
        f'<script async src="{recorder_url}"\n'
        f'  data-project-key="{project.ingest_key}"\n'
        f'  data-api="{api_url}"></script>'
    )
    return ProjectInfo(
        id=str(project.id),
        name=project.name,
        slug=project.slug,
        site_url=project.site_url,
        ingest_key=project.ingest_key,
        allowed_origins=list(project.allowed_origins),
        retention_days=project.retention_days,
        recorder_url=recorder_url,
        api_url=api_url,
        snippet=snippet,
    )


def _new_ingest_key() -> str:
    return f"pk_{secrets.token_hex(16)}"


def slug_from_name(name: str) -> str:
    """Lower-case letters and digits joined by hyphens: "Ürün Analizi" -> "urun-analizi".
    Accented letters become their plain letter rather than disappearing."""
    plain = unicodedata.normalize("NFKD", name.translate(TRANSLITERATIONS))
    plain = "".join(char for char in plain if not unicodedata.combining(char))
    slug = re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")
    return slug[:SLUG_MAX_LENGTH].strip("-")


def _check_slug(slug: str, invalid_message: str) -> str:
    if not SLUG_PATTERN.match(slug):
        raise AuthError(422, "SLUG_INVALID", invalid_message)
    try:
        uuid.UUID(slug)
    except ValueError:
        return slug
    # A slug that reads as an id would be looked up as one.
    raise AuthError(422, "SLUG_INVALID", "Choose a URL name that is not an id.")


def _slug_taken(db: Session, slug: str) -> bool:
    return db.scalar(select(Project.id).where(Project.slug == slug)) is not None


def _slug_for(db: Session, body: ProjectCreate) -> str:
    """The slug a new project gets. One the request names must be free; one made from the
    project name is numbered until it is: shop, shop-2, shop-3."""
    if body.slug and body.slug.strip():
        slug = _check_slug(
            body.slug.strip().lower(), "URL names are 3-48 lower-case letters, digits or hyphens."
        )
        if _slug_taken(db, slug):
            raise AuthError(409, "SLUG_TAKEN", "That URL name is taken. Choose another.")
        return slug
    base = _check_slug(
        slug_from_name(body.name), "Use at least 3 letters or digits in the project name."
    )
    slug, number = base, 1
    while _slug_taken(db, slug):
        number += 1
        suffix = f"-{number}"
        slug = base[: SLUG_MAX_LENGTH - len(suffix)].rstrip("-") + suffix
    return slug


def _organization_of(db: Session, user: User) -> Organization:
    """The group a user's own projects sit in. Organizations carry no permissions yet."""
    slug = f"user-{user.username}"
    organization = db.scalar(select(Organization).where(Organization.slug == slug))
    if organization is None:
        organization = Organization(name=f"{user.display_name}'s projects", slug=slug)
        db.add(organization)
        db.flush()
    return organization


@router.post("", response_model=ProjectInfo, status_code=201, operation_id="createProject")
def create_project(body: ProjectCreate, user: CurrentUser, db: Db) -> ProjectInfo:
    slug = _slug_for(db, body)
    project = Project(
        organization_id=_organization_of(db, user).id,
        name=body.name,
        slug=slug,
        site_url=body.site_url,
        ingest_key=_new_ingest_key(),
        allowed_origins=[origin_of(body.site_url)],
    )
    db.add(project)
    try:
        db.flush()
    except IntegrityError as error:
        db.rollback()
        raise AuthError(409, "SLUG_TAKEN", "That URL name is taken. Choose another.") from error
    db.add(Membership(project_id=project.id, user_id=user.id, role="owner"))
    db.commit()
    return project_info(project)


@router.get("/{project_ref}", response_model=ProjectInfo, operation_id="getProject")
def get_project(project: MemberProject) -> ProjectInfo:
    return project_info(project)


@router.put("/{project_ref}", response_model=ProjectInfo, operation_id="updateProject")
def update_project(body: ProjectUpdate, project: OwnerProject, db: Db) -> ProjectInfo:
    project.name = body.name
    project.site_url = body.site_url
    project.allowed_origins = body.allowed_origins
    project.retention_days = body.retention_days
    db.commit()
    return project_info(project)


@router.delete("/{project_ref}", status_code=204, operation_id="deleteProject")
def delete_project(
    body: ProjectDeletion,
    project: OwnerProject,
    db: Db,
    store: Annotated[ObjectStore, Depends(get_object_store)],
) -> Response:
    """Deletes the project, its members' access, its sessions and recordings, notes,
    reviews, Saved Filters and invitations. It cannot be undone."""
    if body.name.strip() != project.name:
        raise AuthError(
            422, "PROJECT_NAME_MISMATCH", "Type the project's name exactly to delete it."
        )
    project_id = project.id
    session_ids = select(RecordedSession.id).where(RecordedSession.project_id == project_id)
    # Children first. Rows are deleted here rather than left to ON DELETE CASCADE,
    # which SQLite (used by the tests) does not apply unless asked to.
    for table in reversed(Base.metadata.sorted_tables):
        if table.name == Project.__tablename__:
            continue
        if "project_id" in table.c:
            db.execute(delete(table).where(table.c.project_id == project_id))
        elif "session_id" in table.c:
            db.execute(delete(table).where(table.c.session_id.in_(session_ids)))
    db.execute(delete(Project).where(Project.id == project_id))
    db.commit()
    # Recordings go after the rows, so a storage failure leaves unreachable files
    # rather than sessions without their recordings.
    try:
        store.delete_prefix(f"projects/{project_id}/")
    except Exception:
        logger.exception("Deleting the recordings of project %s failed", project_id)
    return Response(status_code=204)


@router.post(
    "/{project_ref}/ingest-key", response_model=ProjectInfo, operation_id="rotateIngestKey"
)
def rotate_ingest_key(project: OwnerProject, db: Db) -> ProjectInfo:
    """Replaces the ingest key. Snippets that carry the old key stop recording."""
    project.ingest_key = _new_ingest_key()
    db.commit()
    return project_info(project)


@router.get("/{project_ref}/users", response_model=ProjectUsers, operation_id="listProjectUsers")
def list_project_users(project: MemberProject, db: Db) -> ProjectUsers:
    rows = db.execute(
        select(User, Membership.role)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.project_id == project.id)
        .order_by(func.lower(User.display_name), User.username)
    ).all()
    items = [
        ProjectUser(
            username=user.username,
            display_name=user.display_name,
            email=user.email,
            avatar_url=user.avatar_url,
            role=role_of(role),
        )
        for user, role in rows
    ]
    return ProjectUsers(total=len(items), items=items)


def _member(db: Session, project: Project, username: str) -> tuple[User, Membership]:
    row = db.execute(
        select(User, Membership)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.project_id == project.id, User.username == username.lower())
    ).first()
    if row is None:
        raise AuthError(404, "MEMBER_NOT_FOUND", "No such member in this project.")
    return row[0], row[1]


@router.put(
    "/{project_ref}/users/{username}",
    response_model=ProjectUser,
    operation_id="setProjectUserRole",
)
def set_project_user_role(
    username: Annotated[str, Field(max_length=32)],
    body: ProjectUserRole,
    project: OwnerProject,
    db: Db,
) -> ProjectUser:
    """Makes someone an admin or a member. The owner's own role never changes."""
    user, membership = _member(db, project, username)
    if role_of(membership.role) == "owner":
        raise AuthError(409, "OWNER_ROLE_FIXED", "The project owner's role cannot change.")
    membership.role = body.role
    db.commit()
    return ProjectUser(
        username=user.username,
        display_name=user.display_name,
        email=user.email,
        avatar_url=user.avatar_url,
        role=body.role,
    )


@router.delete("/{project_ref}/users/{username}", status_code=204, operation_id="removeProjectUser")
def remove_project_user(
    username: Annotated[str, Field(max_length=32)],
    project: MemberProject,
    mine: MyMembership,
    user: CurrentUser,
    db: Db,
) -> Response:
    """Removes someone, or, with your own username, leaves the project.

    The owner removes anyone else; admins remove members. Admins and members can
    leave; the owner cannot, and deletes the project instead.
    """
    my_role = role_of(mine.role)
    if username.lower() == user.username:
        if my_role == "owner":
            raise AuthError(
                409, "OWNER_CANNOT_LEAVE", "The owner cannot leave. Delete the project instead."
            )
        db.delete(mine)
        db.commit()
        return Response(status_code=204)
    if my_role == "member":
        raise AuthError(
            403, "ADMIN_REQUIRED", "Only the project owner or an admin can remove people."
        )
    _, membership = _member(db, project, username)
    their_role = role_of(membership.role)
    if their_role == "owner":
        raise AuthError(403, "OWNER_CANNOT_BE_REMOVED", "The project owner cannot be removed.")
    if their_role == "admin" and my_role != "owner":
        raise AuthError(403, "OWNER_REQUIRED", "Only the project owner can remove an admin.")
    db.delete(membership)
    db.commit()
    return Response(status_code=204)
