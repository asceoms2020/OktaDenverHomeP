-- =============================================================
-- Denver OKTA 겨울 MT — 신청/관리 스키마
-- 새 프로젝트(wiwlgzxvwntduazrcgha) SQL Editor 에 통째로 붙여넣고 Run.
-- 모두 idempotent(재실행 안전). 관리자 판별 함수 public.is_admin() 선행 필요
-- (newproj_01_schema.sql 에서 생성됨).
-- =============================================================

-- ── 설정 (단일 행: 정원·회비·접수여부·공지) ───────────────────
create table if not exists public.mt_settings (
  id uuid primary key default gen_random_uuid(),
  capacity int default 20,       -- 정원 (관리자 수정)
  fee int default 350,           -- 회비(USD) / 3박4일
  is_open boolean default true,  -- 신청 접수 열림 여부
  title text,                    -- 행사 제목(옵션)
  notice text,                   -- 공지(옵션)
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.mt_settings enable row level security;
drop policy if exists mt_settings_read on public.mt_settings;
create policy mt_settings_read on public.mt_settings for select using (true);
drop policy if exists mt_settings_admin_write on public.mt_settings;
create policy mt_settings_admin_write on public.mt_settings
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 설정 기본 1행 (없을 때만)
insert into public.mt_settings (capacity, fee, is_open, title)
select 20, 350, true, 'Denver OKTA 겨울 MT 2027'
where not exists (select 1 from public.mt_settings);

-- ── 신청자 (회원 셀프 신청 + 관리자 관리, 명단 비공개) ─────────
create table if not exists public.mt_participants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text,
  email text,
  phone text,
  ski boolean default false,            -- 스키 참가 여부
  onsen boolean default false,          -- 온천 참가 여부
  companion_count int default 0,        -- 동반자 수
  notes text,                           -- 특이사항
  status text default 'active',         -- active | cancelled
  payment_received boolean default false,
  payment_checked_by text,
  payment_checked_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
-- 1인 1신청 (upsert 키)
create unique index if not exists mt_participants_user_id_key
  on public.mt_participants (user_id);

alter table public.mt_participants enable row level security;

-- insert: 로그인 회원이 "본인 행"만
drop policy if exists mt_participants_insert_self on public.mt_participants;
create policy mt_participants_insert_self on public.mt_participants
  for insert to authenticated
  with check (user_id = auth.uid());

-- select: 본인 행 또는 관리자 (명단은 관리자만)
drop policy if exists mt_participants_select_own_or_admin on public.mt_participants;
create policy mt_participants_select_own_or_admin on public.mt_participants
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- update: 본인 행 또는 관리자
drop policy if exists mt_participants_update_own_or_admin on public.mt_participants;
create policy mt_participants_update_own_or_admin on public.mt_participants
  for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- delete: 관리자만 (회원 취소는 status='cancelled' update 로 처리)
drop policy if exists mt_participants_delete_admin on public.mt_participants;
create policy mt_participants_delete_admin on public.mt_participants
  for delete to authenticated
  using (public.is_admin());

-- ── 공개 집계 함수 (명단은 숨기고 숫자만 노출) ────────────────
-- security definer 라 RLS 를 우회해 전체 신청 수를 셀 수 있음.
create or replace function public.mt_signup_counts()
returns json language sql security definer stable set search_path = public as $$
  select json_build_object(
    'active',    c.active,
    'capacity',  s.capacity,
    'confirmed', least(c.active, s.capacity),
    'waitlist',  greatest(0, c.active - s.capacity),
    'is_open',   s.is_open
  )
  from (select count(*)::int as active
        from public.mt_participants where status = 'active') c
  cross join (
    select coalesce((select capacity from public.mt_settings order by created_at limit 1), 20) as capacity,
           coalesce((select is_open  from public.mt_settings order by created_at limit 1), true) as is_open
  ) s;
$$;
grant execute on function public.mt_signup_counts() to anon, authenticated;

-- 본인 신청 순번(1-based, 신청순). 확정/대기 판단용. 신청 없으면 null.
create or replace function public.mt_my_rank()
returns int language sql security definer stable set search_path = public as $$
  select case
    when me.created_at is null then null
    else (select count(*)::int from public.mt_participants p
          where p.status = 'active' and p.created_at <= me.created_at)
  end
  from (select created_at from public.mt_participants
        where user_id = auth.uid() and status = 'active' limit 1) me;
$$;
grant execute on function public.mt_my_rank() to authenticated;

-- PostgREST 스키마 캐시 갱신
notify pgrst, 'reload schema';
