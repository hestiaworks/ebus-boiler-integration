"""Live heat requests from the linked modules (heating-modules contract).

A requester renews every 60 s; a request it stops renewing expires after its
TTL. Pure: the caller passes `now`.

Since 0.1.24 a request can carry what adaptive flow and the weather curve need:
the room's temperature and the target it is held to, how fast it is warming,
and the house's outdoor average. Each is optional, and a request without them
is resolved exactly as before.
"""

from __future__ import annotations

from dataclasses import dataclass

from .const import OUTDOOR_FRESH_FOR, REQUEST_KINDS, STARTUP_HOLD
from .control import Adaptive, AdaptiveStep, Resolved, base_flow, next_step


class NotLinked(Exception):
    def __init__(self, domain: str) -> None:
        super().__init__(f"{domain} is not linked to the boiler")
        self.domain = domain


@dataclass
class Request:
    source: str
    kind: str
    flow: float | None
    rate: float | None
    label: str
    reason: str
    expires_at: float
    # Defaults, so requests saved by a boiler before 0.1.24 are still restored.
    temperature: float | None = None
    target: float | None = None
    outdoor: float | None = None
    heard_at: float | None = None
    # When `outdoor` was last given. A renewal without one keeps the last value
    # with its own time, so a blip in the outdoor average does not drop the
    # radiator flow to the fixed one at once; it lapses after OUTDOOR_FRESH_FOR.
    outdoor_at: float | None = None


def domain_of(source: str) -> str:
    return source.split(".", 1)[0]


class Requests:
    def __init__(self) -> None:
        self._requests: dict[str, Request] = {}
        self.steps: dict[str, AdaptiveStep] = {}

    def upsert(
        self,
        source: str,
        kind: str,
        flow: float | None,
        rate: float | None,
        label: str,
        reason: str,
        ttl: float,
        now: float,
        linked_domains: set[str],
        *,
        temperature: float | None = None,
        target: float | None = None,
        outdoor: float | None = None,
    ) -> None:
        if kind not in REQUEST_KINDS:
            raise ValueError(f"unknown request kind {kind!r}")
        if kind == "fixed" and flow is None:
            raise ValueError("a fixed request needs a flow")
        domain = domain_of(source)
        if domain not in linked_domains:
            raise NotLinked(domain)
        if kind == "radiator" and source not in self.steps:
            self.steps[source] = AdaptiveStep(level=0, changed_at=now)
        outdoor_at = now if outdoor is not None else None
        before = self._requests.get(source)
        if outdoor is None and before is not None and before.outdoor is not None:
            outdoor, outdoor_at = before.outdoor, before.outdoor_at if before.outdoor_at is not None else before.heard_at
        self._requests[source] = Request(source, kind, flow, rate, label, reason, now + ttl,
                                         temperature, target, outdoor, heard_at=now, outdoor_at=outdoor_at)

    def dump(self) -> list[dict]:
        return [vars(r).copy() for r in self._requests.values()]

    def restore(self, saved: list[dict], now: float, hold: float = STARTUP_HOLD) -> None:
        """Requests saved before a restart. Each is kept at least `hold` seconds, even one that
        expired while Home Assistant was down: its requester renews within 60 s, and until it
        does the boiler must not hear 'nobody wants heat' and turn space heating off. One that
        is not renewed drops out when the hold ends."""
        for raw in saved:
            try:
                request = Request(**raw)
            except TypeError:
                continue
            request.expires_at = max(request.expires_at, now + hold)
            self._requests[request.source] = request

    def cancel(self, source: str) -> bool:
        self.steps.pop(source, None)
        return self._requests.pop(source, None) is not None

    def drop_domain(self, domain: str) -> int:
        gone = [s for s in self._requests if domain_of(s) == domain]
        for source in gone:
            self.cancel(source)
        return len(gone)

    def live(self, now: float) -> list[Request]:
        for source in [s for s, r in self._requests.items() if r.expires_at < now]:
            self.cancel(source)
        return list(self._requests.values())

    def outdoor(self, now: float) -> float | None:
        """The outdoor average the weather curve starts from: the newest any live request brought.

        Every requester renews each minute, so a value not heard again for
        OUTDOOR_FRESH_FOR is one nobody is keeping up to date any more, and a
        weather curve fed a stale winter night would overheat a mild morning.
        It is then unknown, and the radiator flow falls back to the fixed one.
        """
        def at(r: Request) -> float | None:
            return r.outdoor_at if r.outdoor_at is not None else r.heard_at

        heard = [r for r in self.live(now) if r.outdoor is not None and at(r) is not None]
        if not heard:
            return None
        newest = max(heard, key=at)
        if now - at(newest) > OUTDOOR_FRESH_FOR:
            return None
        return newest.outdoor

    def resolve(self, now: float, adaptive: Adaptive) -> list[Resolved]:
        """Each live request with its flow: fixed as asked, radiator from base + step, floor none.

        A radiator or floor request that names a flow asks for at least that flow:
        its flow is the higher of its kind's and the one it names. A radiator
        request's adaptive step is worked out from the room it describes itself.
        """
        outdoor = self.outdoor(now)
        resolved = []
        for request in self.live(now):
            if request.kind == "fixed":
                flow = request.flow
            elif request.kind == "radiator":
                base = base_flow(adaptive, outdoor)
                step = self.steps.get(request.source, AdaptiveStep(0, now))
                step = next_step(step, request.rate, request.temperature, request.target, adaptive, now, base=base)
                self.steps[request.source] = step
                flow = base
                if adaptive.enabled:
                    # Steps taken on a mild evening are not undone when the curve rises
                    # overnight, so the ceiling is held here too, not only when stepping.
                    flow = min(flow + step.level * adaptive.step, max(base, adaptive.ceiling))
            else:
                flow = None
            if request.kind != "fixed" and request.flow is not None:
                flow = request.flow if flow is None else max(flow, request.flow)
            resolved.append(Resolved(request.source, request.kind, flow))
        return resolved
