# REST API

Base path `/api`. JSON in, JSON out. Authentication is an HttpOnly session cookie (`hc_session`)
set by register/login; `Authorization: Bearer <token>` is also accepted for non-browser clients.
State-changing requests from a browser must come from an allowed origin (see SECURITY.md).

Errors always look like `{ "error": { "code": "...", "message": "...", "details": ... } }`.
Validation failures are `400 VALIDATION_ERROR` with `details: [{ path, message }]`.
Codes: `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `NO_EXCESS` /
`INVALID_RUN` / `NOT_RECOMMENDED` 422, `RATE_LIMITED` 429.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | /health | no | Liveness |
| POST | /auth/register | no | Create account + profile; sets cookie (rate limited) |
| POST | /auth/login | no | Sign in; sets cookie (rate limited) |
| POST | /auth/logout | no | Clears cookie |
| GET | /auth/me | yes | Current user |
| GET / PATCH | /profile | yes | Read / update business details, capacity, committed units, visibility |
| PUT | /profile/skills | yes | Replace skills `{ skills: string[] }` |
| GET / PUT | /profile/availability | yes | Weekly slots `{ slots: [{ weekday 0-6 (Mon=0), startMinute, endMinute }] }` |
| GET | /skills | yes | Skill names known to the platform |
| GET / POST | /orders | yes | List my orders / create an excess order (422 `NO_EXCESS` when E = 0) |
| GET | /orders/:id | yes | One of my orders (404 for other users' orders) |
| POST | /orders/:id/cancel | yes | Cancel an open order |
| POST | /orders/:id/recommendations | yes | Run the matching engine; logs and returns the ranked, explained result |
| GET | /orders/:id/recommendations/latest | yes | Most recent run for the order |
| POST | /orders/:id/requests | yes | Send a request `{ partnerId, runId, message }` to a recommended partner |
| GET | /collaborations?role=requester\|partner\|all | yes | My collaborations |
| GET | /collaborations/:id | yes | One collaboration (parties only) |
| POST | /collaborations/:id/accept \| reject | yes | Partner answers a pending request |
| POST | /collaborations/:id/cancel | yes | Requester cancels pending/accepted; partner withdraws an accepted one |
| POST | /collaborations/:id/complete | yes | Requester confirms delivery |
| POST | /collaborations/:id/ratings | yes | Rate the other party after completion `{ stars 1-5, comment }` |
| GET | /analytics/summary | yes | Order/request counts, acceptance rate, average distance, matching time, ratings |

## Collaboration life cycle

```
pending --accept--> accepted --complete--> completed (both may rate once)
   |  \--reject--> rejected      \--cancel--> cancelled (requester, or partner = reliability penalty)
   \--cancel--> cancelled
```
Accepting reserves the partner's capacity, marks the order `matched`, and cancels other pending
requests for that order. Cancelling an accepted collaboration reopens the order.
