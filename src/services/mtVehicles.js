import { getAuthenticatedClient } from '../lib/supabaseClient';

/**
 * Denver OKTA 겨울 MT — 차량/배정 CRUD 서비스
 * - 모든 호출은 인증 클라이언트(getAuthenticatedClient) 사용.
 *   읽기도 회원 Bearer 토큰으로 호출해야 RLS(authenticated select) 통과.
 * - 쓰기는 RLS 상 is_admin() 만 허용(비관리자가 호출하면 거부됨).
 */
const db = () => getAuthenticatedClient();

// MT 차량 배정 날짜 키 (일정과 동일)
export const MT_DAYS = ['2/19', '2/20', '2/21', '2/22'];

// ---------- 차량 ----------

export const fetchVehicles = async () => {
  const { data, error } = await db()
    .from('mt_vehicles')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
};

export const createVehicle = async (patch) => {
  const { data, error } = await db()
    .from('mt_vehicles')
    .insert({
      label: patch.label,
      driver_name: patch.driver_name || null,
      capacity: Number(patch.capacity) || 4,
      sort_order: Number(patch.sort_order) || 0,
      notes: patch.notes || null,
    })
    .select('*')
    .limit(1);
  if (error) throw error;
  return data && data[0] ? data[0] : null;
};

export const updateVehicle = async (id, patch) => {
  const { error } = await db()
    .from('mt_vehicles')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
};

export const deleteVehicle = async (id) => {
  // on delete cascade 로 해당 차량의 모든 배정도 함께 삭제됨
  const { error } = await db().from('mt_vehicles').delete().eq('id', id);
  if (error) throw error;
};

// ---------- 배정 ----------

// 전체 배정 로드(날짜·차량으로 클라이언트에서 그룹)
export const fetchAssignments = async () => {
  const { data, error } = await db()
    .from('mt_vehicle_assignments')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
};

export const addAssignment = async ({ vehicle_id, day, participant_id, passenger_name }) => {
  const { data, error } = await db()
    .from('mt_vehicle_assignments')
    .insert({
      vehicle_id,
      day,
      participant_id: participant_id || null,
      passenger_name,
    })
    .select('*')
    .limit(1);
  if (error) throw error;
  return data && data[0] ? data[0] : null;
};

export const removeAssignment = async (id) => {
  const { error } = await db().from('mt_vehicle_assignments').delete().eq('id', id);
  if (error) throw error;
};
