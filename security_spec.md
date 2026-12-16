# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth**: Verified Administrator (`request.auth.token.email_verified == true` and bootstrapped admin email `ldmp210503@gmail.com` or `/admins/{uid}`).
- **Collection 1 — `/admins/{adminUid}`**: Only the bootstrapped verified admin can read or write their own admin registry document. Non-admins cannot self-assign admin status.
- **Collection 2 — `/managedAccounts/{accountId}`**: Stores managed user accounts (`LUCAS`, `MARCO`, and admin-created accounts) with salted `scrypt` password hashes and RBAC flags (`role`, `canUsePractice`, `canChangeAsrEngine`, `active`). Strictly accessible only to the verified admin (`ownerUid == request.auth.uid`).
- **Collection 3 — `/managedAccounts/{accountId}/dailyUsage/{dateKey}`**: Subcollection storing per-day usage metrics for each account. Enforces the Master Gate by verifying the parent `/managedAccounts/{accountId}` exists and belongs to the verified admin (`parent.ownerUid == request.auth.uid`), and `incoming().accountId == accountId && incoming().date == dateKey`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read**: `get /managedAccounts/marco` with `auth = null`.
2. **Unverified Admin Email Spoof**: `get /managedAccounts/marco` with `email = "ldmp210503@gmail.com"`, `email_verified = false`.
3. **Self-Assigned Admin Escalation**: Non-admin user attempts `create /admins/{theirUid}`.
4. **Shadow Ghost Field Injection on Account Create**: Admin sends `managedAccounts/test` with extra field `isSuperUser: true`.
5. **Owner Identity Spoofing**: Admin sets `ownerUid: "other-uid"` != `request.auth.uid`.
6. **ID Poisoning**: Document ID `accountId` exceeds 128 chars or contains disallowed characters (`../hack`).
7. **Oversized String / Resource Exhaustion**: `username` > 32 chars or `passwordHash` > 256 chars.
8. **Invalid Role Enum**: `role: "superadmin"` (outside `['admin', 'user']`).
9. **Client Timestamp Tampering**: `createdAt` or `updatedAt` set to a forged client timestamp instead of `request.time`.
10. **Immutable Field Mutation**: `update /managedAccounts/marco` attempting to change `createdAt` or `ownerUid`.
11. **Orphaned Subcollection Write**: `create /managedAccounts/nonexistent/dailyUsage/2026-12-16` where parent account does not exist.
12. **Negative Metric / Value Poisoning**: `dailyUsage` write with `appSeconds: -500` or `translatedWords: "lots"`.
