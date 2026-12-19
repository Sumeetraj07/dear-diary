from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from typing import Any


class NotificationHub:
    """In-process async pub/sub hub for SSE real-time notifications in local mode.
    When running on Supabase, Supabase Realtime listens directly to `public.notifications`
    via PostgreSQL replication, while this hub still delivers live updates for API clients.
    """

    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[str]]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self, user_id: str) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=100)
        self._subscribers[str(user_id)].add(q)
        return q

    def unsubscribe(self, user_id: str, q: asyncio.Queue[str]) -> None:
        bucket = self._subscribers.get(str(user_id))
        if bucket:
            bucket.discard(q)
            if not bucket:
                self._subscribers.pop(str(user_id), None)

    def publish(self, user_id: str, event_name: str, payload: dict[str, Any]) -> None:
        uid = str(user_id)
        queues = list(self._subscribers.get(uid, ()))
        if not queues:
            return
        message = f"event: {event_name}\ndata: {json.dumps(payload)}\n\n"

        def _push() -> None:
            for q in queues:
                try:
                    q.put_nowait(message)
                except asyncio.QueueFull:
                    pass

        if self._loop and self._loop.is_running():
            try:
                running = asyncio.get_running_loop()
            except RuntimeError:
                running = None
            if running is self._loop:
                _push()
            else:
                self._loop.call_soon_threadsafe(_push)


notification_hub = NotificationHub()
