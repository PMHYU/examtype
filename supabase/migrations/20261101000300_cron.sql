create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.examtype_call_cron(p_path text)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := rtrim(btrim((select decrypted_secret from vault.decrypted_secrets where name = 'examtype_app_url'), E' \t\r\n'), '/') || p_path,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || btrim((select decrypted_secret from vault.decrypted_secrets where name = 'examtype_cron_secret'), E' \t\r\n')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$;

revoke execute on function public.examtype_call_cron(text) from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname in ('examtype-sweep', 'examtype-cleanup');

select cron.schedule('examtype-sweep', '* * * * *', $$ select public.examtype_call_cron('/api/cron/sweep'); $$);
select cron.schedule('examtype-cleanup', '0 3 * * *', $$ select public.examtype_call_cron('/api/cron/cleanup'); $$);
