# Overnight log

- 2026-12-29 00:10 #0001 patcher: lock social_groups.photo_url to project avatars bucket (constraint + RPC regex), migration 20270208000000
- 2026-12-29 00:20 #0003 patcher: replace recursive social_group_members select policy (42P17), migration 20270208000100
- 2026-12-29 00:45 #0004 patcher: group message/join pushes skip blocked pairs (App Store 1.2), migration 20270208000200
- 2026-12-29 01:00 #0030 patcher: allow apns: endpoints in push_subscriptions checks (native iOS push was never registering), migration 20270208000300
- 2026-12-29 01:05 #0005 patcher: revoke unused get_friends_leaderboard (privacy leak), migration 20270208000400
- 23:58 0002 Log screen: log a drink for an earlier time (now/30m/1h/custom today or yesterday) (builder)
- 23:59 compliance: audit pass 1 filed 0014-0022, METADATA.md draft, REVIEW.md updated (05b5deb)
- 2026-12-29 01:30 #0006 patcher: demo fixture auto-restore (demo_fixtures snapshot + hourly demo_restore, 2 h grace), migration 20270208000500
- 2026-12-29 00:05 compliance: 0033/0034 filed (4e38357), REVIEW.md SDK note (c64c334), REVIEW.md demo recreation per 0006 (3404b75)
- 2026-12-29 00:10 compliance: 0021 item 4 support goal copy
- 00:02 0016 Save logged plain water to Apple Health; accurate Health card copy + disconnect guidance (builder)
- 2026-12-29 00:20 compliance: filed 0037 declared age range (builder)
- 2026-12-29 00:25 compliance: accepted 0016, METADATA/REVIEW updated for Health water write
- 2026-12-29 01:50 #0015 patcher: PostHog before_send scrubs tokens/codes/ids from URLs; drop gender from signed_up
- 2026-12-29 00:35 compliance: accepted 0015
- 00:08 0033 Native Core NFC tag writing in the iOS app; no third-party app needed; secure-chip text behind Advanced (builder)
- 2026-12-29 00:55 compliance: accepted 0033, REVIEW.md row 4
- 2026-12-29 00:09 patcher 0014: coach AI consent gate + withdraw toggle, coach_settings.ai_consent_at (migration 20270208000600)
