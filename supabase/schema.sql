-- ============================================================================
-- 교육노트 (kyoyuk-note) — Supabase 스키마 v2
-- 숙제 제출 · 검사 + 과목별 테스트 점수 + 학부모 열람
--
-- 접근 원칙
--   * 테이블은 RLS 로 anon 직접 접근을 전부 막고, SECURITY DEFINER 함수(RPC)로만
--     필요한 만큼만 돌려준다.
--   * 학부모는 학생별 고유 코드(parent_code)로 자기 자녀의 것만 본다.
--   * 선생님 기능은 PIN 을 인자로 받아 함수 안에서 검증한다.
--   * events 테이블만 anon 이 읽을 수 있고, 값은 "무엇이 바뀌었다"는 신호뿐이다.
--     화면은 신호를 받으면 자기 권한으로 RPC 를 다시 불러 갱신한다(실시간).
-- ============================================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ 테이블

create table if not exists public.assignments (
  id          uuid primary key default gen_random_uuid(),
  school      text not null default '',
  class_name  text not null,
  subject     text not null default '국어',
  title       text not null,
  short       text default '',
  range_text  text default '',
  memo        text default '',
  due_at      timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists public.students (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  school       text not null default '',
  class_name   text not null,
  parent_code  text not null unique,
  created_at   timestamptz not null default now()
);

create table if not exists public.submissions (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.students(id) on delete cascade,
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  status        text not null default 'submitted',   -- submitted / resubmitted
  memo          text default '',
  photo_url     text default '',
  submitted_at  timestamptz not null default now(),
  check_status  text not null default 'pending',     -- pending / checked / redo
  feedback      text default '',
  checked_at    timestamptz,
  unique (student_id, assignment_id)
);

create table if not exists public.scores (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  subject    text not null,
  exam_name  text not null,
  exam_date  date not null default current_date,
  score      numeric,
  total      numeric default 100,
  comment    text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  key   text primary key,
  value text not null
);

-- ★ 선생님 PIN 기본값 (README 참고: 바꾸려면 아래 값만 수정)
insert into public.app_settings (key, value)
values ('teacher_pin', '1234')
on conflict (key) do nothing;

-- 실시간 신호용 (개인정보 없음: 무엇이 바뀌었는지 종류만)
create table if not exists public.events (
  id   bigserial primary key,
  kind text not null,
  at   timestamptz not null default now()
);
create index if not exists events_at_idx on public.events (at);

-- ------------------------------------------------------------------ RLS

alter table public.assignments  enable row level security;
alter table public.students     enable row level security;
alter table public.submissions  enable row level security;
alter table public.scores       enable row level security;
alter table public.app_settings enable row level security;

-- 데이터 테이블은 anon 정책을 만들지 않는다 = 직접 SELECT/INSERT 불가 (RPC 전용)
alter table public.events enable row level security;
drop policy if exists "events read anon" on public.events;
create policy "events read anon" on public.events
  for select to anon, authenticated using (true);

revoke all on public.assignments, public.students, public.submissions,
              public.scores, public.app_settings from anon, authenticated;
grant select on public.events to anon, authenticated;

-- ------------------------------------------------------------------ 공통

create or replace function public.pin_ok(p_pin text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.app_settings
     where key = 'teacher_pin' and value = coalesce(trim(p_pin), '')
  );
$$;

create or replace function public.new_parent_code()
returns text
language sql volatile as $$
  select upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 3)) || '-' ||
         upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 3));
$$;

-- ------------------------------------------------------------------ 선생님

create or replace function public.teacher_pin_ok(p_pin text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', public.pin_ok(p_pin));
$$;

create or replace function public.teacher_data(p_pin text)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;

  return jsonb_build_object(
    'ok', true,
    'assignments', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.class_name, a.due_at nulls last, a.created_at)
        from public.assignments a), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.class_name, s.name)
        from public.students s), '[]'::jsonb),
    'submissions', coalesce((
      select jsonb_agg(to_jsonb(x)) from public.submissions x), '[]'::jsonb),
    'scores', coalesce((
      select jsonb_agg(to_jsonb(sc) order by sc.exam_date desc, sc.created_at desc)
        from public.scores sc), '[]'::jsonb)
  );
end $$;

create or replace function public.teacher_check(
  p_pin text, p_submission uuid, p_check_status text, p_feedback text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if p_check_status not in ('pending', 'checked', 'redo') then
    return jsonb_build_object('ok', false, 'error', 'status');
  end if;

  update public.submissions
     set check_status = p_check_status,
         feedback     = coalesce(trim(p_feedback), ''),
         checked_at   = case when p_check_status = 'pending' then null else now() end
   where id = p_submission;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_add_assignment(
  p_pin text, p_class text, p_school text, p_subject text, p_title text,
  p_short text default '', p_range text default '', p_memo text default '',
  p_due timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if coalesce(trim(p_title), '') = '' or coalesce(trim(p_class), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  insert into public.assignments (school, class_name, subject, title, short, range_text, memo, due_at)
  values (coalesce(trim(p_school), ''), trim(p_class), coalesce(nullif(trim(p_subject), ''), '국어'),
          trim(p_title), coalesce(trim(p_short), ''), coalesce(trim(p_range), ''),
          coalesce(trim(p_memo), ''), p_due)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.teacher_add_student(
  p_pin text, p_name text, p_class text, p_school text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_code text;
begin
  if not public.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_class), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  loop
    v_code := public.new_parent_code();
    exit when not exists (select 1 from public.students where parent_code = v_code);
  end loop;

  insert into public.students as s (name, school, class_name, parent_code)
  values (trim(p_name), coalesce(trim(p_school), ''), trim(p_class), v_code)
  returning s.id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'parent_code', v_code);
end $$;

create or replace function public.teacher_add_score(
  p_pin text, p_student uuid, p_subject text, p_exam_name text,
  p_exam_date date default current_date, p_score numeric default null,
  p_total numeric default 100, p_comment text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if coalesce(trim(p_subject), '') = '' or coalesce(trim(p_exam_name), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  insert into public.scores (student_id, subject, exam_name, exam_date, score, total, comment)
  values (p_student, trim(p_subject), trim(p_exam_name), coalesce(p_exam_date, current_date),
          p_score, coalesce(p_total, 100), coalesce(trim(p_comment), ''))
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.teacher_delete_score(p_pin text, p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  delete from public.scores where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_delete_assignment(p_pin text, p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  delete from public.assignments where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_delete_student(p_pin text, p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  delete from public.students where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ 학생

create or replace function public.student_roster()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(t order by t->>'class_name', t->>'name'), '[]'::jsonb)
    from (
      select jsonb_build_object(
               'id', s.id, 'name', s.name,
               'class_name', s.class_name, 'school', s.school) as t
        from public.students s
    ) q;
$$;

create or replace function public.student_board(p_student uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_student public.students;
begin
  select * into v_student from public.students where id = p_student;
  if v_student.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  return jsonb_build_object(
    'ok', true,
    'student', jsonb_build_object(
      'id', v_student.id, 'name', v_student.name,
      'class_name', v_student.class_name, 'school', v_student.school),
    'assignments', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.due_at nulls last, a.created_at)
        from public.assignments a
       where a.class_name = v_student.class_name), '[]'::jsonb),
    'submissions', coalesce((
      select jsonb_agg(to_jsonb(x))
        from public.submissions x
       where x.student_id = v_student.id), '[]'::jsonb),
    'scores', coalesce((
      select jsonb_agg(to_jsonb(sc) order by sc.exam_date desc, sc.created_at desc)
        from public.scores sc
       where sc.student_id = v_student.id), '[]'::jsonb)
  );
end $$;

create or replace function public.student_submit(
  p_student uuid, p_assignment uuid, p_memo text default '', p_photo text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ok boolean;
begin
  select exists (
    select 1
      from public.students s
      join public.assignments a on a.class_name = s.class_name
     where s.id = p_student and a.id = p_assignment
  ) into v_ok;

  if not v_ok then
    return jsonb_build_object('ok', false, 'error', 'mismatch');
  end if;
  if coalesce(trim(p_memo), '') = '' and coalesce(trim(p_photo), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  insert into public.submissions as sub
        (student_id, assignment_id, status, memo, photo_url, submitted_at, check_status, feedback, checked_at)
  values (p_student, p_assignment, 'submitted', coalesce(trim(p_memo), ''),
          coalesce(trim(p_photo), ''), now(), 'pending', '', null)
  on conflict (student_id, assignment_id) do update
     set status       = 'resubmitted',
         memo         = coalesce(trim(excluded.memo), ''),
         photo_url    = case when coalesce(trim(excluded.photo_url), '') = ''
                             then sub.photo_url else excluded.photo_url end,
         submitted_at = now(),
         check_status = 'pending',
         feedback     = '',
         checked_at   = null;

  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ 학부모

create or replace function public.parent_view(p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_student public.students;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  if v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  select * into v_student from public.students where parent_code = v_code;
  if v_student.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  return jsonb_build_object(
    'ok', true,
    'student', jsonb_build_object(
      'name', v_student.name, 'class_name', v_student.class_name,
      'school', v_student.school),
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'title', a.title, 'short', a.short, 'subject', a.subject,
               'class_name', a.class_name, 'due_at', a.due_at) order by a.due_at nulls last, a.created_at)
        from public.assignments a
       where a.class_name = v_student.class_name), '[]'::jsonb),
    'submissions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'assignment_id', x.assignment_id,
               'submitted_at', x.submitted_at,
               'check_status', x.check_status,
               'feedback', x.feedback,
               'checked_at', x.checked_at))
        from public.submissions x
       where x.student_id = v_student.id), '[]'::jsonb),
    'scores', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', sc.id, 'subject', sc.subject, 'exam_name', sc.exam_name,
               'exam_date', sc.exam_date, 'score', sc.score, 'total', sc.total,
               'comment', sc.comment) order by sc.exam_date desc, sc.created_at desc)
        from public.scores sc
       where sc.student_id = v_student.id), '[]'::jsonb)
  );
end $$;

-- ------------------------------------------------------------------ 권한

revoke all on function public.pin_ok(text) from public;
revoke all on function public.teacher_data(text) from public;
revoke all on function public.teacher_pin_ok(text) from public;
revoke all on function public.teacher_check(text, uuid, text, text) from public;
revoke all on function public.teacher_add_assignment(text, text, text, text, text, text, text, text, timestamptz) from public;
revoke all on function public.teacher_add_student(text, text, text, text) from public;
revoke all on function public.teacher_add_score(text, uuid, text, text, date, numeric, numeric, text) from public;
revoke all on function public.teacher_delete_score(text, uuid) from public;
revoke all on function public.teacher_delete_assignment(text, uuid) from public;
revoke all on function public.teacher_delete_student(text, uuid) from public;
revoke all on function public.student_roster() from public;
revoke all on function public.student_board(uuid) from public;
revoke all on function public.student_submit(uuid, uuid, text, text) from public;
revoke all on function public.parent_view(text) from public;

grant execute on function public.teacher_pin_ok(text) to anon, authenticated;
grant execute on function public.teacher_data(text) to anon, authenticated;
grant execute on function public.teacher_check(text, uuid, text, text) to anon, authenticated;
grant execute on function public.teacher_add_assignment(text, text, text, text, text, text, text, text, timestamptz) to anon, authenticated;
grant execute on function public.teacher_add_student(text, text, text, text) to anon, authenticated;
grant execute on function public.teacher_add_score(text, uuid, text, text, date, numeric, numeric, text) to anon, authenticated;
grant execute on function public.teacher_delete_score(text, uuid) to anon, authenticated;
grant execute on function public.teacher_delete_assignment(text, uuid) to anon, authenticated;
grant execute on function public.teacher_delete_student(text, uuid) to anon, authenticated;
grant execute on function public.student_roster() to anon, authenticated;
grant execute on function public.student_board(uuid) to anon, authenticated;
grant execute on function public.student_submit(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.parent_view(text) to anon, authenticated;

-- ------------------------------------------------------------------ 실시간

create or replace function public.emit_event()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.events (kind) values (tg_table_name || ':' || lower(tg_op));
  delete from public.events where at < now() - interval '3 hours';
  return null;
end $$;

drop trigger if exists events_on_submissions on public.submissions;
create trigger events_on_submissions after insert or update or delete on public.submissions
  for each row execute function public.emit_event();

drop trigger if exists events_on_scores on public.scores;
create trigger events_on_scores after insert or update or delete on public.scores
  for each row execute function public.emit_event();

drop trigger if exists events_on_assignments on public.assignments;
create trigger events_on_assignments after insert or update or delete on public.assignments
  for each row execute function public.emit_event();

drop trigger if exists events_on_students on public.students;
create trigger events_on_students after insert or update or delete on public.students
  for each row execute function public.emit_event();

-- Realtime publication 에 events 추가 (이미 있으면 무시)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'events'
  ) then
    alter publication supabase_realtime add table public.events;
  end if;
end $$;

-- ------------------------------------------------------------------ 스토리지

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homework-photos', 'homework-photos', true, 5242880,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif'];

drop policy if exists "homework photo upload" on storage.objects;
create policy "homework photo upload" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'homework-photos');
