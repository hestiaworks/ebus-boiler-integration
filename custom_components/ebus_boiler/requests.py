"""Live heat requests from the linked modules (heating-modules contract).

A requester renews every 60 s; a request it stops renewing expires after its
TTL. Pure: the caller passes `now`.
"""

from __future__ import annotations

from dataclasses import dataclass

from .const import REQUEST_KINDS, STARTUP_HOLD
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
        self._requests[source] = Request(source, kind, flow, rate, label, reason, now + ttl)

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

    def resolve(
        self,
        now: float,
        adaptive: Adaptive,
        outdoor: float | None,
        rooms: dict[str, tuple[float | None, float | None]],
    ) -> list[Resolved]:
        """Each live request with its flow: fixed as asked, radiator from base + step, floor none.

        A radiator or floor request that names a flow asks for at least that flow:
        its flow is the higher of its kind's and the one it names.
        """
        resolved = []
        for request in self.live(now):
            if request.kind == "fixed":
                flow = request.flow
            elif request.kind == "radiator":
                step = self.steps.get(request.source, AdaptiveStep(0, now))
                temperature, target = rooms.get(request.source, (None, None))
                step = next_step(step, request.rate, temperature, target, adaptive, now)
                self.steps[request.source] = step
                flow = base_flow(adaptive, outdoor)
                if adaptive.enabled:
                    flow += step.level * adaptive.step
            else:
                flow = None
            if request.kind != "fixed" and request.flow is not None:
                flow = request.flow if flow is None else max(flow, request.flow)
            resolved.append(Resolved(request.source, request.kind, flow))
        return resolved
