# DuoKas Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Verified Identity**: Every read/write requires an authenticated Google user with `email_verified == true`.
2. **Closed Room Isolation**: Non-members cannot `get` or `list` `/rooms/{roomCode}`, transactions, goals, or savings of any room.
3. **Write-Only PIN Vault**: `/rooms/{roomCode}/vault/pin` is never client-readable (`allow read: if false`). Joining a room or rotating the PIN requires matching the Argon2id `pinDigest` inside Firestore Rules.
4. **Atomic Room Provisioning**: Creating `/rooms/{roomCode}` must atomically create `/rooms/{roomCode}/members/$(request.auth.uid)` and `/rooms/{roomCode}/vault/pin` in the same `writeBatch()`.
5. **Role & Author Integrity**: Creating a transaction or savings deposit enforces `authorUid == request.auth.uid` and `user_id` equal to the caller's role in `/rooms/{roomCode}/members/$(request.auth.uid)`. Updates/deletes of transactions/savings are restricted to `existing().authorUid == request.auth.uid`.
6. **Parent Goal Consistency**: Creating a savings deposit verifies `exists(/databases/$(database)/documents/rooms/$(roomCode)/savings_goals/$(incoming().goal_id))`.
7. **Personal Savings Owner-Only Writes / Partner Read-Only**: `/rooms/{roomCode}/personal_savings/{accountId}` and `/rooms/{roomCode}/personal_savings_entries/{entryId}` are readable (`get`, `list`) by any verified member of the room (`isRoomMember(roomCode)`), while all writes (`create`, `update`, `delete`) are strictly restricted to `ownerUid == request.auth.uid` (and `authorUid == request.auth.uid` matching the parent account's `ownerUid`).

## 2. Dirty Dozen Attack Payloads (Must Return `PERMISSION_DENIED`)
1. Unauthenticated read/write to `/rooms/DK1234` or subcollections.
2. Unverified email (`email_verified: false`) attempting any write.
3. Non-member trying `get` or `list` on `/rooms/DK9999/transactions`.
4. Non-member joining `/rooms/DK9999/members/{uid}` with a wrong `joinPinDigest`.
5. Client attempting to read `/rooms/DK9999/vault/pin` to extract `pinDigest`.
6. Member adding a ghost field (`isVerified: true` / `admin: true`) on `create` or `update` (Shadow Update).
7. Member creating a transaction with forged `authorUid` of another user or mismatched `user_id` role.
8. Member `user_2` updating or deleting a transaction owned by `user_1` (`authorUid != request.auth.uid`).
9. Member submitting negative/zero/over-limit `amount` (`-5000` or `0` or `999999999999999`).
10. Member creating a savings deposit pointing to a nonexistent or cross-room `goal_id`.
11. Member supplying forged `createdAt` or `updatedAt` timestamps instead of `request.time`.
12. Path ID poisoning (`>128` chars or non-alphanumeric characters in `{roomCode}` / `{txId}`).
13. Partner `user_2` attempting to add (`deposit`) or reduce (`withdraw`) balance, edit, or delete on a `personal_savings` account owned by `user_1` (`ownerUid != request.auth.uid`).
