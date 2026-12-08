-- ============================================================================
-- 교육노트 (kyoyuk-note) — 스키마 v3 마이그레이션
-- 여러 선생님이 각자 고유 코드로 자기 반·학생·과제·점수판을 완전히 분리 운영
--
-- 적용 순서: schema.sql(v2) → 이 파일(v3). 기존 데이터는 그대로 보존됩니다.
--   * teachers 테이블 신설 (teacher_code / name / subject / pin)
--   * assignments · students · submissions · scores · events 에 teacher_id 연결
--   * 기존 데이터는 기본 선생님(DAHYEON · 강다현 · 국어 · 기존 PIN)으로 연결
--   * 모든 SECURITY DEFINER RPC 가 (선생님 코드 + PIN) 을 검증한 뒤 그 선생님 범위만
--     조회·수정한다. 다른 선생님의 행은 읽지도, 고치지도 못한다.
-- ============================================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ 1. teachers

create table if not exists public.teachers (
  id           uuid primary key default gen_random_uuid(),
  teacher_code text not null unique,
  name         text not null,
  subject      text not null default '기타',
  pin          text not null,
  created_at   timestamptz not null default now()
);

alter table public.teachers enable row level security;
revoke all on public.teachers from anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'teachers_code_fmt') then
    alter table public.teachers
      add constraint teachers_code_fmt check (teacher_code ~ '^[A-Z0-9]{4,12}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'teachers_pin_len') then
    alter table public.teachers
      add constraint teachers_pin_len check (char_length(pin) between 4 and 24);
  end if;
end $$;

-- ------------------------------------------------------------------ 2. teacher_id 연결

alter table public.assignments add column if not exists teacher_id uuid references public.teachers(id) on delete cascade;
alter table public.students    add column if not exists teacher_id uuid references public.teachers(id) on delete cascade;
alter table public.submissions add column if not exists teacher_id uuid references public.teachers(id) on delete cascade;
alter table public.scores      add column if not exists teacher_id uuid references public.teachers(id) on delete cascade;
alter table public.events      add column if not exists teacher_id uuid;

-- 기본 선생님(다현 님) — 기존 PIN 을 그대로 가져옵니다.
insert into public.teachers (teacher_code, name, subject, pin)
select 'DAHYEON', '강다현', '국어',
       coalesce(nullif((select value from public.app_settings where key = 'teacher_pin'), ''), '1234')
where not exists (select 1 from public.teachers where teacher_code = 'DAHYEON');

-- 기존 데이터를 기본 선생님에게 연결
update public.assignments a
   set teacher_id = (select id from public.teachers where teacher_code = 'DAHYEON')
 where a.teacher_id is null;

update public.students s
   set teacher_id = (select id from public.teachers where teacher_code = 'DAHYEON')
 where s.teacher_id is null;

update public.submissions x
   set teacher_id = s.teacher_id
  from public.students s
 where s.id = x.student_id and x.teacher_id is null;

update public.scores sc
   set teacher_id = s.teacher_id
  from public.students s
 where s.id = sc.student_id and sc.teacher_id is null;

alter table public.assignments alter column teacher_id set not null;
alter table public.students    alter column teacher_id set not null;
alter table public.submissions alter column teacher_id set not null;
alter table public.scores      alter column teacher_id set not null;

create index if not exists assignments_teacher_idx on public.assignments (teacher_id);
create index if not exists students_teacher_idx    on public.students (teacher_id);
create index if not exists submissions_teacher_idx on public.submissions (teacher_id);
create index if not exists scores_teacher_idx      on public.scores (teacher_id);
create index if not exists events_teacher_idx      on public.events (teacher_id);

-- ------------------------------------------------------------------ 3. 이전 함수 정리

drop function if exists public.teacher_pin_ok(text);
drop function if exists public.teacher_data(text);
drop function if exists public.teacher_check(text, uuid, text, text);
drop function if exists public.teacher_set_pin(text, text);
drop function if exists public.teacher_add_assignment(text, text, text, text, text, text, text, text, timestamptz);
drop function if exists public.teacher_add_student(text, text, text, text);
drop function if exists public.teacher_add_score(text, uuid, text, text, date, numeric, numeric, text);
drop function if exists public.teacher_delete_score(text, uuid);
drop function if exists public.teacher_delete_assignment(text, uuid);
drop function if exists public.teacher_delete_student(text, uuid);
drop function if exists public.student_roster();
drop function if exists public.pin_ok(text);

-- ------------------------------------------------------------------ 4. 공통 도우미

-- 선생님 코드 정규화 (공백 제거 + 대문자)
create or replace function public.norm_teacher_code(p_code text)
returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'));
$$;

-- 코드 + PIN 이 맞는 선생님 행을 돌려준다 (내부 전용 · anon 실행 권한 없음)
create or replace function public.auth_teacher(p_code text, p_pin text)
returns public.teachers
language sql stable security definer set search_path = public as $$
  select t.*
    from public.teachers t
   where t.teacher_code = public.norm_teacher_code(p_code)
     and t.pin = coalesce(trim(p_pin), '');
$$;

revoke all on function public.auth_teacher(text, text) from public;
revoke all on function public.norm_teacher_code(text) from public;

-- 새 선생님 코드 6자리 (혼동하기 쉬운 0/O/1/I/L 제외)
--   pgcrypto 는 Supabase 에서 extensions 스키마에 있으므로 search_path 에 함께 넣는다.
create or replace function public.new_teacher_code()
returns text
language sql volatile security definer set search_path = public, extensions as $$
  with c as (
    select array['A','B','C','D','E','F','G','H','J','K','M','N',
                 'P','Q','R','S','T','U','V','W','X','Y','Z',
                 '2','3','4','5','6','7','8','9'] as a
  )
  select string_agg((a)[1 + (get_byte(gen_random_bytes(1), 0) % array_length(a, 1))], '')
    from c, generate_series(1, 6);
$$;

revoke all on function public.new_teacher_code() from public;

-- ------------------------------------------------------------------ 5. 선생님 가입 · 로그인

create or replace function public.teacher_signup(
  p_name text, p_subject text default '기타', p_pin text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name text := left(trim(coalesce(p_name, '')), 40);
  v_subj text := left(coalesce(nullif(trim(coalesce(p_subject, '')), ''), '기타'), 20);
  v_pin  text := trim(coalesce(p_pin, ''));
  v_code text;
begin
  if v_name = '' then
    return jsonb_build_object('ok', false, 'error', 'name');
  end if;
  if char_length(v_pin) < 4 or char_length(v_pin) > 24 then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  -- 공개 사이트 스팸 방지용 상한 (필요하면 올리세요)
  if (select count(*) from public.teachers) >= 500 then
    return jsonb_build_object('ok', false, 'error', 'limit');
  end if;

  loop
    v_code := public.new_teacher_code();
    exit when not exists (select 1 from public.teachers where teacher_code = v_code);
  end loop;

  insert into public.teachers (teacher_code, name, subject, pin)
  values (v_code, v_name, v_subj, v_pin);

  return jsonb_build_object('ok', true, 'teacher_code', v_code,
                            'name', v_name, 'subject', v_subj);
end $$;

create or replace function public.teacher_login(p_code text, p_pin text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t public.teachers;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  return jsonb_build_object('ok', true, 'teacher',
    jsonb_build_object('teacher_code', v_t.teacher_code, 'name', v_t.name, 'subject', v_t.subject));
end $$;

create or replace function public.teacher_set_pin(p_code text, p_pin text, p_new_pin text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers; v_new text := trim(coalesce(p_new_pin, ''));
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if char_length(v_new) < 4 or char_length(v_new) > 24 then
    return jsonb_build_object('ok', false, 'error', 'new_pin');
  end if;
  update public.teachers set pin = v_new where id = v_t.id;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ 6. 선생님 데이터 (분리 조회)

create or replace function public.teacher_data(p_code text, p_pin text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t public.teachers;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;

  return jsonb_build_object(
    'ok', true,
    'teacher', jsonb_build_object(
      'teacher_code', v_t.teacher_code, 'name', v_t.name, 'subject', v_t.subject),
    'assignments', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.class_name, a.due_at nulls last, a.created_at)
        from public.assignments a
       where a.teacher_id = v_t.id), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.class_name, s.name)
        from public.students s
       where s.teacher_id = v_t.id), '[]'::jsonb),
    'submissions', coalesce((
      select jsonb_agg(to_jsonb(x))
        from public.submissions x
       where x.teacher_id = v_t.id), '[]'::jsonb),
    'scores', coalesce((
      select jsonb_agg(to_jsonb(sc) order by sc.exam_date desc, sc.created_at desc)
        from public.scores sc
       where sc.teacher_id = v_t.id), '[]'::jsonb)
  );
end $$;

-- ------------------------------------------------------------------ 7. 선생님 쓰기 (전부 자기 반영 범위만)

create or replace function public.teacher_check(
  p_code text, p_pin text, p_submission uuid, p_check_status text, p_feedback text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if p_check_status not in ('pending', 'checked', 'redo') then
    return jsonb_build_object('ok', false, 'error', 'status');
  end if;

  update public.submissions
     set check_status = p_check_status,
         feedback     = coalesce(trim(p_feedback), ''),
         checked_at   = case when p_check_status = 'pending' then null else now() end
   where id = p_submission
     and teacher_id = v_t.id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_add_assignment(
  p_code text, p_pin text, p_class text, p_school text, p_subject text, p_title text,
  p_short text default '', p_range text default '', p_memo text default '',
  p_due timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers; v_id uuid;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if coalesce(trim(p_title), '') = '' or coalesce(trim(p_class), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  insert into public.assignments (teacher_id, school, class_name, subject, title, short, range_text, memo, due_at)
  values (v_t.id, coalesce(trim(p_school), ''), trim(p_class),
          coalesce(nullif(trim(p_subject), ''), v_t.subject),
          trim(p_title), coalesce(trim(p_short), ''), coalesce(trim(p_range), ''),
          coalesce(trim(p_memo), ''), p_due)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.teacher_add_student(
  p_code text, p_pin text, p_name text, p_class text, p_school text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers; v_id uuid; v_code text;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_class), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  loop
    v_code := public.new_parent_code();
    exit when not exists (select 1 from public.students where parent_code = v_code);
  end loop;

  insert into public.students as s (teacher_id, name, school, class_name, parent_code)
  values (v_t.id, trim(p_name), coalesce(trim(p_school), ''), trim(p_class), v_code)
  returning s.id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'parent_code', v_code);
end $$;

create or replace function public.teacher_add_score(
  p_code text, p_pin text, p_student uuid, p_subject text, p_exam_name text,
  p_exam_date date default current_date, p_score numeric default null,
  p_total numeric default 100, p_comment text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers; v_id uuid;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if coalesce(trim(p_subject), '') = '' or coalesce(trim(p_exam_name), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;
  if not exists (select 1 from public.students where id = p_student and teacher_id = v_t.id) then
    return jsonb_build_object('ok', false, 'error', 'mismatch');
  end if;

  insert into public.scores (teacher_id, student_id, subject, exam_name, exam_date, score, total, comment)
  values (v_t.id, p_student, trim(p_subject), trim(p_exam_name),
          coalesce(p_exam_date, current_date), p_score, coalesce(p_total, 100),
          coalesce(trim(p_comment), ''))
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.teacher_delete_score(p_code text, p_pin text, p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  delete from public.scores where id = p_id and teacher_id = v_t.id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_delete_assignment(p_code text, p_pin text, p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  delete from public.assignments where id = p_id and teacher_id = v_t.id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_delete_student(p_code text, p_pin text, p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  delete from public.students where id = p_id and teacher_id = v_t.id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ 8. 학생

create or replace function public.student_roster(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t public.teachers;
begin
  select * into v_t from public.teachers
   where teacher_code = public.norm_teacher_code(p_code);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'code');
  end if;

  return jsonb_build_object(
    'ok', true,
    'teacher', jsonb_build_object(
      'teacher_code', v_t.teacher_code, 'name', v_t.name, 'subject', v_t.subject),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'name', s.name,
               'class_name', s.class_name, 'school', s.school)
             order by s.class_name, s.name)
        from public.students s
       where s.teacher_id = v_t.id), '[]'::jsonb)
  );
end $$;

create or replace function public.student_board(p_student uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_student public.students; v_t public.teachers;
begin
  select * into v_student from public.students where id = p_student;
  if v_student.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  select * into v_t from public.teachers where id = v_student.teacher_id;

  return jsonb_build_object(
    'ok', true,
    'student', jsonb_build_object(
      'id', v_student.id, 'name', v_student.name,
      'class_name', v_student.class_name, 'school', v_student.school,
      'teacher_code', v_t.teacher_code, 'teacher_name', v_t.name, 'teacher_subject', v_t.subject),
    'assignments', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.due_at nulls last, a.created_at)
        from public.assignments a
       where a.teacher_id = v_student.teacher_id
         and a.class_name = v_student.class_name), '[]'::jsonb),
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
declare v_ok boolean; v_tid uuid;
begin
  select s.teacher_id into v_tid
    from public.students s
    join public.assignments a
      on a.class_name = s.class_name and a.teacher_id = s.teacher_id
   where s.id = p_student and a.id = p_assignment;

  if v_tid is null then
    return jsonb_build_object('ok', false, 'error', 'mismatch');
  end if;
  if coalesce(trim(p_memo), '') = '' and coalesce(trim(p_photo), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  insert into public.submissions as sub
        (teacher_id, student_id, assignment_id, status, memo, photo_url, submitted_at,
         check_status, feedback, checked_at)
  values (v_tid, p_student, p_assignment, 'submitted', coalesce(trim(p_memo), ''),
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

-- ------------------------------------------------------------------ 9. 학부모

create or replace function public.parent_view(p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_student public.students;
  v_t public.teachers;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  if v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  select * into v_student from public.students where parent_code = v_code;
  if v_student.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  select * into v_t from public.teachers where id = v_student.teacher_id;

  return jsonb_build_object(
    'ok', true,
    'student', jsonb_build_object(
      'name', v_student.name, 'class_name', v_student.class_name,
      'school', v_student.school,
      'teacher_name', v_t.name, 'teacher_subject', v_t.subject),
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'title', a.title, 'short', a.short, 'subject', a.subject,
               'class_name', a.class_name, 'due_at', a.due_at) order by a.due_at nulls last, a.created_at)
        from public.assignments a
       where a.teacher_id = v_student.teacher_id
         and a.class_name = v_student.class_name), '[]'::jsonb),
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

-- ------------------------------------------------------------------ 10. 권한 (RPC 만 anon 실행)

revoke all on function public.teacher_signup(text, text, text) from public;
revoke all on function public.teacher_login(text, text) from public;
revoke all on function public.teacher_set_pin(text, text, text) from public;
revoke all on function public.teacher_data(text, text) from public;
revoke all on function public.teacher_check(text, text, uuid, text, text) from public;
revoke all on function public.teacher_add_assignment(text, text, text, text, text, text, text, text, text, timestamptz) from public;
revoke all on function public.teacher_add_student(text, text, text, text, text) from public;
revoke all on function public.teacher_add_score(text, text, uuid, text, text, date, numeric, numeric, text) from public;
revoke all on function public.teacher_delete_score(text, text, uuid) from public;
revoke all on function public.teacher_delete_assignment(text, text, uuid) from public;
revoke all on function public.teacher_delete_student(text, text, uuid) from public;
revoke all on function public.student_roster(text) from public;
revoke all on function public.student_board(uuid) from public;
revoke all on function public.student_submit(uuid, uuid, text, text) from public;
revoke all on function public.parent_view(text) from public;
revoke all on function public.new_parent_code() from public;

grant execute on function public.teacher_signup(text, text, text) to anon, authenticated;
grant execute on function public.teacher_login(text, text) to anon, authenticated;
grant execute on function public.teacher_set_pin(text, text, text) to anon, authenticated;
grant execute on function public.teacher_data(text, text) to anon, authenticated;
grant execute on function public.teacher_check(text, text, uuid, text, text) to anon, authenticated;
grant execute on function public.teacher_add_assignment(text, text, text, text, text, text, text, text, text, timestamptz) to anon, authenticated;
grant execute on function public.teacher_add_student(text, text, text, text, text) to anon, authenticated;
grant execute on function public.teacher_add_score(text, text, uuid, text, text, date, numeric, numeric, text) to anon, authenticated;
grant execute on function public.teacher_delete_score(text, text, uuid) to anon, authenticated;
grant execute on function public.teacher_delete_assignment(text, text, uuid) to anon, authenticated;
grant execute on function public.teacher_delete_student(text, text, uuid) to anon, authenticated;
grant execute on function public.student_roster(text) to anon, authenticated;
grant execute on function public.student_board(uuid) to anon, authenticated;
grant execute on function public.student_submit(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.parent_view(text) to anon, authenticated;

-- ------------------------------------------------------------------ 11. 실시간 신호에 선생님 구분 추가

create or replace function public.emit_event()
returns trigger
language plpgsql security definer set search_path = public as $$
declare v_row jsonb; v_tid uuid;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_tid := nullif(v_row->>'teacher_id', '')::uuid;
  insert into public.events (kind, teacher_id)
  values (tg_table_name || ':' || lower(tg_op), v_tid);
  delete from public.events where at < now() - interval '3 hours';
  return null;
end $$;
