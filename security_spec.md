# CITY BANK Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Owner Sovereignty**: Only verified email `qwertghjqwertyu@gmail.com` (or a persisted `users/{uid}.role == 'owner'`) can mutate `exchange_rates`, `settings`, `settlement_runs`, `settlement_items`, user freeze status, or admin role promotions.
2. **Department Isolation**: A department admin (`adminDept` in `['T', 'A', 'P']`) can only adjust their own department's currency balance and ledger/disputes. They can never mutate `ccBalance`, another department's balance, or any owner-controlled collection.
3. **Immutable Ledger & Audit**: Documents in `ledger_entries` and `audit_logs` cannot be updated or deleted by any client role, including the owner.
4. **PII Isolation**: User email addresses live strictly in `users/{uid}/private/info`, readable only by the account owner and the site owner.
5. **Freeze Enforcement**: Frozen accounts (`users/{uid}.frozen == true`) cannot create transfers, disputes, quest submissions, tickets, or admin requests.
6. **Temporal Integrity**: Creation and update timestamps (`createdAt`, `updatedAt`) must match `request.time` (`serverTimestamp()`).
7. **Idempotent Monthly Settlement**: Each `settlement_runs/{monthKey}` document uses `YYYY-MM` as its ID, preventing duplicate execution for the same month.
8. **Zero Shadow Fields**: Every `create` verifies `keys().hasAll(...) && keys().hasOnly(...)`, and every `update` wraps logic with `isValid[Entity](incoming())` and `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Self-Promotion to Owner**: Citizen creates `users/{uid}` with `{ "role": "owner", "adminDept": "NONE" }`.
2. **Shadow Field Injection**: Citizen updates `users/{uid}` adding `{ "isVerified": true }` alongside `displayName`.
3. **Email Spoofing**: Unverified token (`email_verified: false`) matching `qwertghjqwertyu@gmail.com` attempts to update `exchange_rates/T`.
4. **Cross-Department Escalation**: Admin of department `T` attempts to update `wallets/{uid}.pBalance` or `wallets/{uid}.ccBalance`.
5. **Ledger Tampering**: Owner or citizen attempts `updateDoc` or `deleteDoc` on `ledger_entries/{entryId}`.
6. **Audit Log Deletion**: Owner attempts `deleteDoc` on `audit_logs/{logId}`.
7. **PII Scraping**: Citizen A attempts `getDoc` on `users/{citizenB}/private/info`.
8. **ID Poisoning**: Attacker writes document with 200-char ID containing `$` or `/` to `disputes`.
9. **Value Poisoning**: Attacker writes a 5000-char string into `displayName` or `reason`.
10. **Frozen Account Transfer**: Frozen citizen (`frozen: true`) attempts to update `wallets/{uid}.ccBalance` or submit a `TRANSFER` ledger entry.
11. **Backdated Timestamp**: Citizen creates a `disputes` document with a forged `createdAt` string instead of `serverTimestamp()`.
12. **Status Shortcut**: Citizen attempts to update their own `admin_requests/{id}` from `status: "pending"` to `status: "approved"`.
