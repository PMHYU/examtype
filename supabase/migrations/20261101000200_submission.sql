alter table public.sessions
  add column email_attempts   int not null default 0,
  add column email_error      text,
  add column delivery_lock_at timestamptz;

update public.sessions
   set status        = 'submitted',
       submitted_at  = coalesce(submitted_at, ends_at),
       submit_type   = coalesce(submit_type, 'server_sweep')
 where status <> 'submitted'
   and ends_at < now();

update public.sessions
   set email_attempts = 3,
       email_error    = 'Submitted before email delivery was set up (use Retry email to send)'
 where status = 'submitted';

insert into storage.buckets (id, name, public)
values ('pdfs', 'pdfs', false)
on conflict (id) do nothing;

create function public.claim_delivery(p_session_id uuid)
returns setof public.sessions
language sql
set search_path = ''
as $$
  update public.sessions
     set email_attempts   = email_attempts + 1,
         delivery_lock_at = now()
   where id = p_session_id
     and status = 'submitted'
     and (emailed_teacher_at is null or emailed_student_at is null)
     and email_attempts < 3
     and (delivery_lock_at is null or delivery_lock_at < now() - interval '3 minutes')
  returning *;
$$;

revoke execute on function public.claim_delivery(uuid) from public, anon, authenticated;
grant execute on function public.claim_delivery(uuid) to service_role;
