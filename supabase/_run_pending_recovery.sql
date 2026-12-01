-- =============================================================
-- 밀린 마이그레이션 한 번에 실행 (복구 후 SQL Editor에 통째로 붙여넣기)
--
-- 사용법: Supabase 대시보드 → SQL Editor → 이 파일 전체 붙여넣기 → Run.
-- 안전성: 모든 문이 idempotent(if not exists / create ... if not exists /
--         drop policy if exists) 이라 여러 번 실행해도 데이터가 중복/손상되지 않음.
-- 전제: mou_schema.sql 이 이미 실행되어 mou_* 테이블과 mou_is_admin() 함수가 존재.
-- 주의: 여기에는 "구조 변경(DDL)"만 포함. 데이터 시드(mou_seed / mou_staff_seed /
--       mou_tasks_seed / committee / denver / dedupe / renumber)는 포함하지 않음.
--       (재실행 시 중복 위험 → 필요 시 Table Editor로 데이터 확인 후 개별 실행)
-- =============================================================

-- ── 06: 공항 교통 차량에 인솔자/봉사자 칸 ─────────────────────
alter table public.mou_transport_trips
  add column if not exists leader text,
  add column if not exists volunteer text;

-- ── 07: 골프 클럽 렌탈 여부 (+$65) ───────────────────────────
alter table public.mou_participants
  add column if not exists golf_rental boolean default false;

-- ── 08: 동반자 골프 클럽 렌탈 여부 (+$65) ────────────────────
alter table public.mou_participants
  add column if not exists companion_golf_rental boolean default false;

-- ── 09: 개회식 자리배치 테이블 + RLS ────────────────────────
create table if not exists public.mou_seating_tables (
  id uuid primary key default gen_random_uuid(),
  label text,
  kind text default 'normal',        -- normal | staff | vip
  capacity int default 8,
  occupant_ids uuid[] default '{}',
  sort_order int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.mou_seating_tables enable row level security;
drop policy if exists mou_seating_tables_admin_all on public.mou_seating_tables;
create policy mou_seating_tables_admin_all on public.mou_seating_tables
  for all to authenticated
  using (public.mou_is_admin()) with check (public.mou_is_admin());

-- ── 10: 골프 팀 기타(외부) 골퍼 직접입력 컬럼 ────────────────
alter table public.mou_golf_teams
  add column if not exists extra_members text[] default '{}';

-- ── event_places: 교류회 추천 장소 테이블 + RLS + 초기 12곳 ──
create table if not exists public.event_places (
  id uuid primary key default gen_random_uuid(),
  category text default 'Pub',       -- Pub | Restaurant | 기타
  name text not null,
  address text,
  url text,
  region text,
  sort_order int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.event_places enable row level security;
drop policy if exists event_places_read on public.event_places;
create policy event_places_read on public.event_places for select using (true);
drop policy if exists event_places_admin_write on public.event_places;
create policy event_places_admin_write on public.event_places
  for all to authenticated
  using (public.mou_is_admin()) with check (public.mou_is_admin());

insert into public.event_places (category, name, address, sort_order)
select v.category, v.name, v.address, v.so
from (values
  ('Pub', 'Angelo''s Taverna - Littleton', 'Angelo''s Taverna, Littleton, CO', 1),
  ('Pub', 'Postino', '830 Colorado Blvd, Denver, CO 80206', 2),
  ('Pub', 'Family', '2760 S Havana St Unit R-S, Aurora, CO 80014', 3),
  ('Pub', 'Funny Plus', '2779 S Parker Rd, Aurora, CO 80014', 4),
  ('Pub', '땡술', '2222 S Havana St E, Aurora, CO 80014', 5),
  ('Pub', '54thirty Rooftop', '1475 California St, Denver, CO 80202', 6),
  ('Pub', 'Prost Brewing Company', 'Prost Brewing Company, Denver, CO', 7),
  ('Restaurant', 'Seoul BBQ', '2080 S Havana St, Aurora, CO 80014', 8),
  ('Restaurant', 'Tofu House (소공동)', '2353 S Havana St # D1, Aurora, CO 80014', 9),
  ('Restaurant', 'Yong Gung', '2040 S Havana St, Aurora, CO 80014', 10),
  ('Restaurant', 'Paik''s noodle (홍콩반점)', '12101 E Iliff Ave Ste K, Aurora, CO 80014', 11),
  ('Restaurant', 'ViewHouse', '7101 S Clinton St, Centennial, CO 80112', 12)
) as v(category, name, address, so)
where not exists (select 1 from public.event_places p where p.name = v.name);

-- ── PostgREST 스키마 캐시 갱신 (새 컬럼 즉시 반영) ───────────
notify pgrst, 'reload schema';

-- =============================================================
-- 실행 후 검증 (아래를 따로 Run 해서 결과 확인)
-- =============================================================
-- select column_name from information_schema.columns
--   where table_name = 'mou_participants'
--     and column_name in ('golf_rental','companion_golf_rental');   -- 2행이면 OK
-- select to_regclass('public.mou_seating_tables') as seating,
--        to_regclass('public.event_places')       as places;        -- 둘 다 non-null 이면 OK
-- select count(*) as places_count from public.event_places;          -- 12(또는 그 이상)
