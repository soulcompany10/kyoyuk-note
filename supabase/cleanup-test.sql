-- ============================================================================
-- 교육노트 — 검증용 테스트 데이터 정리
-- End-to-End 검증(선생님 코드 분리 · 반별 공지 · 제출 → 검사 → 학부모 열람)에
-- 쓴 것만 지웁니다.
--   * 선생님 행을 지우면 그 선생님의 반·학생·과제·제출·점수·공지가 함께 지워집니다.
--   * 스토리지 사진은 대시보드 → Storage → homework-photos 에서 폴더째 지웁니다.
-- ============================================================================

-- 검증용으로 만든 과제/학생 (다현 님 계정에서 지운 것)
delete from public.assignments a
 where a.title like '테스트%'
    or a.title = '다중 선생님 확인용 과제';

delete from public.students s
 where s.name in ('테스트학생', '테스트 학생', '격리확인생');

-- 검증용으로 만든 선생님 계정 (코드를 직접 적어 주세요)
-- delete from public.teachers where teacher_code in ('테스트코드1', '테스트코드2');

-- 테스트 선생님 코드로 남은 것을 한 번에 지우려면 아래처럼 이름으로 찾습니다.
delete from public.teachers t
 where t.name like '%테스트%' or t.name like '테스트%';

select
  (select count(*) from public.teachers)       as teachers,
  (select count(*) from public.classes)        as classes,
  (select count(*) from public.students)       as students,
  (select count(*) from public.assignments)    as assignments,
  (select count(*) from public.submissions)    as submissions,
  (select count(*) from public.scores)         as scores,
  (select count(*) from public.class_notices)  as notices;
