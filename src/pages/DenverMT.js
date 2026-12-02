import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  fetchMtSettings, fetchSignupCounts, fetchMySignup, fetchMyRank,
  upsertMySignup, cancelMySignup, updateMtSettings, fetchParticipants,
  setMtPaymentReceived, deleteParticipant, setParticipantStatus,
} from '../services/mtAdmin';

const EPIC_URL = 'https://www.epicpass.com/passes/epic-day-pass.aspx';

const SCHEDULE = [
  { d: '2/19 (금)', t: '모여서 이동', sub: '덴버 출발 → 이동' },
  { d: '2/20 (토)', t: 'Keystone 스키장', sub: '스키 / 스키장 타운 구경' },
  { d: '2/21 (일)', t: '온천', sub: 'Glenwood Springs 온천' },
  { d: '2/22 (월)', t: '복귀', sub: '컴백' },
];

// ---- 스타일 ----
const wrap = { maxWidth: 920, margin: '0 auto', padding: '110px 20px 80px', color: '#1f2a37' };
const card = { border: '1px solid rgba(17,24,39,0.1)', borderRadius: 16, background: '#fff', padding: 20, marginBottom: 20, boxShadow: '0 4px 16px rgba(17,24,39,0.05)' };
const h2 = { fontSize: '1.2rem', fontWeight: 800, margin: '0 0 12px' };
const input = { padding: '10px 12px', border: '1px solid rgba(17,24,39,0.16)', borderRadius: 10, fontSize: '0.95rem', outline: 'none', width: '100%', boxSizing: 'border-box' };
const primaryBtn = { padding: '12px 22px', border: 'none', borderRadius: 999, background: 'linear-gradient(45deg,#2ecc71,#27ae60)', color: '#fff', fontWeight: 800, cursor: 'pointer', fontSize: '1rem' };
const ghostBtn = { padding: '10px 16px', border: '1px solid rgba(17,24,39,0.2)', borderRadius: 999, background: '#fff', color: '#374151', fontWeight: 700, cursor: 'pointer' };
const pill = (bg, fg) => ({ display: 'inline-block', padding: '4px 12px', borderRadius: 999, background: bg, color: fg, fontWeight: 800, fontSize: '0.85rem' });

const DenverMT = () => {
  const { user, userProfile, isAdmin } = useAuth();

  const [settings, setSettings] = useState(null);
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [posterOk, setPosterOk] = useState(true);

  const [mine, setMine] = useState(null);
  const [myRank, setMyRank] = useState(null);
  const [form, setForm] = useState({ ski: false, onsen: false, companion_count: 0, notes: '' });
  const [saving, setSaving] = useState(false);

  const [participants, setParticipants] = useState([]);
  const [settingsForm, setSettingsForm] = useState({ capacity: 20, fee: 350, is_open: true, notice: '' });

  const adminName = userProfile?.full_name_ko || userProfile?.full_name_en || user?.email || '관리자';

  const loadPublic = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([fetchMtSettings(), fetchSignupCounts()]);
      setSettings(s);
      setCounts(c);
      if (s) setSettingsForm({ capacity: s.capacity ?? 20, fee: s.fee ?? 350, is_open: !!s.is_open, notice: s.notice || '' });
    } catch (e) {
      setMsg(`불러오기 실패: ${e.message}`);
    }
  }, []);

  const loadMine = useCallback(async () => {
    if (!user) { setMine(null); setMyRank(null); return; }
    try {
      const row = await fetchMySignup(user.id);
      setMine(row);
      if (row && row.status === 'active') {
        setForm({ ski: !!row.ski, onsen: !!row.onsen, companion_count: row.companion_count || 0, notes: row.notes || '' });
        try { setMyRank(await fetchMyRank()); } catch { setMyRank(null); }
      } else {
        setMyRank(null);
      }
    } catch (e) {
      setMsg(`신청 정보 불러오기 실패: ${e.message}`);
    }
  }, [user]);

  const loadAdmin = useCallback(async () => {
    if (!isAdmin) return;
    try { setParticipants(await fetchParticipants()); }
    catch (e) { setMsg(`명단 불러오기 실패: ${e.message}`); }
  }, [isAdmin]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await Promise.all([loadPublic(), loadMine(), loadAdmin()]);
      setLoading(false);
    })();
  }, [loadPublic, loadMine, loadAdmin]);

  const refreshCounts = async () => { try { setCounts(await fetchSignupCounts()); } catch { /* noop */ } };

  // ---- 회원 신청 ----
  const submit = async (e) => {
    e.preventDefault();
    if (!user) return;
    if (!form.ski && !form.onsen) {
      setMsg('스키와 온천 중 최소 하나는 선택해야 신청할 수 있습니다.');
      return;
    }
    setSaving(true); setMsg('');
    try {
      await upsertMySignup({
        user_id: user.id,
        name: userProfile?.full_name_ko || userProfile?.full_name_en || user?.email || '',
        email: user?.email || userProfile?.email || null,
        phone: userProfile?.phone_number || null,
        ski: form.ski,
        onsen: form.onsen,
        companion_count: Number(form.companion_count) || 0,
        notes: form.notes?.trim() || null,
      });
      await Promise.all([loadMine(), refreshCounts(), loadAdmin()]);
      setMsg('신청이 저장되었습니다.');
    } catch (err) {
      setMsg(`신청 실패: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    if (!mine) return;
    if (!window.confirm('신청을 취소할까요? (다시 신청하면 맨 뒤 순번이 됩니다)')) return;
    try {
      await cancelMySignup(mine.id);
      await Promise.all([loadMine(), refreshCounts(), loadAdmin()]);
      setMsg('신청이 취소되었습니다.');
    } catch (err) { setMsg(`취소 실패: ${err.message}`); }
  };

  // ---- 관리자 ----
  const saveSettings = async (e) => {
    e.preventDefault();
    if (!settings) return;
    try {
      await updateMtSettings(settings.id, {
        capacity: Number(settingsForm.capacity) || 20,
        fee: Number(settingsForm.fee) || 0,
        is_open: !!settingsForm.is_open,
        notice: settingsForm.notice?.trim() || null,
      });
      await Promise.all([loadPublic(), refreshCounts()]);
      setMsg('설정이 저장되었습니다.');
    } catch (err) { setMsg(`설정 저장 실패: ${err.message}`); }
  };

  const togglePaid = async (p) => {
    const next = !p.payment_received;
    if (!window.confirm(`${p.name || '신청자'} — 납부 ${next ? '완료' : '취소'} 처리할까요?\n확인자: ${adminName}`)) return;
    try { await setMtPaymentReceived(p, next, adminName); await loadAdmin(); }
    catch (err) { setMsg(`납부 처리 실패: ${err.message}`); }
  };

  const removeRow = async (p) => {
    if (!window.confirm(`${p.name || '신청자'} 신청을 명단에서 삭제할까요? (되돌릴 수 없음)`)) return;
    try { await deleteParticipant(p.id); await Promise.all([loadAdmin(), refreshCounts()]); }
    catch (err) { setMsg(`삭제 실패: ${err.message}`); }
  };

  const restoreRow = async (p) => {
    try { await setParticipantStatus(p.id, 'active'); await Promise.all([loadAdmin(), refreshCounts()]); }
    catch (err) { setMsg(`복원 실패: ${err.message}`); }
  };

  const { activeList, cancelledList } = useMemo(() => {
    const a = participants.filter((p) => p.status === 'active');
    const c = participants.filter((p) => p.status !== 'active');
    return { activeList: a, cancelledList: c };
  }, [participants]);

  const capacity = counts?.capacity ?? settings?.capacity ?? 20;
  const active = counts?.active ?? 0;
  const waitlist = counts?.waitlist ?? 0;
  const isOpen = counts?.is_open ?? settings?.is_open ?? true;

  // 본인 상태 라벨
  let myStatus = null;
  if (mine && mine.status === 'active') {
    if (myRank && myRank > capacity) myStatus = { label: `대기 ${myRank - capacity}번`, bg: '#fff3cd', fg: '#926a00' };
    else myStatus = { label: '신청 확정', bg: 'rgba(46,204,113,0.15)', fg: '#1f7a3b' };
  }

  return (
    <div style={wrap}>
      {/* ===== 히어로 / 포스터 ===== */}
      <div style={{ borderRadius: 18, overflow: 'hidden', marginBottom: 22, background: posterOk ? 'transparent' : 'linear-gradient(135deg,#0f3b63,#1f7a9c 55%,#2ecc71)', position: 'relative', minHeight: posterOk ? 0 : 260 }}>
        <img
          src="/denvermt-poster.png"
          alt="Denver OKTA Winter Retreat 2027 · 세계한인경제무역협회"
          style={{ width: '100%', display: 'block' }}
          onError={(e) => { e.currentTarget.style.display = 'none'; setPosterOk(false); }}
        />
        {/* 포스터 로드 실패 시에만 텍스트 폴백 표시 (포스터엔 이미 모든 안내가 있어 중복 방지) */}
        {!posterOk && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '28px 26px', color: '#fff', textShadow: '0 2px 10px rgba(0,0,0,0.35)' }}>
            <div style={{ fontSize: '0.95rem', fontWeight: 700, opacity: 0.95 }}>DENVER OKTA · WINTER RETREAT</div>
            <div style={{ fontSize: '2.1rem', fontWeight: 900, lineHeight: 1.15, marginTop: 6 }}>덴버 OKTA 겨울 MT</div>
            <div style={{ fontSize: '0.9rem', fontWeight: 600, marginTop: 4, opacity: 0.95 }}>세계한인경제무역협회</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: 8 }}>2027. 2. 19 (금) ~ 2. 22 (월) · 3박 4일</div>
            <div style={{ fontSize: '0.95rem', marginTop: 4, opacity: 0.95 }}>Keystone Ski · Glenwood Hot Springs</div>
          </div>
        )}
      </div>

      {/* ===== 마감 안내 배너 ===== */}
      <div style={{ margin: '0 0 18px', padding: '14px 18px', borderRadius: 14, background: 'linear-gradient(90deg,#e8590c,#f08c00)', color: '#fff', fontWeight: 800, textAlign: 'center', fontSize: '1.05rem', boxShadow: '0 6px 18px rgba(232,89,12,0.25)' }}>
        ⏰ 신청 마감 <u>12/5 (토)</u> · <span style={{ whiteSpace: 'nowrap' }}>선착순 마감</span> — 정원이 차면 조기 마감될 수 있어요!
      </div>

      {msg && (
        <div style={{ margin: '0 0 16px', padding: '12px 14px', borderRadius: 12, background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.3)', color: '#1f7a3b', fontWeight: 600 }}>{msg}</div>
      )}

      {/* ===== 현황 배지 ===== */}
      <div style={{ ...card, display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={pill('rgba(46,204,113,0.15)', '#1f7a3b')}>신청 {active} / 정원 {capacity}</span>
          {waitlist > 0 && <span style={pill('#fff3cd', '#926a00')}>대기 {waitlist}명</span>}
          <span style={pill(isOpen ? 'rgba(31,122,154,0.12)' : 'rgba(192,57,43,0.1)', isOpen ? '#1f5a7a' : '#c0392b')}>
            {isOpen ? '신청 접수 중' : '신청 마감'}
          </span>
        </div>
        <span style={{ color: '#6b7280', fontSize: '0.9rem' }}>3박 4일 · 참가비 추후 공지</span>
      </div>

      {/* ===== 일정 ===== */}
      <div style={card}>
        <div style={h2}>📅 일정 (3박 4일)</div>
        <div style={{ display: 'grid', gap: 10 }}>
          {SCHEDULE.map((s) => (
            <div key={s.d} style={{ display: 'flex', gap: 14, alignItems: 'baseline', padding: '10px 12px', border: '1px solid rgba(17,24,39,0.08)', borderRadius: 12, background: '#fafbfc' }}>
              <div style={{ fontWeight: 800, minWidth: 92, color: '#1f7a3b' }}>{s.d}</div>
              <div><div style={{ fontWeight: 700 }}>{s.t}</div><div style={{ color: '#6b7280', fontSize: '0.9rem' }}>{s.sub}</div></div>
            </div>
          ))}
        </div>
      </div>

      {/* ===== 스키 안내 ===== */}
      <div style={card}>
        <div style={h2}>🎿 스키 안내 — Keystone (Epic Day Pass)</div>
        <div style={{ lineHeight: 1.75, color: '#374151' }}>
          스키는 <strong>Keystone 스키장</strong>에서 탑니다. 리프트권을 <strong>현장에서 당일 구매하면 거의 $300</strong>이지만,
          <strong> Epic Day Pass</strong>를 미리 사면 <strong>1일권 $124</strong>로 훨씬 저렴합니다. (Keystone은 Epic 포함 리조트)
          <div style={{ margin: '12px 0', padding: '14px 16px', borderRadius: 12, background: '#f4f8fb', border: '1px solid rgba(31,90,122,0.2)' }}>
            <div style={{ fontWeight: 800, color: '#1f5a7a', marginBottom: 6 }}>✅ 이렇게 구매하세요 (1일권 = $124)</div>
            <div style={{ fontSize: '0.92rem', color: '#374151' }}>
              Epic Day Pass 페이지에서 &nbsp;①&nbsp;<strong>CHOOSE YOUR RESORTS → "32 RESORTS ($124)"</strong> 선택 &nbsp;→&nbsp;
              ②&nbsp;<strong>CHOOSE PEAK DATES → "NO"</strong> &nbsp;→&nbsp;
              ③&nbsp;<strong>CHOOSE YOUR DAYS → "1"</strong> &nbsp;→&nbsp;
              ④&nbsp;<strong>ADULT 1명</strong> &nbsp;⇒ 합계 <strong>$124</strong>.
            </div>
          </div>
          <div style={{ margin: '12px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(231,76,60,0.08)', border: '1px solid rgba(231,76,60,0.25)', color: '#c0392b', fontWeight: 700 }}>
            ⚠️ Epic Day Pass는 <u>12월 6일 이후 판매 종료</u>됩니다. 스키 타실 분은 <u>12/6 전에 미리 구매</u>하세요!
          </div>
          <a href={EPIC_URL} target="_blank" rel="noopener noreferrer" style={{ ...primaryBtn, display: 'inline-block', textDecoration: 'none' }}>
            Epic Day Pass 구매하러 가기 ↗
          </a>
          <div style={{ color: '#9ca3af', fontSize: '0.82rem', marginTop: 8 }}>가격은 날짜·시즌에 따라 변동될 수 있습니다. 스키 비용은 개인 별도 부담입니다.</div>
        </div>
      </div>

      {/* ===== 온천 안내 ===== */}
      <div style={card}>
        <div style={h2}>♨️ 온천 안내 — Glenwood Springs</div>
        <div style={{ lineHeight: 1.75, color: '#374151' }}>
          2/21(일)에는 <strong>Glenwood Springs 온천</strong>에서 여행의 피로를 풉니다.
          <div style={{ margin: '12px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(31,122,154,0.08)', border: '1px solid rgba(31,122,154,0.25)' }}>
            🧖 <strong>스키를 타지 않으시는 분</strong>은 2/20(토)에도 온천을 선택하실 수 있어, <strong>온천을 이틀간 느긋하게</strong> 즐기실 수 있습니다.
          </div>
          온천 입장료는 <strong>개인 별도 부담</strong>입니다.
        </div>
      </div>

      {/* ===== 참가비 안내 ===== */}
      <div style={card}>
        <div style={h2}>💰 참가비 안내</div>
        <div style={{ lineHeight: 1.8, color: '#374151' }}>
          <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.25)' }}>
            참가비는 <strong style={{ color: '#1f7a3b' }}>추후 공지될 예정</strong>입니다. 금액이 확정되는 대로 다시 안내드리겠습니다. 🙂
          </div>
          <div style={{ marginTop: 10, color: '#c0392b', fontWeight: 600 }}>※ 스키(Epic Day Pass)와 온천 입장료는 참가비에 포함되지 않으며, 개인이 별도로 결제합니다.</div>
          {settings?.notice && <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: '#fafbfc', border: '1px solid rgba(17,24,39,0.08)' }}>{settings.notice}</div>}
        </div>
      </div>

      {/* ===== 환불 안내 ===== */}
      <div style={card}>
        <div style={h2}>🧾 환불 안내</div>
        <div style={{ lineHeight: 1.9, color: '#374151' }}>
          <div>· 참가 취소 및 환불은 <strong>1월 말까지</strong> 신청해 주신 경우에 한해 가능합니다.</div>
          <div>· <strong style={{ color: '#c0392b' }}>행사 2주 전(2월 5일)부터는 환불이 불가</strong>하오니, 신청에 신중을 기해 주세요.</div>
          <div style={{ marginTop: 8, color: '#6b7280', fontSize: '0.9rem' }}>원활한 예약·준비를 위한 안내이니 너그러운 양해 부탁드립니다. 🙏</div>
        </div>
      </div>

      {/* ===== 신청 영역 ===== */}
      <div style={{ ...card, border: '2px solid rgba(46,204,113,0.4)' }}>
        <div style={h2}>📝 참가 신청</div>

        {loading ? (
          <p style={{ color: '#9ca3af' }}>불러오는 중…</p>
        ) : !user ? (
          <div style={{ padding: '16px 0', color: '#374151' }}>
            참가 신청은 <strong>회원 로그인 후</strong> 가능합니다. 오른쪽 위 <strong>Login</strong> 버튼으로 로그인하거나 회원가입을 먼저 해주세요.
          </div>
        ) : (
          <>
            {myStatus && (
              <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={pill(myStatus.bg, myStatus.fg)}>{myStatus.label}</span>
                <span style={{ color: '#6b7280', fontSize: '0.9rem' }}>이미 신청하셨습니다. 아래에서 내용을 수정하거나 취소할 수 있어요.</span>
              </div>
            )}

            {!isOpen && !myStatus ? (
              <div style={{ color: '#c0392b', fontWeight: 600 }}>현재 신청이 마감되었습니다.</div>
            ) : (
              <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 8, color: '#374151' }}>
                    참가 활동 <span style={{ color: '#c0392b' }}>* 스키·온천 중 최소 하나는 필수</span>
                  </label>
                  <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                      <input type="checkbox" checked={form.ski} onChange={(e) => setForm({ ...form, ski: e.target.checked })} /> 🎿 스키 참가
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                      <input type="checkbox" checked={form.onsen} onChange={(e) => setForm({ ...form, onsen: e.target.checked })} /> ♨️ 온천 참가
                    </label>
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151' }}>동반자 수</label>
                  <select value={form.companion_count} onChange={(e) => setForm({ ...form, companion_count: e.target.value })} style={{ ...input, width: 160 }}>
                    {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}명</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151' }}>특이사항 (선택)</label>
                  <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} placeholder="식단·카풀·요청사항 등" style={{ ...input, resize: 'vertical' }} />
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <button type="submit" disabled={saving || (!form.ski && !form.onsen)} style={{ ...primaryBtn, opacity: (saving || (!form.ski && !form.onsen)) ? 0.5 : 1, cursor: (saving || (!form.ski && !form.onsen)) ? 'not-allowed' : 'pointer' }}>{saving ? '저장 중…' : (myStatus ? '신청 수정' : '신청하기')}</button>
                  {myStatus && <button type="button" onClick={cancel} style={ghostBtn}>신청 취소</button>}
                </div>
                <div style={{ color: '#9ca3af', fontSize: '0.82rem' }}>이름·연락처는 회원 정보로 자동 등록됩니다.</div>
              </form>
            )}
          </>
        )}
      </div>

      {/* ===== 관리자 패널 ===== */}
      {isAdmin && (
        <div style={{ ...card, border: '2px solid rgba(31,90,122,0.35)' }}>
          <div style={{ ...h2, color: '#1f5a7a' }}>🔧 관리자 — 신청 관리</div>

          {/* 설정 */}
          <form onSubmit={saveSettings} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, alignItems: 'end', padding: 14, border: '1px solid rgba(17,24,39,0.1)', borderRadius: 12, marginBottom: 16, background: '#fafbfc' }}>
            <div><label style={{ fontSize: '0.85rem', color: '#6b7280' }}>정원</label><input type="number" min="0" value={settingsForm.capacity} onChange={(e) => setSettingsForm({ ...settingsForm, capacity: e.target.value })} style={input} /></div>
            <div><label style={{ fontSize: '0.85rem', color: '#6b7280' }}>회비($)</label><input type="number" min="0" value={settingsForm.fee} onChange={(e) => setSettingsForm({ ...settingsForm, fee: e.target.value })} style={input} /></div>
            <div><label style={{ fontSize: '0.85rem', color: '#6b7280', display: 'block', marginBottom: 6 }}>접수</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <input type="checkbox" checked={settingsForm.is_open} onChange={(e) => setSettingsForm({ ...settingsForm, is_open: e.target.checked })} /> 열림
              </label>
            </div>
            <div style={{ gridColumn: '1 / -1' }}><label style={{ fontSize: '0.85rem', color: '#6b7280' }}>공지(선택)</label><input value={settingsForm.notice} onChange={(e) => setSettingsForm({ ...settingsForm, notice: e.target.value })} placeholder="회비 계좌·집합 장소 등" style={input} /></div>
            <div><button type="submit" style={{ ...ghostBtn, borderColor: '#1f5a7a', color: '#1f5a7a', fontWeight: 800 }}>설정 저장</button></div>
          </form>

          {/* 명단 */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', minWidth: 760 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: '#6b7280', borderBottom: '2px solid rgba(17,24,39,0.1)' }}>
                  <th style={{ padding: '8px 6px' }}>#</th><th style={{ padding: '8px 6px' }}>이름</th><th style={{ padding: '8px 6px' }}>연락처</th>
                  <th style={{ padding: '8px 6px' }}>스키</th><th style={{ padding: '8px 6px' }}>온천</th><th style={{ padding: '8px 6px' }}>동반</th>
                  <th style={{ padding: '8px 6px' }}>신청일</th><th style={{ padding: '8px 6px' }}>납부</th><th style={{ padding: '8px 6px' }}>메모</th><th style={{ padding: '8px 6px' }}></th>
                </tr>
              </thead>
              <tbody>
                {activeList.length === 0 && (
                  <tr><td colSpan={10} style={{ padding: 16, color: '#9ca3af', textAlign: 'center' }}>아직 신청자가 없습니다.</td></tr>
                )}
                {activeList.map((p, i) => (
                  <React.Fragment key={p.id}>
                    {i === capacity && (
                      <tr><td colSpan={10} style={{ padding: '8px 6px', textAlign: 'center', color: '#926a00', fontWeight: 800, background: '#fff8e6' }}>─── 대기자 ({activeList.length - capacity}명) ───</td></tr>
                    )}
                    <tr style={{ borderBottom: '1px solid rgba(17,24,39,0.06)', background: i >= capacity ? '#fffdf5' : '#fff' }}>
                      <td style={{ padding: '8px 6px', color: '#9ca3af' }}>{i + 1}</td>
                      <td style={{ padding: '8px 6px', fontWeight: 700 }}>{p.name || '-'}</td>
                      <td style={{ padding: '8px 6px', color: '#6b7280' }}>{p.phone || p.email || '-'}</td>
                      <td style={{ padding: '8px 6px' }}>{p.ski ? '✅' : '—'}</td>
                      <td style={{ padding: '8px 6px' }}>{p.onsen ? '✅' : '—'}</td>
                      <td style={{ padding: '8px 6px' }}>{p.companion_count || 0}</td>
                      <td style={{ padding: '8px 6px', color: '#6b7280', whiteSpace: 'nowrap' }}>{p.created_at ? new Date(p.created_at).toLocaleDateString('ko-KR') : '-'}</td>
                      <td style={{ padding: '8px 6px' }}>
                        <button onClick={() => togglePaid(p)} style={{ border: 'none', cursor: 'pointer', borderRadius: 999, padding: '4px 10px', fontWeight: 700, fontSize: '0.8rem', background: p.payment_received ? 'rgba(46,204,113,0.15)' : 'rgba(17,24,39,0.06)', color: p.payment_received ? '#1f7a3b' : '#6b7280' }} title={p.payment_checked_by ? `확인: ${p.payment_checked_by}` : ''}>
                          {p.payment_received ? `납부완료` : '미납'}
                        </button>
                        {p.payment_received && p.payment_checked_by && <div style={{ fontSize: '0.72rem', color: '#9ca3af', marginTop: 2 }}>{p.payment_checked_by}</div>}
                      </td>
                      <td style={{ padding: '8px 6px', color: '#6b7280', maxWidth: 160, whiteSpace: 'pre-wrap' }}>{p.notes || '-'}</td>
                      <td style={{ padding: '8px 6px' }}><button onClick={() => removeRow(p)} style={{ border: 'none', background: 'transparent', color: '#c0392b', cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem' }}>삭제</button></td>
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {cancelledList.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ color: '#9ca3af', fontWeight: 700, fontSize: '0.85rem', marginBottom: 6 }}>취소된 신청 ({cancelledList.length})</div>
              {cancelledList.map((p) => (
                <div key={p.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 8px', color: '#9ca3af', fontSize: '0.85rem' }}>
                  <span style={{ textDecoration: 'line-through' }}>{p.name || '-'}</span>
                  <button onClick={() => restoreRow(p)} style={{ border: 'none', background: 'transparent', color: '#1f7a3b', cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem' }}>복원</button>
                  <button onClick={() => removeRow(p)} style={{ border: 'none', background: 'transparent', color: '#c0392b', cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem' }}>삭제</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===== 주최 ===== */}
      <div style={{ textAlign: 'center', color: '#9ca3af', fontSize: '0.85rem', marginTop: 10, lineHeight: 1.6 }}>
        주최 · <strong style={{ color: '#6b7280' }}>세계한인경제무역협회 (OKTA) 덴버</strong>
        <div>Denver OKTA · World-OKTA</div>
      </div>
    </div>
  );
};

export default DenverMT;
