create table public.teachers (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text,
  email       text not null,
  created_at  timestamptz not null default now()
);

create function public.handle_new_teacher()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.teachers (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_teacher();

create table public.exams (
  id                  uuid primary key default gen_random_uuid(),
  teacher_id          uuid not null references public.teachers (id) on delete cascade,
  title               text not null check (length(title) between 1 and 200),
  class_name          text not null check (length(class_name) between 1 and 100),
  code                text not null unique,
  duration_minutes    int  not null check (duration_minutes between 1 and 600),
  results_email       text not null,
  allow_early_submit  boolean not null default false,
  language            text not null default 'en' check (language in ('en', 'fr')),
  status              text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  created_at          timestamptz not null default now()
);

create index exams_teacher_id_idx on public.exams (teacher_id);

create table public.exam_secrets (
  exam_id               uuid primary key references public.exams (id) on delete cascade,
  unlock_password_hash  text not null
);

create table public.sessions (
  id                  uuid primary key default gen_random_uuid(),
  exam_id             uuid not null references public.exams (id) on delete cascade,
  student_name        text not null check (length(student_name) between 1 and 120),
  class_name          text not null check (length(class_name) between 1 and 100),
  student_email       text not null check (length(student_email) between 3 and 254),
  status              text not null default 'writing' check (status in ('writing', 'locked', 'submitted')),
  started_at          timestamptz,
  ends_at             timestamptz,
  extra_minutes       int not null default 0 check (extra_minutes between 0 and 600),
  word_count          int not null default 0,
  last_saved_at       timestamptz,
  last_seen_at        timestamptz,
  submitted_at        timestamptz,
  submit_type         text check (submit_type in ('time_up', 'early', 'forced', 'server_sweep')),
  pdf_path            text,
  emailed_teacher_at  timestamptz,
  emailed_student_at  timestamptz,
  created_at          timestamptz not null default now()
);

create unique index sessions_exam_email_key on public.sessions (exam_id, lower(student_email));
create index sessions_exam_id_idx on public.sessions (exam_id);
create index sessions_sweep_idx on public.sessions (ends_at) where status <> 'submitted';

create table public.session_private (
  session_id          uuid primary key references public.sessions (id) on delete cascade,
  session_token_hash  text not null,
  content_json        jsonb
);

create table public.events (
  id          bigint generated always as identity primary key,
  session_id  uuid not null references public.sessions (id) on delete cascade,
  exam_id     uuid not null references public.exams (id) on delete cascade,
  type        text not null check (type in (
                'started', 'locked', 'unlocked_by_password', 'unlocked_by_teacher',
                'unlock_failed', 'rejoined', 'paste_blocked', 'extra_time_added',
                'submitted', 'email_failed'
              )),
  reason      text,
  created_at  timestamptz not null default now()
);

create index events_session_id_idx on public.events (session_id, created_at);
create index events_exam_id_idx on public.events (exam_id);

alter table public.teachers        enable row level security;
alter table public.exams           enable row level security;
alter table public.exam_secrets    enable row level security;
alter table public.sessions        enable row level security;
alter table public.session_private enable row level security;
alter table public.events          enable row level security;

revoke all on public.teachers, public.exams, public.exam_secrets,
              public.sessions, public.session_private, public.events
  from anon, authenticated;

grant select, update        on public.teachers to authenticated;
grant select, insert, update, delete on public.exams to authenticated;
grant select                on public.sessions to authenticated;
grant select                on public.events   to authenticated;

create policy "teachers: read own profile" on public.teachers
  for select to authenticated using (id = (select auth.uid()));

create policy "teachers: update own profile" on public.teachers
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "exams: owner can read" on public.exams
  for select to authenticated using (teacher_id = (select auth.uid()));

create policy "exams: owner can create" on public.exams
  for insert to authenticated with check (teacher_id = (select auth.uid()));

create policy "exams: owner can update" on public.exams
  for update to authenticated
  using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));

create policy "exams: owner can delete" on public.exams
  for delete to authenticated using (teacher_id = (select auth.uid()));

create policy "sessions: exam owner can read" on public.sessions
  for select to authenticated using (
    exists (
      select 1 from public.exams e
      where e.id = sessions.exam_id and e.teacher_id = (select auth.uid())
    )
  );

create policy "events: exam owner can read" on public.events
  for select to authenticated using (
    exists (
      select 1 from public.exams e
      where e.id = events.exam_id and e.teacher_id = (select auth.uid())
    )
  );

alter publication supabase_realtime add table public.sessions, public.events;
