"""Projects and their members.

POST   /api/v1/projects                                create a project; the creator owns it
GET    /api/v1/projects/{project_ref}                  settings and the recorder snippet
PUT    /api/v1/projects/{project_ref}                  replace the settings (owners)
POST   /api/v1/projects/{project_ref}/ingest-key       issue a new ingest key (owners)
GET    /api/v1/projects/{project_ref}/users            the project's members
DELETE /api/v1/projects/{project_ref}/users/{username} remove a member (owners)

Members join through invitations, which live in app/auth.py.
"""

import re
import secrets
import unicodedata
import uuid
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import AuthError, CurrentUser, Db, MemberProject, OwnerProject, Role
from app.config import get_settings
from app.models import Membership, Organization, Project, User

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


def _origin(value: str) -> str:
    """`scheme://host[:port]` of an http(s) URL, lower-cased; raises ValueError otherwise."""
    parts = urlsplit(value.strip())
    if parts.scheme not in ("http", "https") or not parts.netloc:
        raise ValueError("Enter a full http:// or https:// address.")
    return f"{parts.scheme}://{parts.netloc}".lower()


def _site_url(value: str) -> str:
    value = value.strip()
    _origin(value)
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
            origin = _origin(value)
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
        allowed_origins=[_origin(body.site_url)],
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
            role="owner" if role == "owner" else "member",
        )
        for user, role in rows
    ]
    return ProjectUsers(total=len(items), items=items)


@router.delete("/{project_ref}/users/{username}", status_code=204, operation_id="removeProjectUser")
def remove_project_user(
    username: Annotated[str, Field(max_length=32)], project: OwnerProject, db: Db
) -> Response:
    membership = db.scalar(
        select(Membership)
        .join(User, User.id == Membership.user_id)
        .where(Membership.project_id == project.id, User.username == username.lower())
    )
    if membership is None:
        raise AuthError(404, "MEMBER_NOT_FOUND", "No such member in this project.")
    if membership.role == "owner":
        owners = db.scalar(
            select(func.count())
            .select_from(Membership)
            .where(Membership.project_id == project.id, Membership.role == "owner")
        )
        if (owners or 0) <= 1:
            raise AuthError(409, "LAST_OWNER", "A project needs at least one owner.")
    db.delete(membership)
    db.commit()
    return Response(status_code=204)
