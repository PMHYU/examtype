create function public.start_session(p_session_id uuid, p_duration_minutes int)
returns setof public.sessions
language sql
set search_path = ''
as $$
  update public.sessions
     set started_at   = now(),
         ends_at      = now() + make_interval(mins => p_duration_minutes + extra_minutes),
         status       = 'writing',
         last_seen_at = now()
   where id = p_session_id
     and started_at is null
     and status <> 'submitted'
  returning *;
$$;

create function public.add_extra_time(p_session_id uuid, p_minutes int)
returns setof public.sessions
language sql
set search_path = ''
as $$
  update public.sessions
     set extra_minutes = extra_minutes + p_minutes,
         ends_at       = ends_at + make_interval(mins => p_minutes)
   where id = p_session_id
     and status <> 'submitted'
     and extra_minutes + p_minutes between 0 and 600
  returning *;
$$;

revoke execute on function public.start_session(uuid, int) from public, anon, authenticated;
revoke execute on function public.add_extra_time(uuid, int) from public, anon, authenticated;
grant execute on function public.start_session(uuid, int) to service_role;
grant execute on function public.add_extra_time(uuid, int) to service_role;
