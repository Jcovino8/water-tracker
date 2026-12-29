status: done
type: compliance
severity: P1
owner-role: patcher
files: supabase/migrations/20270208000200_group_push_respects_blocks.sql

## Problem
App Store 1.2 requires that blocking stops a user's content reaching the blocker. The client hides blocked users' group messages in the chat view, but the DB triggers `notify_group_message` and `notify_group_join` still create a coach_notification and send a push to every group member, including members who blocked the sender (or were blocked by them). The blocked person's message text (up to 140 chars) lands on the blocker's lock screen.

## Repro
A blocks B; both are in group G with push enabled. B posts in G -> A gets "G: B: <text>" push.

## Fix
Add `not exists (user_blocks in either direction between member and sender)` to the recipient query of both triggers (create or replace, same signature, same grants). Additive, no behaviour change for unblocked members.

## Acceptance criteria
- Message from B in shared group creates no coach_notifications row for A (either block direction); other members still get one.

## Notes log
- 2026-12-29 00:45 patcher: applied. Verified in rolled-back txns on group 16717f81: no block -> A and C notified; A blocks S -> only C; S blocks C -> only A. No residue (0 test msgs/subs/blocks).
- 2026-12-29 00:00 verifier: DONE. Verified twice on demo group 3edb217e (rolled back, 0 residue): msg no block -> A,M,P; A blocks S -> M,P; S blocks P -> A,M; join no block -> A,P,S; A blocks M joining -> P,S; M blocks P -> A,S.
