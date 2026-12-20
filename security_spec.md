# Security Specification — Niket Firebase Authentication

## 1. Data Invariants
1. Every `/users/{userId}` document ID must match `request.auth.uid` and `data.uid`, and match `^[a-zA-Z0-9_\-]+$` (max 128 chars).
2. PII (`email`, `phone`) is strictly isolated in `/users/{userId}/private/info` and never stored in `/users/{userId}`.
3. Users cannot list `/users` or `/users/{userId}/private` collections; only single-document self-reads are permitted.
4. No client may assign roles, admin flags, or shadow fields (`hasOnly` enforced on both `create` and `update`).
5. `createdAt` and `uid` are immutable after creation; `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
6. Standard writes require `request.auth.token.email_verified == true` (for Google Sign-In accounts).
7. Parent document `/users/{userId}` must exist (or be created atomically in the same batch via `existsAfter`) when creating `/users/{userId}/private/info`.

## 2. Dirty Dozen Attack Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/alice`.
2. Unauthenticated write to `/users/alice`.
3. Cross-user read of `/users/alice` by `bob`.
4. Cross-user read of `/users/alice/private/info` by `bob`.
5. Identity spoofing: `bob` creates `/users/alice` with `{ uid: "alice", ... }`.
6. Shadow field injection on create: `{ uid: "alice", displayName: "A", lastPortal: "management", isAdmin: true, createdAt: time, updatedAt: time }`.
7. Role escalation on update: `{ role: "admin" }` or `{ isAdmin: true }`.
8. Unverified email spoofing: `request.auth.token.email_verified == false` attempts write to `/users/alice`.
9. Path ID poisoning: creating `/users/<150-char-invalid$id>`.
10. Timestamp forgery: creating `/users/alice` with client-supplied past timestamp instead of `request.time`.
11. Immutable field tampering: updating `uid` or `createdAt` on `/users/alice`.
12. Value poisoning: updating `displayName` to a 500-character string or non-string (`12345`), or `lastPortal` to `"superadmin"`.

## 3. Red Team Audit Summary
- **Global catch-all**: `match /{document=**} { allow read, write: if false; }` is first inside `match /databases/{database}/documents`.
- **Shadow Update Test**: Blocked by `data.keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.
- **Email Spoofing Test**: Blocked by `request.auth.token.email_verified == true` on writes and strict `uid == userId` ownership checks.
- **PII Blanket Test**: Blocked — `email` and `phone` live exclusively under `/users/{userId}/private/info`, accessible only when `request.auth.uid == userId`.
- **Query Trust Test**: No `allow list` rules are granted on either collection (`list` defaults to denied).
- **Value Poisoning Test**: Every `allow update` begins with `isSignedIn() && isValidId(userId) && isValidUserProfile(incoming())` (or `isValidUserPrivateInfo(incoming())`).
