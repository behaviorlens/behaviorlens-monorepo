"""Token buckets in Redis: one per project for ingest, and per client and per account
for sign-in. Fails open: if Redis is down, requests are allowed."""

import logging
import time
from functools import lru_cache
from typing import Protocol

from app.config import get_settings

logger = logging.getLogger(__name__)

# KEYS[1] bucket key; ARGV: rate per second, burst, now (seconds, float).
_TOKEN_BUCKET = """
local data = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local rate = tonumber(ARGV[1])
local burst = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local tokens = tonumber(data[1]) or burst
local ts = tonumber(data[2]) or now
tokens = math.min(burst, tokens + (now - ts) * rate)
local allowed = 0
if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('EXPIRE', KEYS[1], math.ceil(burst / rate) + 60)
return allowed
"""


class RateLimiter(Protocol):
    def allow(self, key: str) -> bool: ...


class RedisRateLimiter:
    def __init__(self, rate: float | None = None, burst: int | None = None) -> None:
        import redis

        settings = get_settings()
        self.rate = settings.rate_limit_per_second if rate is None else rate
        self.burst = settings.rate_limit_burst if burst is None else burst
        self.client = redis.Redis.from_url(
            settings.redis_url, socket_timeout=0.2, socket_connect_timeout=0.2
        )
        self.script = self.client.register_script(_TOKEN_BUCKET)

    def allow(self, key: str) -> bool:
        try:
            return bool(
                self.script(keys=[f"ratelimit:{key}"], args=[self.rate, self.burst, time.time()])
            )
        except Exception:
            logger.warning("Rate limiter unavailable; allowing request")
            return True


class AllowAllRateLimiter:
    def allow(self, key: str) -> bool:
        return True


@lru_cache
def get_rate_limiter() -> RateLimiter:
    return RedisRateLimiter()


class AuthRateLimiter(Protocol):
    """Limits sign-in and registration attempts."""

    def allow_client(self, client: str) -> bool: ...

    def allow_account(self, client: str, username: str) -> bool: ...


class RedisAuthRateLimiter:
    """A generous budget per client address, and a small one per client and account, so
    one address cannot keep guessing one account's password."""

    def __init__(self) -> None:
        settings = get_settings()
        self.clients = _per_minute(settings.auth_attempts_per_client_minute)
        self.accounts = _per_minute(settings.auth_attempts_per_account_minute)

    def allow_client(self, client: str) -> bool:
        return self.clients.allow(f"auth:client:{client}")

    def allow_account(self, client: str, username: str) -> bool:
        return self.accounts.allow(f"auth:account:{client}:{username}")


def _per_minute(attempts: int) -> RedisRateLimiter:
    return RedisRateLimiter(rate=attempts / 60, burst=attempts)


class AllowAllAuthRateLimiter:
    def allow_client(self, client: str) -> bool:
        return True

    def allow_account(self, client: str, username: str) -> bool:
        return True


@lru_cache
def get_auth_rate_limiter() -> AuthRateLimiter:
    return RedisAuthRateLimiter()
