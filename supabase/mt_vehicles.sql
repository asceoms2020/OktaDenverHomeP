-- =============================================================
-- Denver OKTA 겨울 MT — 도착/출발 + 차량 배정 스키마
-- 새 프로젝트(wiwlgzxvwntduazrcgha) SQL Editor 에 통째로 붙여넣고 Run.
-- 모두 idempotent(재실행 안전). 선행: public.is_admin() (newproj_01_schema.sql),
--        public.mt_participants (mt_schema.sql).
-- =============================================================

-- ── (1) 참가자 도착/출발 일정 (datetime-local 문자열로 저장) ──────
alter table public.mt_participants add column if not exists arrival_at  text;
alter table public.mt_participants add column if not exists departure_at text;

-- ── (2) 차량 (관리자가 추가: 운전자·탑승 인원) ───────────────────
create table if not exists public.mt_vehicles (
  id uuid primary key default gen_random_uuid(),
  label text not null,                 -- 예: 1호차
  driver_name text,                    -- 운전자
  capacity int default 4,              -- 탑승 가능 인원(운전자 포함)
  sort_order int default 0,
  notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.mt_vehicles enable row level security;

-- 읽기: 로그인 회원 (배정표에 이름 노출 → anon 제외)
drop policy if exists mt_vehicles_read on public.mt_vehicles;
create policy mt_vehicles_read on public.mt_vehicles
  for select to authenticated using (true);

-- 쓰기: 관리자만
drop policy if exists mt_vehicles_admin_write on public.mt_vehicles;
create policy mt_vehicles_admin_write on public.mt_vehicles
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ── (3) 차량 배정 (날짜별: 2/19·2/20·2/21·2/22) ─────────────────
-- passenger_name 을 비정규화 저장 → 회원 조회 시 타인의 mt_participants
-- 행을 읽지 않아도 이름 표시 가능(동반자·비회원 운전자 자유 입력 허용).
create table if not exists public.mt_vehicle_assignments (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.mt_vehicles(id) on delete cascade,
  day text not null,                   -- '2/19' | '2/20' | '2/21' | '2/22'
  participant_id uuid references public.mt_participants(id) on delete set null,
  passenger_name text not null,        -- 표시용 이름
  sort_order int default 0,
  created_at timestamptz default now()
);
alter table public.mt_vehicle_assignments enable row level security;

drop policy if exists mt_va_read on public.mt_vehicle_assignments;
create policy mt_va_read on public.mt_vehicle_assignments
  for select to authenticated using (true);

drop policy if exists mt_va_admin_write on public.mt_vehicle_assignments;
create policy mt_va_admin_write on public.mt_vehicle_assignments
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create index if not exists mt_va_day_idx     on public.mt_vehicle_assignments (day);
create index if not exists mt_va_vehicle_idx on public.mt_vehicle_assignments (vehicle_id);

-- PostgREST 스키마 캐시 갱신
notify pgrst, 'reload schema';
