import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { fetchMySignup } from '../services/mtAdmin';
import { MT_DAYS, fetchVehicles, fetchAssignments } from '../services/mtVehicles';

// 일정 라벨 (DenverMT 의 SCHEDULE 요일과 동일)
const DAY_LABEL = { '2/19': '2/19 (금)', '2/20': '2/20 (토)', '2/21': '2/21 (일)', '2/22': '2/22 (월)' };

const wrap = { maxWidth: 920, margin: '0 auto', padding: '110px 20px 80px', color: '#1f2a37' };
const card = { border: '1px solid rgba(17,24,39,0.1)', borderRadius: 16, background: '#fff', padding: 20, marginBottom: 20, boxShadow: '0 4px 16px rgba(17,24,39,0.05)' };
const h2 = { fontSize: '1.2rem', fontWeight: 800, margin: '0 0 12px' };
const ghostBtn = { padding: '9px 14px', border: '1px solid rgba(17,24,39,0.2)', borderRadius: 999, background: '#fff', color: '#374151', fontWeight: 700, cursor: 'pointer' };

const MtRides = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [vehicles, setVehicles] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [myPid, setMyPid] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [v, a, mine] = await Promise.all([fetchVehicles(), fetchAssignments(), fetchMySignup(user.id)]);
      setVehicles(v);
      setAssignments(a);
      setMyPid(mine && mine.status === 'active' ? mine.id : null);
    } catch (e) {
      setMsg(`불러오기 실패: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  if (!user) {
    return (
      <div style={wrap}>
        <div style={card}>
          <div style={h2}>🚐 차량 배정</div>
          <p style={{ color: '#6b7280' }}>차량 배정표는 <strong>회원 로그인 후</strong> 확인하실 수 있습니다. 오른쪽 위 <strong>Login</strong> 버튼으로 로그인해 주세요.</p>
          <button style={ghostBtn} onClick={() => navigate('/denver-mt')}>← 겨울 MT 페이지로</button>
        </div>
      </div>
    );
  }

  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <h1 style={{ fontSize: '1.7rem', fontWeight: 900, margin: 0 }}>🚐 차량 배정표</h1>
        <button style={ghostBtn} onClick={() => navigate('/denver-mt')}>← 겨울 MT 페이지</button>
      </div>
      <p style={{ color: '#6b7280', marginTop: 0, marginBottom: 20 }}>날짜별로 어떤 차량에 누가 타는지 확인하세요. <strong style={{ color: '#1f7a3b' }}>내 차</strong>는 초록색으로 표시됩니다.</p>

      {msg && <div style={{ ...card, color: '#c0392b' }}>{msg}</div>}

      {loading ? (
        <div style={card}><p style={{ color: '#9ca3af', margin: 0 }}>불러오는 중…</p></div>
      ) : vehicles.length === 0 ? (
        <div style={card}><p style={{ color: '#9ca3af', margin: 0 }}>아직 차량 배정이 등록되지 않았습니다. 확정되면 이곳에 안내됩니다.</p></div>
      ) : (
        MT_DAYS.map((day) => {
          const dayAssignments = assignments.filter((a) => a.day === day);
          return (
            <div key={day} style={card}>
              <div style={{ ...h2, color: '#1f5a7a' }}>📅 {DAY_LABEL[day] || day}</div>
              {dayAssignments.length === 0 ? (
                <p style={{ color: '#9ca3af', margin: 0 }}>이 날의 차량 배정은 아직 없습니다.</p>
              ) : (
                <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))' }}>
                  {vehicles.map((v) => {
                    const riders = dayAssignments.filter((a) => a.vehicle_id === v.id);
                    if (riders.length === 0) return null;
                    const mine = riders.some((r) => r.participant_id && r.participant_id === myPid);
                    return (
                      <div key={v.id} style={{
                        border: mine ? '2px solid #2ecc71' : '1px solid rgba(17,24,39,0.1)',
                        borderRadius: 14, padding: 14, background: mine ? 'rgba(46,204,113,0.06)' : '#fafbfc',
                      }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
                          <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>{v.label}</span>
                          {mine && <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#fff', background: '#2ecc71', borderRadius: 999, padding: '2px 10px' }}>내 차</span>}
                          <span style={{ marginLeft: 'auto', fontSize: '0.82rem', color: '#9ca3af' }}>{riders.length}/{v.capacity}명</span>
                        </div>
                        {v.driver_name && <div style={{ fontSize: '0.88rem', color: '#6b7280', marginBottom: 8 }}>🧑‍✈️ 운전: <strong style={{ color: '#374151' }}>{v.driver_name}</strong></div>}
                        <div style={{ display: 'grid', gap: 4 }}>
                          {riders.map((r) => (
                            <div key={r.id} style={{ fontWeight: r.participant_id === myPid ? 800 : 600, color: r.participant_id === myPid ? '#1f7a3b' : '#374151' }}>
                              · {r.passenger_name}{r.participant_id === myPid ? ' (나)' : ''}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};

export default MtRides;
