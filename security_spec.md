# AI StudyMate Security Specification

## Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}/**` is readable and writable strictly when `request.auth.uid == userId`.
2. **Split-Collection PII Isolation**: Email addresses live only inside `/users/{userId}`. `/leaderboard/{userId}` never stores emails or private fields and is listable strictly when `resource.data.visible == true`.
3. **Immutable Identity & Timestamps**: `ownerId` / `uid` and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` are validated against `request.time`.
4. **Anti-Exploit XP Bounds**: Single quiz attempts bound `xpEarned` (`0..800`), `totalQuestions` (`1..50`), and `correctCount <= totalQuestions`. Profile updates bound per-update field changes and types.
5. **Document ID & Payload Bounds**: Every document path variable uses `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and every string and array field has strict size limits.

## Dirty Dozen Adversarial Payloads
1. Cross-user read of `/users/alice/documents/doc1` by `bob` -> DENIED
2. Cross-user write to `/users/alice` by `bob` -> DENIED
3. Injecting `email` into `/leaderboard/alice` -> DENIED (`hasOnly` rejection)
4. Listing hidden leaderboard entries (`visible == false`) -> DENIED
5. Poisoning `docId` with 2KB junk characters -> DENIED (`isValidId`)
6. Injecting shadow field `isAdmin: true` into `/users/alice` -> DENIED (`hasOnly` rejection)
7. Spoofing `ownerId: "alice"` in `/users/bob/quizAttempts/q1` -> DENIED
8. Modifying `createdAt` during profile update -> DENIED (`affectedKeys().hasOnly`)
9. Submitting `correctCount: 20` on `totalQuestions: 5` -> DENIED
10. Submitting `xpEarned: 999999` on a single quiz attempt -> DENIED
11. Unauthenticated write to `/leaderboard/anon` -> DENIED
12. Oversized array (`badges.size() > 30` or `cards.size() > 25`) -> DENIED
