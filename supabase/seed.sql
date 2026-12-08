-- ============================================================================
-- 교육노트 — 시작 데이터 (다현 님 실제 수업 기준: 광동고 고2 · 의정부고 고1)
-- 점수·학생은 언제든 선생님 화면에서 고치거나 지울 수 있습니다.
-- 학부모 코드는 아래 insert 에서 자동 생성됩니다.
-- ============================================================================

-- 반/학생 ---------------------------------------------------------------
do $$
declare
  v_school text;
  v_class  text;
  v_name   text;
  v_pairs  text[][] := array[
    ['광동고',   '국어 A반', '김하늘'],
    ['광동고',   '국어 A반', '박서준'],
    ['광동고',   '국어 A반', '이지민'],
    ['광동고',   '국어 A반', '최유진'],
    ['광동고',   '국어 A반', '정민준'],
    ['의정부고', '국어 B반', '김도윤'],
    ['의정부고', '국어 B반', '이서윤'],
    ['의정부고', '국어 B반', '박하준'],
    ['의정부고', '국어 B반', '최지우']
  ];
  i int;
begin
  for i in 1 .. array_length(v_pairs, 1) loop
    v_school := v_pairs[i][1];
    v_class  := v_pairs[i][2];
    v_name   := v_pairs[i][3];

    if not exists (select 1 from public.students
                    where name = v_name and class_name = v_class and school = v_school) then
      insert into public.students (name, school, class_name, parent_code)
      values (v_name, v_school, v_class, public.new_parent_code());
    end if;
  end loop;
end $$;

-- 과제 -----------------------------------------------------------------
insert into public.assignments (school, class_name, subject, title, short, range_text, memo, due_at)
select * from (values
  ('광동고', '국어 A반', '국어', '현대시 3편 감상문 쓰기', '현대시 감상문',
   '교재 p.42~57 · 진달래꽃 / 서시 / 자화상',
   '시마다 인상 깊은 구절을 하나씩 인용하고, 왜 인상적이었는지 세 줄 이상 써 오세요.',
   (date_trunc('day', (now() at time zone 'Asia/Seoul')) + interval '1 day 22 hours') at time zone 'Asia/Seoul'),
  ('광동고', '국어 A반', '국어', '문법 단원 문제 30제 풀기', '문법 문제 30제',
   '교재 p.58~71 (1~30번)',
   '틀린 문제는 표시해 두고 다음 수업에서 함께 봅니다.',
   (date_trunc('day', (now() at time zone 'Asia/Seoul')) + interval '4 days 22 hours') at time zone 'Asia/Seoul'),
  ('의정부고', '국어 B반', '국어', '소설 단편 독후감 쓰기', '독후감',
   '프린트 2-1 · 「소나기」',
   '인상 깊은 장면 하나를 골라 두 문단으로 정리해 오세요.',
   (date_trunc('day', (now() at time zone 'Asia/Seoul')) + interval '2 days 22 hours') at time zone 'Asia/Seoul')
) as v(school, class_name, subject, title, short, range_text, memo, due_at)
where not exists (
  select 1 from public.assignments a where a.title = v.title and a.class_name = v.class_name
);

-- 점수 (예시) -----------------------------------------------------------
insert into public.scores (student_id, subject, exam_name, exam_date, score, total, comment)
select s.id, v.subject, v.exam_name, v.exam_date::date, v.score, v.total, v.comment
from (values
  ('광동고', '국어 A반', '김하늘', '국어', '2학기 중간고사', current_date - 20,  92, 100, '현대시 문항 정확도가 높아요.'),
  ('광동고', '국어 A반', '김하늘', '문학', '문학 단원평가',   current_date - 6,   88, 100, '서술형 감점만 줄이면 됩니다.'),
  ('광동고', '국어 A반', '박서준', '국어', '2학기 중간고사', current_date - 20,  78, 100, '비문학 독해 시간 배분 연습 필요.'),
  ('의정부고','국어 B반', '김도윤', '국어', '2학기 중간고사', current_date - 18,  85, 100, '')
) as v(school, class_name, name, subject, exam_name, exam_date, score, total, comment)
join public.students s
  on s.name = v.name and s.class_name = v.class_name and s.school = v.school
where not exists (
  select 1 from public.scores sc
   where sc.student_id = s.id and sc.exam_name = v.exam_name and sc.subject = v.subject
);
