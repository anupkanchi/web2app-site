# Security Specification (Firestore Rules Phase 0)

## 1. Data Invariants
1. **Strict Identity Ownership**: A `projects/{projectId}` document can only be created when `request.auth != null`, `request.auth.token.email_verified == true`, `incoming().userId == request.auth.uid`, and server timestamps (`createdAt == request.time`, `lastModified == request.time`) are used.
2. **Parent Existence & Ownership for Builds**: A `builds/{buildId}` document cannot exist without an existing parent `/projects/{projectId}` document whose `userId` matches `request.auth.uid`.
3. **Terminal State Locking**: Once a `builds/{buildId}` document reaches `completed` or `failed`, standard users cannot mutate its status, progress, logs, or artifacts (only an admin override is permitted).
4. **No Self-Assigned Admin Roles**: Standard users creating `/users/{userId}` can only assign `role: 'user'`, `plan: 'free'`, `status: 'active'` (unless their verified token email is the bootstrapped Super Admin `anupkanchi@gmail.com`). Role, plan, and status escalations are blocked for non-admins.
5. **PII Isolation & Non-Enumeration**: `/users/{userId}` containing email PII is readable only by the owner (`request.auth.uid == userId`) or admins (`isAdmin()`). Cross-user transfer lookup uses non-PII SHA-256 keyed `/userDirectory/{emailHash}` with `allow list: if false`.
6. **Non-PII QR Snapshot Sharing**: `/shareSnapshots/{shareId}` contains zero PII (no user emails) and permits single-document `get` by valid ID for QR scanning without login, while blocking `list` enumeration (`allow list: if false`).
7. **Immutable Fields**: `id`, `createdAt`, `startedAt`, and initial ownership (outside explicit ownership transfer) cannot be altered on updates.
8. **Payload Boundaries**: Document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), strings enforce `.size()` bounds, `iconUrl <= 750000` chars, and lists (`logs`, `artifacts`, `internalNotes`) enforce `.size()` caps.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create**: Creating `/projects/proj_1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Creating `/projects/proj_1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing**: User A creating `/projects/proj_1` with `userId: "user_B"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Creating `/projects/proj_1` with an extra ghost key `{ ..., isAdminOverride: true }` -> `PERMISSION_DENIED`.
5. **Admin Email Spoofing**: Claiming `email: "anupkanchi@gmail.com"` with `email_verified: false` -> `PERMISSION_DENIED`.
6. **Self-Privilege Escalation**: User A updating `/users/user_A` to `{ role: "super_admin" }` -> `PERMISSION_DENIED`.
7. **Orphaned Build**: Creating `/builds/bld_1` pointing to a nonexistent `projectId: "proj_missing"` -> `PERMISSION_DENIED`.
8. **Cross-Owner Build Hijack**: User A creating `/builds/bld_1` targeting User B's `projectId` -> `PERMISSION_DENIED`.
9. **Terminal State Tampering**: Mutating a `completed` build's `artifacts` or `status` back to `queued` -> `PERMISSION_DENIED`.
10. **PII Blanket Read / List Scraping**: User A attempting `list` on `/users` or `get` on `/users/user_B` -> `PERMISSION_DENIED`.
11. **Snapshot Enumeration**: Unauthenticated caller running `list` on `/shareSnapshots` -> `PERMISSION_DENIED`.
12. **Resource / ID Poisoning**: Creating `/projects/` with a 500-char ID or 1MB `appName` string -> `PERMISSION_DENIED`.
