-- =============================================================
-- Denver OKTA 겨울 MT — 장비/활동 설문 확장 컬럼
-- 새 프로젝트(wiwlgzxvwntduazrcgha) SQL Editor 에 통째로 붙여넣고 Run.
-- 모두 idempotent(재실행 안전). 선행: public.mt_participants (mt_schema.sql).
-- 기존 self/admin RLS 가 그대로 적용됨(컬럼 추가만).
-- =============================================================

-- 눈 액티비티: 'ski' | 'board' | 'sled' | 'none'  (기존 ski boolean 과 병행)
alter table public.mt_participants add column if not exists snow_activity text;

-- 장비 렌탈 필요 여부 + 렌탈 사이즈(모두 범위/라벨 문자열 — 민감정보 숫자 저장 안 함)
alter table public.mt_participants add column if not exists rental_needed boolean default false;
alter table public.mt_participants add column if not exists rental_height text;   -- 키 범위 라벨
alter table public.mt_participants add column if not exists rental_weight text;   -- 몸무게 범위 라벨
alter table public.mt_participants add column if not exists boot_size    text;    -- 발/부츠 사이즈 라벨

-- PostgREST 스키마 캐시 갱신
notify pgrst, 'reload schema';
