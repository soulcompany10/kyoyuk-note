-- ============================================================================
-- 교육노트 (kyoyuk-note) — 스키마 v4 마이그레이션
-- 선생님별 여러 반 + 반별 공지·공통 숙제 피드(단톡방 스타일)
--
-- 적용 순서: schema.sql(v2) → schema-v3-multi-teacher.sql(v3) → 이 파일(v4).
--   * classes      : 선생님이 자기 코드 안에서 반을 직접 개설·관리
--   * class_notices: 반별 공지 피드 (텍스트 + 사진 1장)
--   * 공지는 그 반 학생 전원 + 그 반 학부모 화면에만 보인다 (다른 반·다른 선생님 X)
-- ============================================================================

-- ------------------------------------------------------------------ 1. 반

create table if not exists public.classes (
  id         uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  name       text not null,
  school     text default '',
  created_at timestamptz not null default now(),
  unique (teacher_id, name)
);

alter table public.classes enable row level security;
revoke all on public.classes from anon, authenticated;

create index if not exists classes_teacher_idx on public.classes (teacher_id, name);

-- 기존 학생·과제의 반 이름을 반 목록으로 옮겨 둔다 (기존 데이터 보존)
insert into public.classes (teacher_id, name, school)
select s.teacher_id, s.class_name, coalesce(max(s.school), '')
  from public.students s
 group by s.teacher_id, s.class_name
on conflict (teacher_id, name) do nothing;

insert into public.classes (teacher_id, name, school)
select a.teacher_id, a.class_name, coalesce(max(a.school), '')
  from public.assignments a
 group by a.teacher_id, a.class_name
on conflict (teacher_id, name) do nothing;

-- ------------------------------------------------------------------ 2. 반 공지

create table if not exists public.class_notices (
  id         uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  class_name text not null,
  body       text not null default '',
  image_url  text default '',
  created_at timestamptz not null default now()
);

alter table public.class_notices enable row level security;
revoke all on public.class_notices from anon, authenticated;

create index if not exists class_notices_idx
  on public.class_notices (teacher_id, class_name, created_at desc);

-- ------------------------------------------------------------------ 3. 반 RPC

create or replace function public.teacher_add_class(
  p_code text, p_pin text, p_name text, p_school text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers; v_name text := left(trim(coalesce(p_name, '')), 40); v_id uuid;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if v_name = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;
  if exists (select 1 from public.classes c
              where c.teacher_id = v_t.id and lower(c.name) = lower(v_name)) then
    return jsonb_build_object('ok', false, 'error', 'dup');
  end if;
  -- 학생으로만 존재하던 반 이름과도 겹치지 않게
  if exists (select 1 from public.students s
              where s.teacher_id = v_t.id and lower(s.class_name) = lower(v_name)) then
    return jsonb_build_object('ok', false, 'error', 'dup');
  end if;

  insert into public.classes (teacher_id, name, school)
  values (v_t.id, v_name, coalesce(trim(p_school), ''))
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'name', v_name,
                            'school', coalesce(trim(p_school), ''));
end $$;

create or replace function public.teacher_delete_class(p_code text, p_pin text, p_name text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers; v_name text := trim(coalesce(p_name, ''));
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;

  if exists (select 1 from public.students s
              where s.teacher_id = v_t.id and s.class_name = v_name)
     or exists (select 1 from public.assignments a
                 where a.teacher_id = v_t.id and a.class_name = v_name)
     or exists (select 1 from public.class_notices n
                 where n.teacher_id = v_t.id and n.class_name = v_name) then
    return jsonb_build_object('ok', false, 'error', 'in_use');
  end if;

  delete from public.classes c where c.teacher_id = v_t.id and c.name = v_name;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ 4. 공지 RPC

create or replace function public.teacher_add_notice(
  p_code text, p_pin text, p_class text, p_body text, p_image text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers; v_cls text := trim(coalesce(p_class, '')); v_id uuid;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if v_cls = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;
  if coalesce(trim(p_body), '') = '' and coalesce(trim(p_image), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;
  if not exists (select 1 from public.classes c where c.teacher_id = v_t.id and c.name = v_cls)
     and not exists (select 1 from public.students s where s.teacher_id = v_t.id and s.class_name = v_cls) then
    return jsonb_build_object('ok', false, 'error', 'class');
  end if;

  insert into public.class_notices (teacher_id, class_name, body, image_url)
  values (v_t.id, v_cls, coalesce(trim(p_body), ''), coalesce(trim(p_image), ''))
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.teacher_delete_notice(p_code text, p_pin text, p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t public.teachers;
begin
  v_t := public.auth_teacher(p_code, p_pin);
  if v_t.id is null then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  delete from public.class_notices where id = p_id and teacher_id = v_t.id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ 5. 조회 RPC 확장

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
    'classes', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.name)
        from public.classes c
       where c.teacher_id = v_t.id), '[]'::jsonb),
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
       where sc.teacher_id = v_t.id), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.created_at desc)
        from public.class_notices n
       where n.teacher_id = v_t.id), '[]'::jsonb)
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
       where sc.student_id = v_student.id), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', n.id, 'body', n.body, 'image_url', n.image_url,
               'created_at', n.created_at) order by n.created_at desc)
        from public.class_notices n
       where n.teacher_id = v_student.teacher_id
         and n.class_name = v_student.class_name), '[]'::jsonb)
  );
end $$;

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
       where sc.student_id = v_student.id), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', n.id, 'body', n.body, 'image_url', n.image_url,
               'created_at', n.created_at) order by n.created_at desc)
        from public.class_notices n
       where n.teacher_id = v_student.teacher_id
         and n.class_name = v_student.class_name), '[]'::jsonb)
  );
end $$;

-- ------------------------------------------------------------------ 6. 권한

revoke all on function public.teacher_add_class(text, text, text, text) from public;
revoke all on function public.teacher_delete_class(text, text, text) from public;
revoke all on function public.teacher_add_notice(text, text, text, text, text) from public;
revoke all on function public.teacher_delete_notice(text, text, uuid) from public;

grant execute on function public.teacher_add_class(text, text, text, text) to anon, authenticated;
grant execute on function public.teacher_delete_class(text, text, text) to anon, authenticated;
grant execute on function public.teacher_add_notice(text, text, text, text, text) to anon, authenticated;
grant execute on function public.teacher_delete_notice(text, text, uuid) to anon, authenticated;

-- ------------------------------------------------------------------ 7. 실시간 신호

drop trigger if exists events_on_class_notices on public.class_notices;
create trigger events_on_class_notices after insert or update or delete on public.class_notices
  for each row execute function public.emit_event();

drop trigger if exists events_on_classes on public.classes;
create trigger events_on_classes after insert or update or delete on public.classes
  for each row execute function public.emit_event();
