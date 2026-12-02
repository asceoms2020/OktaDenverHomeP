-- =============================================================
-- 새 프로젝트(wiwlgzxvwntduazrcgha) 보강 — RLS 수정/누락 테이블
-- SQL Editor 에 통째로 붙여넣고 Run. 모두 idempotent(재실행 안전).
-- 선행: newproj_01_schema.sql 의 public.is_admin() 가 이미 있어야 함.
-- =============================================================

-- ── (D) profiles 본인 행 INSERT 허용 ─────────────────────────
-- 프로필은 보통 handle_new_user 트리거가 생성하지만, 트리거가 행을
-- 못 만든 예외 상황에서 클라이언트(ProfileEditModal)가 본인 행을
-- 직접 생성할 수 있도록 INSERT 정책을 둔다. (id = auth.uid() 로 제한)
drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

-- ── (C) 교류회 추천 장소 event_places ────────────────────────
-- 공개 읽기 / 관리자만 추가·수정·삭제. 관리자 판별은 public.is_admin().
create table if not exists public.event_places (
  id uuid primary key default gen_random_uuid(),
  category text default 'Pub',     -- Pub | Restaurant | 기타
  name text not null,
  address text,
  url text,                        -- 직접 링크(있으면 우선). 없으면 이름+주소로 구글맵 검색
  region text,
  sort_order int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.event_places enable row level security;

-- 읽기: 누구나(비로그인 포함)
drop policy if exists event_places_read on public.event_places;
create policy event_places_read on public.event_places for select using (true);

-- 쓰기: 관리자만
drop policy if exists event_places_admin_write on public.event_places;
create policy event_places_admin_write on public.event_places
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 초기 데이터 (이름 기준, 있으면 건너뜀)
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

-- PostgREST 스키마 캐시 갱신
notify pgrst, 'reload schema';
