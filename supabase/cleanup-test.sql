-- ============================================================================
-- 교육노트 — 검증용 테스트 데이터 정리
-- End-to-End 검증(제출 → 검사 → 학부모 열람)에 쓴 것만 지웁니다.
-- 학생을 지우면 그 학생의 제출물·점수도 함께 지워집니다(on delete cascade).
-- ============================================================================

delete from public.students
 where name in ('테스트학생', '테스트 학생');

delete from public.assignments
 where title like '테스트%';

-- 스토리지에 올라간 테스트 사진(학생 id 폴더)은 Storage > homework-photos 에서 지웁니다.
select
  (select count(*) from public.students)    as students,
  (select count(*) from public.assignments) as assignments,
  (select count(*) from public.submissions) as submissions,
  (select count(*) from public.scores)      as scores;
