# Firestore Security Specification — PACS Day End Subscription Allowlist

## 1. Data Invariants
1. Default-deny catch-all rule rejects all unmatched paths.
2. `/subscriptions/{usernameKey}` stores only non-PII authorization status (`username`, `active`, `expiresAt`, `createdAt`, `updatedAt`) and enforces `username.lower() == usernameKey` and `usernameKey` regex `^[a-z0-9._@-]+$` (2–64 chars).
3. Unauthenticated clients may only `get` a single exact `/subscriptions/{usernameKey}` document; `list` (scraping/enumeration of all usernames) and all writes (`create`, `update`, `delete`) require verified admin identity (`request.auth.token.email_verified == true && request.auth.token.email == 'abnhzh@gmail.com'` or verified `/admins/{uid}`).
4. `/subscriptionDetails/{usernameKey}` isolates society names and notes strictly to `isAdmin()` for all operations (`get`, `list`, `create`, `update`, `delete`).
5. `/admins/{uid}` cannot be created, updated, or listed by clients (`allow write: if false`).
6. All writes enforce strict `keys().hasAll(...) && keys().hasOnly(...)`, `affectedKeys().hasOnly(...)`, immutable `createdAt`/`createdByUid`, and server-verified `request.time`.

## 2. Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated `list` on `/subscriptions` (username enumeration attempt).
2. Unauthenticated `create` on `/subscriptions/pacs_sec_01` (`{ username: "PACS_SEC_01", active: true, ... }`).
3. Signed-in non-admin user attempting `create` on `/subscriptions/pacs_sec_01`.
4. Unverified admin email (`email: "abnhzh@gmail.com"`, `email_verified: false`) attempting `create` or `list` on `/subscriptions`.
5. Shadow field injection by admin on `/subscriptions/pacs_sec_01` (`{ ..., isSuperAdmin: true }`).
6. Mismatched `username` vs document ID (`/subscriptions/pacs_sec_01` with `username: "OTHER_USER"`).
7. Oversized `username` or invalid ID (`/subscriptions/invalid$id` or >64 chars).
8. Invalid `expiresAt` format (`expiresAt: "tomorrow"` instead of `YYYY-MM-DD` or `""`).
9. Forged client timestamp on `create` (`createdAt: Timestamp(2020-01-01)` != `request.time`).
10. Mutating immutable `createdAt` or `createdByUid` during `update`.
11. Unauthenticated or non-admin `get`/`list` on `/subscriptionDetails/pacs_sec_01` (PII/notes leak).
12. Non-admin or admin attempting `create` on `/admins/{uid}` to escalate privileges.
