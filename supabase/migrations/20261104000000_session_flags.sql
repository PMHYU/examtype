alter table public.sessions
  add column no_lock boolean not null default false;
