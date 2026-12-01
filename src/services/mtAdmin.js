import { supabase, getAuthenticatedClient } from '../lib/supabaseClient';

/**
 * Denver OKTA 겨울 MT — Supabase CRUD 서비스
 * - 공개 읽기(설정·집계)는 anon 클라이언트(supabase) 사용
 * - 신청(본인 행) 및 관리자 작업은 인증 클라이언트(getAuthenticatedClient) 사용
 *   (mt_participants 명단은 RLS 로 관리자/본인만 접근 가능)
 */
const db = () => getAuthenticatedClient();

// ---------- 공개 읽기 ----------

// 설정(정원·회비·접수여부·공지) — 단일 행
export const fetchMtSettings = async () => {
  const { data, error } = await supabase
    .from('mt_settings')
    .select('*')
    .order('created_at', { ascending: true })
    .limit(1);
  if (error) throw error;
  return data && data[0] ? data[0] : null;
};

// 신청 현황 집계(명단 없이 숫자만): { active, capacity, confirmed, waitlist, is_open }
export const fetchSignupCounts = async () => {
  const { data, error } = await supabase.rpc('mt_signup_counts');
  if (error) throw error;
  return data || { active: 0, capacity: 20, confirmed: 0, waitlist: 0, is_open: true };
};

// ---------- 회원 셀프 신청 ----------

// 본인 신청 행 로드(없으면 null)
export const fetchMySignup = async (userId) => {
  if (!userId) return null;
  const { data, error } = await db()
    .from('mt_participants')
    .select('*')
    .eq('user_id', userId)
    .limit(1);
  if (error) throw error;
  return data && data[0] ? data[0] : null;
};

// 신청 생성/수정 (user_id 기준 upsert — 재제출 시 본인 행 수정)
export const upsertMySignup = async (payload) => {
  const row = { ...payload, status: 'active', updated_at: new Date().toISOString() };
  const { data, error } = await db()
    .from('mt_participants')
    .upsert(row, { onConflict: 'user_id' })
    .select('*')
    .limit(1);
  if (error) throw error;
  return data && data[0] ? data[0] : null;
};

// 본인 순번(신청순, 1-based). 확정/대기 판단용. 신청 없으면 null.
export const fetchMyRank = async () => {
  const { data, error } = await db().rpc('mt_my_rank');
  if (error) throw error;
  return data; // int or null
};

// 신청 취소 (소프트 — status=cancelled)
export const cancelMySignup = async (id) => {
  const { error } = await db()
    .from('mt_participants')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
};

// ---------- 관리자 ----------

// 설정 수정
export const updateMtSettings = async (id, patch) => {
  const { error } = await db()
    .from('mt_settings')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
};

// 전체 신청자(관리자) — 신청순(created_at asc)
export const fetchParticipants = async () => {
  const { data, error } = await db()
    .from('mt_participants')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
};

// 납부 토글 (납부완료 + 확인자 + 시각 기록)
export const setMtPaymentReceived = async (p, received, adminName) => {
  const patch = received
    ? {
        payment_received: true,
        payment_checked_by: adminName || '관리자',
        payment_checked_at: new Date().toISOString(),
      }
    : {
        payment_received: false,
        payment_checked_by: null,
        payment_checked_at: null,
      };
  const { error } = await db()
    .from('mt_participants')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', p.id);
  if (error) throw error;
  return patch;
};

// 신청자 삭제(관리자)
export const deleteParticipant = async (id) => {
  const { error } = await db().from('mt_participants').delete().eq('id', id);
  if (error) throw error;
};

// 관리자가 참가자 상태 복원/변경(대기 관리 등)
export const setParticipantStatus = async (id, status) => {
  const { error } = await db()
    .from('mt_participants')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
};
