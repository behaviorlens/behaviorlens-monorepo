"""Dashboard sign-in: accounts, cookie sessions, invitations and project membership.

POST /api/v1/auth/register                       create an account and sign in
POST /api/v1/auth/login                          sign in with a username or email
POST /api/v1/auth/logout                         end this sign-in
GET  /api/v1/auth/invitations/{token}            which project an invitation is for
POST /api/v1/auth/invitations/{token}/accept     join the project an invitation names
GET  /api/v1/me                                  who is signed in, and their projects
POST /api/v1/projects/{project_ref}/invitations  create an invitation link (owners)

A sign-in is a row in auth_sessions behind an opaque httpOnly cookie; only a hash
of the cookie value is stored. Requests that change something must send the
session's CSRF token back in the X-BL-CSRF header.

Every project route takes its project from `member_project` (or `owner_project`),
which answers 404 for a project the signed-in user does not belong to, exactly as
it does for a project that does not exist.
"""

import hashlib
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Annotated, Literal

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import AuthSession, Invitation, Membership, Project, User
from app.ratelimit import AuthRateLimiter, get_auth_rate_limiter

router = APIRouter(prefix="/api/v1", tags=["auth"])

CSRF_HEADER = "X-BL-CSRF"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_-]{3,32}$")
# Every project has exactly one owner, the user who created it. Admins invite people and
# remove members; members take part in the project without managing it.
Role = Literal["owner", "admin", "member"]
# Invitations never make an owner.
InvitationRole = Literal["admin", "member"]

Db = Annotated[Session, Depends(get_db)]
AttemptLimiter = Annotated[AuthRateLimiter, Depends(get_auth_rate_limiter)]


class AuthError(Exception):
    """An error the dashboard tells apart by code. Rendered as {errorCode, message}."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def auth_error_response(_request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, AuthError)
    return JSONResponse(
        status_code=error.status, content={"errorCode": error.code, "message": error.message}
    )


def _not_signed_in() -> AuthError:
    return AuthError(401, "NOT_SIGNED_IN", "Sign in to continue.")


def too_many_attempts() -> AuthError:
    return AuthError(429, "RATE_LIMITED", "Too many attempts. Wait a minute and try again.")


def client_address(request: Request) -> str:
    return request.client.host if request.client else "unknown"


# Passwords


@lru_cache
def _hasher() -> PasswordHasher:
    return PasswordHasher()


@lru_cache
def _decoy_hash() -> str:
    return _hasher().hash(secrets.token_hex(16))


def hash_password(password: str) -> str:
    return _hasher().hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher().verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _utc(value: datetime) -> datetime:
    # SQLite (tests) returns naive datetimes; they are stored as UTC.
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def _iso(value: datetime) -> str:
    return _utc(value).astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# Request and response shapes


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    email: str = Field(min_length=3, max_length=320)
    display_name: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("username")
    @classmethod
    def _username(cls, value: str) -> str:
        if not USERNAME_PATTERN.match(value):
            raise ValueError("Usernames are 3-32 letters, digits, - or _.")
        return value.lower()

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.match(r"^[^@\s]+@[^@\s]+$", value):
            raise ValueError("Enter a valid email address.")
        return value

    @field_validator("display_name")
    @classmethod
    def _display_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter a name.")
        return value


class LoginRequest(BaseModel):
    # A username or an email address.
    username: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=128)


class UserInfo(BaseModel):
    username: str
    display_name: str
    email: str
    avatar_url: str | None


class ProjectMembership(BaseModel):
    id: str
    slug: str
    name: str
    role: Role


class MeResponse(BaseModel):
    user: UserInfo
    projects: list[ProjectMembership]
    csrf_token: str


class InvitationRequest(BaseModel):
    role: InvitationRole = "member"


class InvitationCreated(BaseModel):
    # Shown once: only its hash is stored.
    token: str
    role: InvitationRole
    project: str
    expires_at: str


class InvitationAccepted(BaseModel):
    project: ProjectMembership


class InvitationPreview(BaseModel):
    project_name: str
    role: InvitationRole
    # Display name of whoever created the link; None once that account is gone.
    invited_by: str | None = None
    # Their picture, when they have one.
    invited_by_avatar_url: str | None = None
    # The project and the reader's role, when whoever asks is signed in and already in it.
    member_of: ProjectMembership | None = None


# Sessions


def _set_cookies(response: Response, token: str, csrf_token: str) -> None:
    settings = get_settings()
    shared = {
        "max_age": settings.session_days * 86400,
        "samesite": "lax",
        "secure": settings.cookie_secure,
        "path": "/",
    }
    response.set_cookie(settings.session_cookie_name, token, httponly=True, **shared)
    # Readable by the dashboard's scripts, which copy it into the CSRF header.
    response.set_cookie(settings.csrf_cookie_name, csrf_token, httponly=False, **shared)


def _clear_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(settings.session_cookie_name, path="/")
    response.delete_cookie(settings.csrf_cookie_name, path="/")


def start_session(db: Session, user: User) -> tuple[AuthSession, str]:
    """Adds a sign-in for the user. Returns it with the cookie value, which is not stored."""
    token = secrets.token_urlsafe(32)
    session = AuthSession(
        user_id=user.id,
        token_hash=token_hash(token),
        csrf_token=secrets.token_urlsafe(24),
        expires_at=datetime.now(UTC) + timedelta(days=get_settings().session_days),
    )
    db.add(session)
    return session, token


def current_session(request: Request, db: Db) -> AuthSession:
    token = request.cookies.get(get_settings().session_cookie_name)
    if not token:
        raise _not_signed_in()
    session = db.scalar(select(AuthSession).where(AuthSession.token_hash == token_hash(token)))
    if session is None or _utc(session.expires_at) <= datetime.now(UTC):
        raise _not_signed_in()
    if request.method not in SAFE_METHODS:
        sent = request.headers.get(CSRF_HEADER) or ""
        if not secrets.compare_digest(sent.encode(), session.csrf_token.encode()):
            raise AuthError(403, "CSRF_TOKEN_REQUIRED", f"Send the {CSRF_HEADER} header.")
    return session


def current_user(session: Annotated[AuthSession, Depends(current_session)], db: Db) -> User:
    user = db.get(User, session.user_id)
    if user is None:
        raise _not_signed_in()
    return user


CurrentSession = Annotated[AuthSession, Depends(current_session)]
CurrentUser = Annotated[User, Depends(current_user)]


# Projects


def find_project(db: Session, project_ref: str) -> Project | None:
    """A project by id or by slug."""
    try:
        return db.get(Project, uuid.UUID(project_ref))
    except ValueError:
        return db.scalar(select(Project).where(Project.slug == project_ref))


def _membership(db: Session, project_ref: str, user: User) -> tuple[Project, Membership]:
    project = find_project(db, project_ref)
    membership = (
        db.scalar(
            select(Membership).where(
                Membership.project_id == project.id, Membership.user_id == user.id
            )
        )
        if project
        else None
    )
    if project is None or membership is None:
        # The same answer for "no such project" and "not yours", so ids do not leak.
        raise HTTPException(status_code=404, detail="Project not found")
    return project, membership


def role_of(value: str | None) -> Role:
    """A stored role as the API names it; anything unknown counts as a plain member."""
    if value == "owner":
        return "owner"
    if value == "admin":
        return "admin"
    return "member"


def owner_required() -> AuthError:
    return AuthError(403, "OWNER_REQUIRED", "Only the project owner can do this.")


def member_project(project_ref: str, user: CurrentUser, db: Db) -> Project:
    return _membership(db, project_ref, user)[0]


def project_membership(project_ref: str, user: CurrentUser, db: Db) -> Membership:
    """The signed-in user's own membership, for routes whose rules depend on the role."""
    return _membership(db, project_ref, user)[1]


def owner_project(project_ref: str, user: CurrentUser, db: Db) -> Project:
    project, membership = _membership(db, project_ref, user)
    if role_of(membership.role) != "owner":
        raise owner_required()
    return project


def admin_project(project_ref: str, user: CurrentUser, db: Db) -> Project:
    project, membership = _membership(db, project_ref, user)
    if role_of(membership.role) == "member":
        raise AuthError(403, "ADMIN_REQUIRED", "Only the project owner or an admin can do this.")
    return project


MemberProject = Annotated[Project, Depends(member_project)]
# Declared after the project dependency in a route, it reuses the same lookup.
MyMembership = Annotated[Membership, Depends(project_membership)]
AdminProject = Annotated[Project, Depends(admin_project)]
OwnerProject = Annotated[Project, Depends(owner_project)]


def _project_membership(project: Project, role: str) -> ProjectMembership:
    return ProjectMembership(
        id=str(project.id), slug=project.slug, name=project.name, role=role_of(role)
    )


def _projects_of(db: Session, user: User) -> list[ProjectMembership]:
    rows = db.execute(
        select(Project, Membership.role)
        .join(Membership, Membership.project_id == Project.id)
        .where(Membership.user_id == user.id)
        .order_by(Project.name, Project.slug)
    ).all()
    return [_project_membership(project, role) for project, role in rows]


def _me(db: Session, user: User, session: AuthSession) -> MeResponse:
    return MeResponse(
        user=UserInfo(
            username=user.username,
            display_name=user.display_name,
            email=user.email,
            avatar_url=user.avatar_url,
        ),
        projects=_projects_of(db, user),
        csrf_token=session.csrf_token,
    )


# Routes


@router.post("/auth/register", response_model=MeResponse, status_code=201, operation_id="register")
def register(
    body: RegisterRequest, request: Request, response: Response, db: Db, limiter: AttemptLimiter
) -> MeResponse:
    if not limiter.allow_client(client_address(request)):
        raise too_many_attempts()
    if db.scalar(select(User.id).where(User.username == body.username)):
        raise AuthError(409, "USERNAME_TAKEN", "That username is taken.")
    if db.scalar(select(User.id).where(User.email == body.email)):
        raise AuthError(409, "EMAIL_TAKEN", "An account with that email already exists.")
    user = User(
        username=body.username,
        email=body.email,
        display_name=body.display_name,
        password_hash=hash_password(body.password),
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as error:
        # Someone registered the same username or email at the same moment.
        db.rollback()
        raise AuthError(409, "USERNAME_TAKEN", "That username or email is taken.") from error
    session, token = start_session(db, user)
    db.commit()
    _set_cookies(response, token, session.csrf_token)
    return _me(db, user, session)


@router.post("/auth/login", response_model=MeResponse, operation_id="login")
def login(
    body: LoginRequest, request: Request, response: Response, db: Db, limiter: AttemptLimiter
) -> MeResponse:
    name = body.username.strip().lower()
    client = client_address(request)
    # Both budgets are spent on every attempt, right or wrong.
    if not (limiter.allow_client(client) and limiter.allow_account(client, name)):
        raise too_many_attempts()
    user = db.scalar(select(User).where((User.username == name) | (User.email == name)))
    # Verify against a decoy when there is no such user, so timing does not reveal it.
    password_ok = verify_password(user.password_hash if user else _decoy_hash(), body.password)
    if user is None or not password_ok:
        raise AuthError(401, "INVALID_CREDENTIALS", "Wrong username or password.")
    db.execute(
        delete(AuthSession).where(
            AuthSession.user_id == user.id, AuthSession.expires_at <= datetime.now(UTC)
        )
    )
    session, token = start_session(db, user)
    db.commit()
    _set_cookies(response, token, session.csrf_token)
    return _me(db, user, session)


@router.post("/auth/logout", status_code=204, operation_id="logout")
def logout(session: CurrentSession, db: Db) -> Response:
    db.delete(session)
    db.commit()
    response = Response(status_code=204)
    _clear_cookies(response)
    return response


@router.get("/me", response_model=MeResponse, operation_id="getMe")
def me(user: CurrentUser, session: CurrentSession, db: Db) -> MeResponse:
    return _me(db, user, session)


@router.post(
    "/projects/{project_ref}/invitations",
    response_model=InvitationCreated,
    status_code=201,
    operation_id="createInvitation",
)
def create_invitation(
    body: InvitationRequest,
    project: AdminProject,
    membership: MyMembership,
    user: CurrentUser,
    db: Db,
) -> InvitationCreated:
    """The owner invites admins and members; admins invite members."""
    if body.role == "admin" and role_of(membership.role) != "owner":
        raise AuthError(403, "OWNER_REQUIRED", "Only the project owner can invite admins.")
    token = secrets.token_urlsafe(32)
    invitation = Invitation(
        project_id=project.id,
        role=body.role,
        token_hash=token_hash(token),
        created_by=user.id,
        expires_at=datetime.now(UTC) + timedelta(days=get_settings().invitation_days),
    )
    db.add(invitation)
    db.commit()
    return InvitationCreated(
        token=token, role=body.role, project=project.slug, expires_at=_iso(invitation.expires_at)
    )


def _invitation_invalid() -> AuthError:
    return AuthError(404, "INVITATION_INVALID", "This invitation is not valid any more.")


def _live_invitation(db: Session, token: str) -> Invitation:
    """The invitation a link names, unless it is unknown or expired."""
    invitation = db.scalar(select(Invitation).where(Invitation.token_hash == token_hash(token)))
    if invitation is None or _utc(invitation.expires_at) <= datetime.now(UTC):
        raise _invitation_invalid()
    return invitation


def _reader_membership(request: Request, db: Session, project: Project) -> Membership | None:
    """The caller's membership, on a route that also answers people who are signed out."""
    try:
        session = current_session(request, db)
    except AuthError:
        return None
    return db.scalar(
        select(Membership).where(
            Membership.project_id == project.id, Membership.user_id == session.user_id
        )
    )


@router.get(
    "/auth/invitations/{token}",
    response_model=InvitationPreview,
    operation_id="getInvitation",
)
def get_invitation(token: str, request: Request, db: Db) -> InvitationPreview:
    """What a link offers, for whoever holds it: shown before they sign in or register.
    A signed-in member of the project is told so, even when the link was already used."""
    invitation = _live_invitation(db, token)
    project = db.get(Project, invitation.project_id)
    if project is None:
        raise _invitation_invalid()
    membership = _reader_membership(request, db, project)
    if invitation.accepted_at is not None and membership is None:
        raise _invitation_invalid()
    inviter = db.get(User, invitation.created_by) if invitation.created_by else None
    return InvitationPreview(
        project_name=project.name,
        role="admin" if invitation.role == "admin" else "member",
        invited_by=inviter.display_name if inviter else None,
        invited_by_avatar_url=inviter.avatar_url if inviter else None,
        member_of=_project_membership(project, membership.role) if membership else None,
    )


@router.post(
    "/auth/invitations/{token}/accept",
    response_model=InvitationAccepted,
    operation_id="acceptInvitation",
)
def accept_invitation(token: str, user: CurrentUser, db: Db) -> InvitationAccepted:
    invitation = _live_invitation(db, token)
    now = datetime.now(UTC)
    project = db.get(Project, invitation.project_id)
    assert project is not None
    membership = db.scalar(
        select(Membership).where(Membership.project_id == project.id, Membership.user_id == user.id)
    )
    if membership is None:
        if invitation.accepted_at is not None:
            raise _invitation_invalid()
        role = "admin" if invitation.role == "admin" else "member"
        membership = Membership(project_id=project.id, user_id=user.id, role=role)
        db.add(membership)
        invitation.accepted_by = user.id
        invitation.accepted_at = now
        db.commit()
    return InvitationAccepted(project=_project_membership(project, membership.role))
