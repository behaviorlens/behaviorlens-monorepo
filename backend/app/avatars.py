"""Profile pictures, kept in object storage and served without a sign-in.

A picture is public to anyone with its link, like a profile picture on most sites:
the invitation banner shows the inviter's before anyone signs in. The link names the
account by its id, which reveals nothing else about it, and every other route stays
behind a sign-in. A user's avatar_url points here once their picture is stored.
"""

import uuid
from typing import Annotated

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, Response

from app.auth import AuthError
from app.storage import ObjectStore, get_object_store

router = APIRouter(prefix="/api/v1", tags=["avatars"])

# Pictures may change, so caches check back after a few minutes.
AVATAR_CACHE_SECONDS = 300


def avatar_key(user_id: object) -> str:
    return f"avatars/{user_id}"


def avatar_url(user_id: object) -> str:
    return f"/api/v1/avatars/{user_id}"


def _media_type(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _not_found() -> AuthError:
    return AuthError(404, "AVATAR_NOT_FOUND", "There is no picture here.")


@router.get(
    "/avatars/{user_id}",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}, "image/png": {}, "image/webp": {}}}},
    operation_id="getAvatar",
)
def get_avatar(user_id: str, store: Annotated[ObjectStore, Depends(get_object_store)]) -> Response:
    """A user's profile picture. Needs no sign-in."""
    try:
        key = avatar_key(uuid.UUID(user_id))
    except ValueError:
        raise _not_found() from None
    try:
        data = store.get(key)
    except KeyError:
        raise _not_found() from None
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") in {"NoSuchKey", "404"}:
            raise _not_found() from None
        raise
    media_type = _media_type(data)
    if media_type is None:
        raise _not_found()
    return Response(
        content=data,
        media_type=media_type,
        headers={
            "Cache-Control": f"public, max-age={AVATAR_CACHE_SECONDS}",
            "X-Content-Type-Options": "nosniff",
        },
    )
