-- Issue 0005: unused RPC that ignored friends_can_view_summary. Revoke; function kept for rollback.
revoke execute on function public.get_friends_leaderboard(integer) from public, anon, authenticated;
