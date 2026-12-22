import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  fetchMtSettings, fetchSignupCounts, updateMtSettings, fetchParticipants,
  setMtPaymentReceived, deleteParticipant, setParticipantStatus,
} from '../services/mtAdmin';
import {
  MT_DAYS, fetchVehicles, createVehicle, updateVehicle, deleteVehicle,
  fetchAssignments, addAssignment, removeAssignment,
} from '../services/mtVehicles';

// ---- 스타일 (DenverMT 와 동일 패턴) ----
const wrap = { maxWidth: 1040, margin: '0 auto', padding: '110px 20px 80px', color: '#1f2a37' };
const card = { border: '1px solid rgba(17,24,39,0.1)', borderRadius: 16, background: '#fff', padding: 20, marginBottom: 20, boxShadow: '0 4px 16px rgba(17,24,39,0.05)' };
const h2 = { fontSize: '1.2rem', fontWeight: 800, margin: '0 0 12px' };
const input = { padding: '10px 12px', border: '1px solid rgba(17,24,39,0.16)', borderRadius: 10, fontSize: '0.95rem', outline: 'none', width: '100%', boxSizing: 'border-box' };
const primaryBtn = { padding: '10px 18px', border: 'none', borderRadius: 999, background: 'linear-gradient(45deg,#2ecc71,#27ae60)', color: '#fff', fontWeight: 800, cursor: 'pointer', fontSize: '0.95rem' };
const ghostBtn = { padding: '9px 14px', border: '1px solid rgba(17,24,39,0.2)', borderRadius: 999, background: '#fff', color: '#374151', fontWeight: 700, cursor: 'pointer' };

// datetime-local 문자열("2027-02-19T15:00") → "2/19 15:00"
const fmtDT = (s) => {
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s);
  if (!m) return s;
  return `${Number(m[2])}/${Number(m[3])} ${m[4]}:${m[5]}`;
};

// 눈 액티비티 라벨(하위호환: snow_activity 없으면 ski boolean 참고)
const snowOf = (p) => p.snow_activity || (p.ski ? 'ski' : '');
const SNOW_LABEL = { ski: '🎿 스키', board: '🏂 보드', sled: '🛷 썰매', none: '🙅 안 탐' };
const rentalSummary = (p) => {
  if (!p.rental_needed) return '';
  return [p.rental_height, p.rental_weight, p.boot_size].filter(Boolean).join(' · ');
};

const MtDashboard = () => {
  const { user, userProfile, isAdmin } = useAuth();
  const navigate = useNavigate();
  const adminName = userProfile?.full_name_ko || userProfile?.full_name_en || user?.email || '관리자';

  const [tab, setTab] = useState('participants');
  const [msg, setMsg] = useState('');

  // 참가자/설정
  const [settings, setSettings] = useState(null);
  const [capacity, setCapacity] = useState(20);
  const [participants, setParticipants] = useState([]);
  const [settingsForm, setSettingsForm] = useState({ capacity: 20, fee: 350, is_open: true, notice: '' });

  // 차량/배정
  const [vehicles, setVehicles] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [day, setDay] = useState(MT_DAYS[0]);
  const [vehForm, setVehForm] = useState({ label: '', driver_name: '', capacity: 4 });
  const [selById, setSelById] = useState({});   // vehicleId -> 선택된 participant id
  const [txtById, setTxtById] = useState({});   // vehicleId -> 직접 입력 이름

  const loadParticipants = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [s, c, list] = await Promise.all([fetchMtSettings(), fetchSignupCounts(), fetchParticipants()]);
      setSettings(s);
      setCapacity(c?.capacity ?? s?.capacity ?? 20);
      setParticipants(list);
      if (s) setSettingsForm({ capacity: s.capacity ?? 20, fee: s.fee ?? 350, is_open: !!s.is_open, notice: s.notice || '' });
    } catch (e) { setMsg(`불러오기 실패: ${e.message}`); }
  }, [isAdmin]);

  const loadVehicles = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [v, a] = await Promise.all([fetchVehicles(), fetchAssignments()]);
      setVehicles(v);
      setAssignments(a);
    } catch (e) { setMsg(`차량 정보 불러오기 실패: ${e.message}`); }
  }, [isAdmin]);

  useEffect(() => { loadParticipants(); loadVehicles(); }, [loadParticipants, loadVehicles]);

  const { activeList, cancelledList } = useMemo(() => {
    const a = participants.filter((p) => p.status === 'active');
    const c = participants.filter((p) => p.status !== 'active');
    return { activeList: a, cancelledList: c };
  }, [participants]);

  // ---- 설정/참가자 핸들러 ----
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
      await loadParticipants();
      setMsg('설정이 저장되었습니다.');
    } catch (err) { setMsg(`설정 저장 실패: ${err.message}`); }
  };

  const togglePaid = async (p) => {
    const next = !p.payment_received;
    if (!window.confirm(`${p.name || '신청자'} — 납부 ${next ? '완료' : '취소'} 처리할까요?\n확인자: ${adminName}`)) return;
    try { await setMtPaymentReceived(p, next, adminName); await loadParticipants(); }
    catch (err) { setMsg(`납부 처리 실패: ${err.message}`); }
  };

  const removeRow = async (p) => {
    if (!window.confirm(`${p.name || '신청자'} 신청을 명단에서 삭제할까요? (되돌릴 수 없음)`)) return;
    try { await deleteParticipant(p.id); await loadParticipants(); }
    catch (err) { setMsg(`삭제 실패: ${err.message}`); }
  };

  const restoreRow = async (p) => {
    try { await setParticipantStatus(p.id, 'active'); await loadParticipants(); }
    catch (err) { setMsg(`복원 실패: ${err.message}`); }
  };

  // ---- 차량 핸들러 ----
  const addVehicle = async (e) => {
    e.preventDefault();
    if (!vehForm.label.trim()) { setMsg('차량 이름(예: 1호차)을 입력하세요.'); return; }
    try {
      await createVehicle({
        label: vehForm.label.trim(),
        driver_name: vehForm.driver_name.trim() || null,
        capacity: Number(vehForm.capacity) || 4,
        sort_order: vehicles.length,
      });
      setVehForm({ label: '', driver_name: '', capacity: 4 });
      await loadVehicles();
      setMsg('차량이 추가되었습니다.');
    } catch (err) { setMsg(`차량 추가 실패: ${err.message}`); }
  };

  const editVehicle = async (v, patch) => {
    try { await updateVehicle(v.id, patch); await loadVehicles(); }
    catch (err) { setMsg(`차량 수정 실패: ${err.message}`); }
  };

  const removeVehicle = async (v) => {
    if (!window.confirm(`${v.label} 차량을 삭제할까요? 모든 날짜의 배정도 함께 삭제됩니다.`)) return;
    try { await deleteVehicle(v.id); await loadVehicles(); }
    catch (err) { setMsg(`차량 삭제 실패: ${err.message}`); }
  };

  const assignFromSelect = async (v) => {
    const pid = selById[v.id];
    if (!pid) return;
    const p = activeList.find((x) => x.id === pid);
    if (!p) return;
    try {
      await addAssignment({ vehicle_id: v.id, day, participant_id: p.id, passenger_name: p.name || '신청자' });
      setSelById((s) => ({ ...s, [v.id]: '' }));
      await loadVehicles();
    } catch (err) { setMsg(`배정 실패: ${err.message}`); }
  };

  const assignFromText = async (v) => {
    const name = (txtById[v.id] || '').trim();
    if (!name) return;
    try {
      await addAssignment({ vehicle_id: v.id, day, participant_id: null, passenger_name: name });
      setTxtById((s) => ({ ...s, [v.id]: '' }));
      await loadVehicles();
    } catch (err) { setMsg(`배정 실패: ${err.message}`); }
  };

  const unassign = async (a) => {
    try { await removeAssignment(a.id); await loadVehicles(); }
    catch (err) { setMsg(`배정 해제 실패: ${err.message}`); }
  };

  // ---- 가드 ----
  if (!user) {
    return (
      <div style={wrap}>
        <div style={card}><div style={h2}>로그인이 필요합니다</div><p style={{ color: '#6b7280' }}>MT 대시보드는 관리자 로그인 후 이용할 수 있습니다.</p></div>
      </div>
    );
  }
  if (!isAdmin) {
    return (
      <div style={wrap}>
        <div style={card}><div style={h2}>접근 권한이 없습니다</div><p style={{ color: '#6b7280' }}>이 페이지는 관리자만 볼 수 있습니다. ({user.email})</p>
          <button style={ghostBtn} onClick={() => navigate('/denver-mt')}>← 겨울 MT 페이지로</button>
        </div>
      </div>
    );
  }

  const tabBtn = (key, label) => (
    <button
      type="button"
      onClick={() => setTab(key)}
      style={{
        padding: '10px 18px', border: 'none', borderBottom: tab === key ? '3px solid #2ecc71' : '3px solid transparent',
        background: 'transparent', color: tab === key ? '#1f7a3b' : '#6b7280', fontWeight: 800, cursor: 'pointer', fontSize: '1rem',
      }}
    >{label}</button>
  );

  const paidCount = activeList.filter((p) => p.payment_received).length;
  const skiCount = activeList.filter((p) => snowOf(p) === 'ski').length;
  const boardCount = activeList.filter((p) => snowOf(p) === 'board').length;
  const sledCount = activeList.filter((p) => snowOf(p) === 'sled').length;
  const onsenCount = activeList.filter((p) => p.onsen).length;
  const rentalCount = activeList.filter((p) => p.rental_needed).length;

  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <h1 style={{ fontSize: '1.7rem', fontWeight: 900, margin: 0 }}>🔧 겨울 MT 대시보드</h1>
        <button style={ghostBtn} onClick={() => navigate('/denver-mt')}>← 겨울 MT 페이지</button>
      </div>

      {msg && (
        <div style={{ margin: '0 0 16px', padding: '12px 14px', borderRadius: 12, background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.3)', color: '#1f7a3b', fontWeight: 600 }}>{msg}</div>
      )}

      {/* 탭 */}
      <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid rgba(17,24,39,0.1)', marginBottom: 20, flexWrap: 'wrap' }}>
        {tabBtn('participants', `👥 참가자 관리 (${activeList.length})`)}
        {tabBtn('vehicles', `🚐 차량 배정 (${vehicles.length}대)`)}
        {tabBtn('plan', '📋 운영 계획')}
      </div>

      {tab === 'participants' && (
        <>
          {/* 설정 */}
          <div style={card}>
            <div style={h2}>⚙️ 설정</div>
            <form onSubmit={saveSettings} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, alignItems: 'end' }}>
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
          </div>

          {/* 요약 */}
          <div style={{ ...card, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#1f7a3b' }}>{activeList.length}<span style={{ fontSize: '0.9rem', color: '#9ca3af' }}> / {capacity}</span></div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>신청 / 정원</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>{paidCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>납부 완료</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>🎿 {skiCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>스키</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>🏂 {boardCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>보드</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>🛷 {sledCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>썰매</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>♨️ {onsenCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>온천</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>🛠 {rentalCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>렌탈 필요</div></div>
          </div>

          {/* 명단 */}
          <div style={card}>
            <div style={h2}>📋 신청 명단</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', minWidth: 940 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: '#6b7280', borderBottom: '2px solid rgba(17,24,39,0.1)' }}>
                    <th style={{ padding: '8px 6px' }}>#</th><th style={{ padding: '8px 6px' }}>이름</th><th style={{ padding: '8px 6px' }}>연락처</th>
                    <th style={{ padding: '8px 6px' }}>활동</th><th style={{ padding: '8px 6px' }}>온천</th><th style={{ padding: '8px 6px' }}>렌탈</th><th style={{ padding: '8px 6px' }}>동반</th>
                    <th style={{ padding: '8px 6px' }}>🛬 도착</th><th style={{ padding: '8px 6px' }}>🛫 출발</th>
                    <th style={{ padding: '8px 6px' }}>신청일</th><th style={{ padding: '8px 6px' }}>납부</th><th style={{ padding: '8px 6px' }}>메모</th><th style={{ padding: '8px 6px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {activeList.length === 0 && (
                    <tr><td colSpan={13} style={{ padding: 16, color: '#9ca3af', textAlign: 'center' }}>아직 신청자가 없습니다.</td></tr>
                  )}
                  {activeList.map((p, i) => (
                    <React.Fragment key={p.id}>
                      {i === capacity && (
                        <tr><td colSpan={13} style={{ padding: '8px 6px', textAlign: 'center', color: '#926a00', fontWeight: 800, background: '#fff8e6' }}>─── 대기자 ({activeList.length - capacity}명) ───</td></tr>
                      )}
                      <tr style={{ borderBottom: '1px solid rgba(17,24,39,0.06)', background: i >= capacity ? '#fffdf5' : '#fff' }}>
                        <td style={{ padding: '8px 6px', color: '#9ca3af' }}>{i + 1}</td>
                        <td style={{ padding: '8px 6px', fontWeight: 700 }}>{p.name || '-'}</td>
                        <td style={{ padding: '8px 6px', color: '#6b7280' }}>{p.phone || p.email || '-'}</td>
                        <td style={{ padding: '8px 6px', whiteSpace: 'nowrap' }}>{SNOW_LABEL[snowOf(p)] || '—'}</td>
                        <td style={{ padding: '8px 6px' }}>{p.onsen ? '♨️' : '—'}</td>
                        <td style={{ padding: '8px 6px', color: '#374151', whiteSpace: 'nowrap', fontSize: '0.82rem' }}>{p.rental_needed ? (rentalSummary(p) || '🛠 필요') : '—'}</td>
                        <td style={{ padding: '8px 6px' }}>{p.companion_count || 0}</td>
                        <td style={{ padding: '8px 6px', color: '#374151', whiteSpace: 'nowrap' }}>{fmtDT(p.arrival_at) || '—'}</td>
                        <td style={{ padding: '8px 6px', color: '#374151', whiteSpace: 'nowrap' }}>{fmtDT(p.departure_at) || '—'}</td>
                        <td style={{ padding: '8px 6px', color: '#6b7280', whiteSpace: 'nowrap' }}>{p.created_at ? new Date(p.created_at).toLocaleDateString('ko-KR') : '-'}</td>
                        <td style={{ padding: '8px 6px' }}>
                          <button onClick={() => togglePaid(p)} style={{ border: 'none', cursor: 'pointer', borderRadius: 999, padding: '4px 10px', fontWeight: 700, fontSize: '0.8rem', background: p.payment_received ? 'rgba(46,204,113,0.15)' : 'rgba(17,24,39,0.06)', color: p.payment_received ? '#1f7a3b' : '#6b7280' }} title={p.payment_checked_by ? `확인: ${p.payment_checked_by}` : ''}>
                            {p.payment_received ? '납부완료' : '미납'}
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
        </>
      )}

      {tab === 'vehicles' && (
        <>
          {/* 차량 추가 */}
          <div style={card}>
            <div style={h2}>🚗 차량 추가</div>
            <form onSubmit={addVehicle} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, alignItems: 'end' }}>
              <div><label style={{ fontSize: '0.85rem', color: '#6b7280' }}>차량 이름 *</label><input value={vehForm.label} onChange={(e) => setVehForm({ ...vehForm, label: e.target.value })} placeholder="예: 1호차" style={input} /></div>
              <div><label style={{ fontSize: '0.85rem', color: '#6b7280' }}>운전자</label><input value={vehForm.driver_name} onChange={(e) => setVehForm({ ...vehForm, driver_name: e.target.value })} placeholder="예: 홍길동" style={input} /></div>
              <div><label style={{ fontSize: '0.85rem', color: '#6b7280' }}>탑승 인원(운전자 포함)</label><input type="number" min="1" value={vehForm.capacity} onChange={(e) => setVehForm({ ...vehForm, capacity: e.target.value })} style={input} /></div>
              <div><button type="submit" style={primaryBtn}>+ 차량 추가</button></div>
            </form>
            <div style={{ color: '#9ca3af', fontSize: '0.82rem', marginTop: 8 }}>차량은 한 번 추가하면 모든 날짜(2/19~2/22)에서 사용되며, 날짜별로 탑승자를 따로 배정합니다.</div>
          </div>

          {/* 차량 목록 (수정/삭제) */}
          {vehicles.length > 0 && (
            <div style={card}>
              <div style={h2}>🚙 차량 목록</div>
              <div style={{ display: 'grid', gap: 10 }}>
                {vehicles.map((v) => (
                  <div key={v.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '10px 12px', border: '1px solid rgba(17,24,39,0.08)', borderRadius: 12, background: '#fafbfc' }}>
                    <input defaultValue={v.label} onBlur={(e) => e.target.value.trim() && e.target.value !== v.label && editVehicle(v, { label: e.target.value.trim() })} style={{ ...input, width: 120, fontWeight: 700 }} />
                    <input defaultValue={v.driver_name || ''} placeholder="운전자" onBlur={(e) => e.target.value !== (v.driver_name || '') && editVehicle(v, { driver_name: e.target.value.trim() || null })} style={{ ...input, width: 140 }} />
                    <label style={{ fontSize: '0.85rem', color: '#6b7280' }}>정원
                      <input type="number" min="1" defaultValue={v.capacity} onBlur={(e) => Number(e.target.value) !== v.capacity && editVehicle(v, { capacity: Number(e.target.value) || 1 })} style={{ ...input, width: 70, marginLeft: 6, display: 'inline-block' }} />
                    </label>
                    <button onClick={() => removeVehicle(v)} style={{ ...ghostBtn, borderColor: '#f3b4b4', color: '#c0392b', marginLeft: 'auto' }}>삭제</button>
                  </div>
                ))}
              </div>
              <div style={{ color: '#9ca3af', fontSize: '0.82rem', marginTop: 8 }}>이름·운전자·정원은 수정 후 칸 밖을 클릭하면 저장됩니다.</div>
            </div>
          )}

          {/* 날짜 선택 */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
            {MT_DAYS.map((d) => (
              <button key={d} type="button" onClick={() => setDay(d)} style={{
                padding: '10px 18px', borderRadius: 999, border: '1px solid',
                borderColor: day === d ? '#2ecc71' : 'rgba(17,24,39,0.15)',
                background: day === d ? 'linear-gradient(45deg,#2ecc71,#27ae60)' : '#fff',
                color: day === d ? '#fff' : '#374151', fontWeight: 800, cursor: 'pointer',
              }}>{d}</button>
            ))}
          </div>

          {/* 날짜별 배정 */}
          {vehicles.length === 0 ? (
            <div style={card}><p style={{ color: '#9ca3af', margin: 0 }}>먼저 위에서 차량을 추가하세요.</p></div>
          ) : (
            <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>
              {vehicles.map((v) => {
                const riders = assignments.filter((a) => a.day === day && a.vehicle_id === v.id);
                const full = riders.length >= v.capacity;
                const assignedPids = new Set(riders.map((r) => r.participant_id).filter(Boolean));
                const options = activeList.filter((p) => !assignedPids.has(p.id));
                return (
                  <div key={v.id} style={{ ...card, marginBottom: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
                      <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{v.label}</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: full ? '#c0392b' : '#1f7a3b' }}>{riders.length} / {v.capacity}명</div>
                    </div>
                    {v.driver_name && <div style={{ fontSize: '0.88rem', color: '#6b7280', marginBottom: 10 }}>🧑‍✈️ 운전: <strong style={{ color: '#374151' }}>{v.driver_name}</strong></div>}

                    <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
                      {riders.length === 0 && <div style={{ color: '#9ca3af', fontSize: '0.88rem' }}>아직 배정된 탑승자가 없습니다.</div>}
                      {riders.map((a) => (
                        <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 8, background: '#f4f8fb' }}>
                          <span style={{ fontWeight: 600 }}>{a.passenger_name}</span>
                          {!a.participant_id && <span style={{ fontSize: '0.72rem', color: '#9ca3af' }}>(직접입력)</span>}
                          <button onClick={() => unassign(a)} style={{ border: 'none', background: 'transparent', color: '#c0392b', cursor: 'pointer', fontWeight: 700, marginLeft: 'auto' }}>✕</button>
                        </div>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                      <select value={selById[v.id] || ''} onChange={(e) => setSelById((s) => ({ ...s, [v.id]: e.target.value }))} style={{ ...input, flex: 1 }}>
                        <option value="">신청자 선택…</option>
                        {options.map((p) => <option key={p.id} value={p.id}>{p.name || '신청자'}{p.ski ? ' 🎿' : ''}{p.onsen ? ' ♨️' : ''}</option>)}
                      </select>
                      <button onClick={() => assignFromSelect(v)} disabled={!selById[v.id]} style={{ ...ghostBtn, borderColor: '#2ecc71', color: '#1f7a3b', opacity: selById[v.id] ? 1 : 0.5 }}>배정</button>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input value={txtById[v.id] || ''} onChange={(e) => setTxtById((s) => ({ ...s, [v.id]: e.target.value }))} placeholder="직접 입력(동반자·비회원 등)" style={{ ...input, flex: 1 }} />
                      <button onClick={() => assignFromText(v)} disabled={!(txtById[v.id] || '').trim()} style={{ ...ghostBtn, opacity: (txtById[v.id] || '').trim() ? 1 : 0.5 }}>추가</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'plan' && (
        <>
          <div style={{ ...card, background: '#fffdf5', border: '1px solid rgba(146,106,0,0.25)' }}>
            <div style={{ color: '#926a00', fontWeight: 700, fontSize: '0.9rem' }}>🔒 관리자 전용 운영 계획서 — 공개 MT 페이지에는 노출되지 않습니다.</div>
          </div>

          {/* 집계 */}
          <div style={{ ...card, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#1f7a3b' }}>{activeList.length}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>총 신청</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>🎿 {skiCount} · 🏂 {boardCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>스키 / 보드</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>🛷 {sledCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>썰매 수요</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>♨️ {onsenCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>온천</div></div>
            <div><div style={{ fontSize: '1.6rem', fontWeight: 900 }}>🛠 {rentalCount}</div><div style={{ color: '#6b7280', fontSize: '0.85rem' }}>렌탈 필요</div></div>
          </div>

          {/* 상세 일정 */}
          <div style={card}>
            <div style={h2}>🗓 상세 일정 (3박 4일)</div>
            <div style={{ display: 'grid', gap: 12 }}>
              {[
                { d: '2/19 (금)', t: '집결 & 환영의 밤', items: ['오후~저녁: 각자 숙소 도착 (도착 시간은 신청서에서 수집)', '저녁: 덴버지회 정회원 합류 → 숙소에서 다 같이 저녁 (환영 인사·지회 소개)', '아이스브레이킹 자기소개 / 차량·방 배정 공지 / 다음날 집합 시간 공지'] },
                { d: '2/20 (토)', t: '스키·보드 & 썰매 데이', items: ['차량 배정표대로 Keystone 이동', '스키/보드조: Epic Day Pass · 렌탈 수령 · (초보 강습조 분리 가능)', '썰매조: Keystone 튜빙(Adventure Point)', '안 타는 분: 스키장 타운(마을) 구경 — ※ 토요일 온천 없음', '저녁: 숙소 복귀 · 식사 · 자유시간'] },
                { d: '2/21 (일)', t: '온천 & 네트워킹 밤', items: ['낮: Glenwood Springs 온천 — 입장료만 개인 부담, 이동은 단체 제공', '저녁: 네트워킹 (= 밥 + 술 + 놀기) — 아래 활동 아이디어 참고'] },
                { d: '2/22 (월)', t: '복귀', items: ['오전 정리 · 체크아웃 · 단체사진', '차량별 복귀 (출발 시간은 신청서에서 수집)'] },
              ].map((s) => (
                <div key={s.d} style={{ padding: '12px 14px', border: '1px solid rgba(17,24,39,0.08)', borderRadius: 12, background: '#fafbfc' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', marginBottom: 6 }}>
                    <span style={{ fontWeight: 800, color: '#1f7a3b', minWidth: 78 }}>{s.d}</span>
                    <span style={{ fontWeight: 800 }}>{s.t}</span>
                  </div>
                  <ul style={{ margin: '0 0 0 4px', padding: 0, listStyle: 'none', color: '#374151', lineHeight: 1.7 }}>
                    {s.items.map((it, i) => <li key={i} style={{ paddingLeft: 16, position: 'relative' }}><span style={{ position: 'absolute', left: 0, color: '#9ca3af' }}>·</span>{it}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* 네트워킹 밤 */}
          <div style={card}>
            <div style={h2}>🍻 2/21 네트워킹 밤 — 활동 아이디어</div>
            <ol style={{ margin: 0, paddingLeft: 20, color: '#374151', lineHeight: 1.9 }}>
              <li>1분 자기소개 + "요즘 하는 일·고민" 한 줄 라운드</li>
              <li>라운드테이블: 창업 / 커리어 / 투자 랜덤 토픽 카드</li>
              <li>"줄 수 있는 것 / 필요한 것" 포스트잇 매칭 (3인 커넥션)</li>
              <li>술게임·보드게임 코너 + 포토존</li>
              <li>경품 추첨 (회비·스폰서) / 베스트 드레서 등 소소한 상</li>
            </ol>
          </div>

          {/* 운영 체크리스트 */}
          <div style={card}>
            <div style={h2}>✅ 운영 체크리스트</div>
            <ul style={{ margin: 0, paddingLeft: 20, color: '#374151', lineHeight: 1.9 }}>
              <li>조 / 방 / 차량 배정 · 단톡방 공지</li>
              <li>식단 제약(알러지·비건) — 현재는 신청서 <strong>특이사항</strong>으로 수집</li>
              <li>비상 연락망 · 안전 / <strong>보험</strong>(아래 카드 참고)</li>
              <li>단체사진 · 기념품</li>
              <li>회비 사용 내역 정산 공유</li>
            </ul>
          </div>

          {/* 단체 보험 (관리자 참고) */}
          <div style={card}>
            <div style={h2}>🛡 단체 보험 (관리자 참고)</div>
            <div style={{ color: '#374151', lineHeight: 1.8 }}>
              MT 기간 스키/보드 부상·교통사고 대비 — <strong>20명 · 3박4일 단기 단체 보험</strong> 검토용 정리입니다.

              <div style={{ margin: '12px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.3)' }}>
                ⭐ <strong>1순위: 단기 그룹 상해보험</strong> (Participant / Group Accident, "Special Risk")
                <div style={{ color: '#6b7280', fontSize: '0.9rem', marginTop: 4 }}>참가자 <strong>치료비 + 사망·후유장해(AD&D)</strong>를 행사 기간만 단기로 보장. 소규모·단기에 가장 적합.</div>
              </div>

              <div style={{ margin: '12px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(231,76,60,0.08)', border: '1px solid rgba(231,76,60,0.25)', color: '#c0392b', fontWeight: 600 }}>
                ⚠️ 일반 여행자보험은 <u>스키/보드가 기본 제외</u>인 경우가 많음 → 견적 시 <strong>"윈터스포츠/위험스포츠 포함"을 반드시 명시</strong>. (음주 중 사고·경계 밖/백컨트리·경기·프리스타일은 흔히 제외)
              </div>

              <div style={{ fontWeight: 700, margin: '14px 0 4px' }}>견적 받을 후보 <span style={{ color: '#9ca3af', fontWeight: 500, fontSize: '0.85rem' }}>(참고용, 특정 상품 보증 아님)</span></div>
              <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>
                <li><strong>K&amp;K Insurance</strong> — 단기 이벤트 · sports accident</li>
                <li><strong>Chubb · Arch</strong> — participant accident (special risk)</li>
                <li><strong>Zurich</strong> — special risk accident</li>
                <li><strong>Spot</strong> (getspot.com) — 스키 특화. 단, 그룹 가입·자격 조건 확인 필요</li>
              </ul>

              <div style={{ fontWeight: 700, margin: '14px 0 6px' }}>📋 견적 요청 양식 (복붙용)</div>
              <div style={{ padding: '12px 14px', borderRadius: 10, background: '#fafbfc', border: '1px solid rgba(17,24,39,0.1)', fontSize: '0.9rem', lineHeight: 1.8, whiteSpace: 'pre-wrap' }}>
                {`· 인원: 약 20명\n· 기간: 2027-02-19 ~ 02-22 (3박4일)\n· 지역: 미국 콜로라도\n· 활동: 리조트 다운힐 스키/스노보드, 튜빙, 차량 이동\n· 필요 담보: 상해 의료비 한도, 사망·후유장해(AD&D), 응급후송(evacuation)\n· 음주 네트워킹 있음 (술자리 포함 여부 고지)\n· 확인: 스키/보드 포함 여부, 제외조항(음주·경계 밖·경기성)`}
              </div>

              <div style={{ color: '#6b7280', fontSize: '0.88rem', marginTop: 12, lineHeight: 1.7 }}>
                · 교통사고 배상 자체는 <strong>운전자 자동차보험이 1차</strong> (상해보험은 원인 무관 치료비 보완).<br />
                · 미국 건강보험이 없는 참가자가 많으면 <strong>그룹 여행자보험(+윈터 특약)</strong>으로 의료 보강 고려.<br />
                · 여유 시 <strong>주최측 배상책임(Special Event Liability)</strong> 추가 — 단체 보호, 술 제공 시 주류배상(liquor liability) 포함. (예: Insureon, K&amp;K, The Event Helper)<br />
                · 👉 실제 가입 전 <strong>면허 보험 브로커 2~3곳에 위 양식으로 견적</strong>을 받아 비교하세요. (본 안내는 조사 정리이며 보험 권유가 아닙니다.)
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default MtDashboard;
