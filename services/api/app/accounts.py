"""Who is asking: a signed-in account (verified with Supabase) or a guest address.

Saarthi's limits count per signed-in account when the browser sends the
account's Supabase access token (Authorization: Bearer ...), and per client
address for guests. The token is checked by asking Supabase Auth who it
belongs to (GET /auth/v1/user with the project's publishable key), so the API
holds no secret for this; answers are cached for a few minutes. The token is
never logged or stored, only a SHA-256 of it as the cache key.

Without CC_SUPABASE_URL / VITE_SUPABASE_URL and the publishable key, or when
Supabase cannot be reached, everyone counts as a guest (per address).
"""

from __future__ import annotations

import hashlib
import logging
import re
import time
from collections import OrderedDict

import httpx

log = logging.getLogger("api.accounts")

CACHE_S = 300.0
CACHE_MAX = 4096
_BEARER = re.compile(r"Bearer\s+([A-Za-z0-9._~+/=-]{20,4096})\Z")
_UUID = re.compile(r"[0-9a-fA-F-]{36}\Z")


class AccountVerifier:
    def __init__(self, supabase_url: str, publishable_key: str, http: httpx.AsyncClient | None = None) -> None:
        self.url = supabase_url.rstrip("/")
        self.key = publishable_key
        self._http = http or httpx.AsyncClient(timeout=httpx.Timeout(3.0))
        self._own_http = http is None
        self._cache: OrderedDict[str, tuple[float, str | None]] = OrderedDict()

    @property
    def enabled(self) -> bool:
        return bool(self.url and self.key)

    async def aclose(self) -> None:
        if self._own_http:
            await self._http.aclose()

    async def user_id(self, authorization: str | None) -> str | None:
        """The account id the bearer token belongs to, or None (guest, bad or expired token)."""
        if not self.enabled or not authorization:
            return None
        match = _BEARER.match(authorization.strip())
        if not match:
            return None
        token = match.group(1)
        digest = hashlib.sha256(token.encode()).hexdigest()
        now = time.monotonic()
        cached = self._cache.get(digest)
        if cached is not None and now - cached[0] < CACHE_S:
            self._cache.move_to_end(digest)
            return cached[1]
        user = await self._ask(token)
        self._cache[digest] = (now, user)
        self._cache.move_to_end(digest)
        while len(self._cache) > CACHE_MAX:
            self._cache.popitem(last=False)
        return user

    async def _ask(self, token: str) -> str | None:
        try:
            response = await self._http.get(f"{self.url}/auth/v1/user",
                                            headers={"apikey": self.key, "Authorization": f"Bearer {token}"})
        except httpx.HTTPError as exc:
            log.warning("could not verify an account token: %s", type(exc).__name__)
            return None
        if response.status_code != 200:
            return None
        try:
            user_id = response.json().get("id")
        except (ValueError, AttributeError):
            return None
        return user_id if isinstance(user_id, str) and _UUID.match(user_id) else None
