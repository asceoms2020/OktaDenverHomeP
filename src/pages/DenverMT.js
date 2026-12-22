import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  fetchMtSettings, fetchSignupCounts, fetchMySignup, fetchMyRank,
  upsertMySignup, cancelMySignup,
} from '../services/mtAdmin';

const EPIC_URL = 'https://www.epicpass.com/passes/epic-day-pass.aspx';

// 회비 납부 (Zelle) — Zelle은 은행 앱에서 직접 송금(선결제 링크 없음)
const ZELLE_PHONE = '8402319187';           // 복사용(숫자만)
const ZELLE_PHONE_FMT = '(840) 231-9187';   // 표시용
const ZELLE_NAME = 'Minsoo Jeong';

const SCHEDULE = [
  { d: '2/19 (금)', t: '모여서 이동', sub: '덴버 출발 → 이동' },
  { d: '2/20 (토)', t: 'Keystone 스키장', sub: '스키 / 스키장 타운 구경' },
  { d: '2/21 (일)', t: '온천', sub: 'Glenwood Springs 온천' },
  { d: '2/22 (월)', t: '복귀', sub: '컴백' },
];

// 2/20 눈 액티비티 (택1)
const SNOW_OPTS = [
  { v: 'ski', label: '🎿 스키' },
  { v: 'board', label: '🏂 보드' },
  { v: 'sled', label: '🛷 썰매' },
  { v: 'none', label: '🙅 안 탐 (온천만)' },
];
// 렌탈 사이즈 — 모두 라벨 문자열 그대로 저장(민감정보 숫자 X)
const HEIGHT_OPTS = ['~150cm', '150–160cm', '160–170cm', '170–180cm', '180–190cm', '190cm+'];
const WEIGHT_OPTS = ['~50kg', '50–60kg', '60–70kg', '70–80kg', '80–90kg', '90–100kg', '100kg+'];
const BOOT_OPTS = ['~230mm (US 5)', '230–240mm (US 6)', '240–250mm (US 7)', '250–260mm (US 8)', '260–270mm (US 9)', '270–280mm (US 10)', '280–290mm (US 11)', '290mm+ (US 12+)'];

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
  const navigate = useNavigate();

  const [settings, setSettings] = useState(null);
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [posterOk, setPosterOk] = useState(true);
  const [copied, setCopied] = useState(false);

  const [mine, setMine] = useState(null);
  const [myRank, setMyRank] = useState(null);
  const [form, setForm] = useState({ snow_activity: '', onsen: false, companion_count: 0, notes: '', arrival_at: '', departure_at: '', rental_needed: false, rental_height: '', rental_weight: '', boot_size: '' });
  const [saving, setSaving] = useState(false);

  const loadPublic = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([fetchMtSettings(), fetchSignupCounts()]);
      setSettings(s);
      setCounts(c);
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
        const snow = row.snow_activity || (row.ski ? 'ski' : '');
        setForm({ snow_activity: snow, onsen: !!row.onsen, companion_count: row.companion_count || 0, notes: row.notes || '', arrival_at: row.arrival_at || '', departure_at: row.departure_at || '', rental_needed: !!row.rental_needed, rental_height: row.rental_height || '', rental_weight: row.rental_weight || '', boot_size: row.boot_size || '' });
        try { setMyRank(await fetchMyRank()); } catch { setMyRank(null); }
      } else {
        setMyRank(null);
      }
    } catch (e) {
      setMsg(`신청 정보 불러오기 실패: ${e.message}`);
    }
  }, [user]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await Promise.all([loadPublic(), loadMine()]);
      setLoading(false);
    })();
  }, [loadPublic, loadMine]);

  const refreshCounts = async () => { try { setCounts(await fetchSignupCounts()); } catch { /* noop */ } };

  // ---- 회원 신청 ----
  const submit = async (e) => {
    e.preventDefault();
    if (!user) return;
    const doesSnow = form.snow_activity && form.snow_activity !== 'none';
    if (!doesSnow && !form.onsen) {
      setMsg('눈 액티비티(스키/보드/썰매) 또는 온천 중 최소 하나는 선택해야 신청할 수 있습니다.');
      return;
    }
    const wantsRental = (form.snow_activity === 'ski' || form.snow_activity === 'board') && form.rental_needed;
    setSaving(true); setMsg('');
    try {
      await upsertMySignup({
        user_id: user.id,
        name: userProfile?.full_name_ko || userProfile?.full_name_en || user?.email || '',
        email: user?.email || userProfile?.email || null,
        phone: userProfile?.phone_number || null,
        snow_activity: form.snow_activity || null,
        ski: form.snow_activity === 'ski',
        onsen: form.onsen,
        companion_count: Number(form.companion_count) || 0,
        notes: form.notes?.trim() || null,
        arrival_at: form.arrival_at || null,
        departure_at: form.departure_at || null,
        rental_needed: wantsRental,
        rental_height: wantsRental ? (form.rental_height || null) : null,
        rental_weight: wantsRental ? (form.rental_weight || null) : null,
        boot_size: wantsRental ? (form.boot_size || null) : null,
      });
      await Promise.all([loadMine(), refreshCounts()]);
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
      await Promise.all([loadMine(), refreshCounts()]);
      setMsg('신청이 취소되었습니다.');
    } catch (err) { setMsg(`취소 실패: ${err.message}`); }
  };

  const copyZelle = async () => {
    try {
      await navigator.clipboard.writeText(ZELLE_PHONE);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setMsg(`번호 복사에 실패했어요. ${ZELLE_PHONE_FMT} 를 직접 입력해 주세요.`);
    }
  };

  const capacity = counts?.capacity ?? settings?.capacity ?? 20;
  const active = counts?.active ?? 0;
  const waitlist = counts?.waitlist ?? 0;
  const isOpen = counts?.is_open ?? settings?.is_open ?? true;
  const fee = settings?.fee ?? 350;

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
        <span style={{ color: '#6b7280', fontSize: '0.9rem' }}>참가비 ${fee} · 3박 4일</span>
      </div>

      {/* ===== 바로가기 버튼 (차량 배정 / 관리자 대시보드) ===== */}
      {user && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
          <button type="button" onClick={() => navigate('/denver-mt/rides')} style={{ ...ghostBtn, borderColor: '#1f5a7a', color: '#1f5a7a' }}>
            🚐 차량 배정 확인
          </button>
          {isAdmin && (
            <button type="button" onClick={() => navigate('/denver-mt/dashboard')} style={{ ...ghostBtn, borderColor: '#2ecc71', color: '#1f7a3b' }}>
              🔧 MT 대시보드 (관리자)
            </button>
          )}
        </div>
      )}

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
          <div><strong style={{ fontSize: '1.3rem', color: '#1f7a3b' }}>${fee}</strong> / 1인 (3박 4일)</div>
          <div style={{ color: '#6b7280', marginTop: 4 }}>숙박 · 이동 · 단체 활동 포함.</div>
          <div style={{ marginTop: 10, color: '#c0392b', fontWeight: 600 }}>※ 스키(Epic Day Pass)와 온천 입장료는 참가비에 포함되지 않으며, 개인이 별도로 결제합니다.</div>
          {settings?.notice && <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: '#fafbfc', border: '1px solid rgba(17,24,39,0.08)' }}>{settings.notice}</div>}
        </div>
      </div>

      {/* ===== 회비 납부 (Zelle) — 개인정보 보호: 신청 완료한 회원에게만 노출 ===== */}
      {mine && mine.status === 'active' && (
      <div style={card}>
        <div style={h2}>💳 회비 납부 안내 (Zelle)</div>
        <div style={{ lineHeight: 1.75, color: '#374151' }}>
          참가비 <strong style={{ color: '#1f7a3b' }}>${fee}</strong>는 <strong>Zelle(젤)</strong>로 보내주세요.
          <div style={{ margin: '14px 0', padding: '16px 18px', borderRadius: 14, background: '#f4f8fb', border: '1px solid rgba(31,90,122,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '4px 0', flexWrap: 'wrap' }}>
              <span style={{ color: '#6b7280' }}>받는 사람</span>
              <strong style={{ color: '#1f2a37' }}>{ZELLE_NAME}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '8px 0', flexWrap: 'wrap', borderTop: '1px solid rgba(17,24,39,0.08)', marginTop: 6 }}>
              <span style={{ color: '#6b7280' }}>Zelle 등록 전화번호</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <strong style={{ color: '#1f2a37', fontSize: '1.1rem', letterSpacing: '0.5px' }}>{ZELLE_PHONE_FMT}</strong>
                <button type="button" onClick={copyZelle} style={{ ...ghostBtn, padding: '6px 12px', fontSize: '0.85rem', borderColor: copied ? '#2ecc71' : 'rgba(17,24,39,0.2)', color: copied ? '#1f7a3b' : '#374151' }}>
                  {copied ? '✓ 복사됨' : '번호 복사'}
                </button>
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', flexWrap: 'wrap', borderTop: '1px solid rgba(17,24,39,0.08)', marginTop: 6 }}>
              <span style={{ color: '#6b7280' }}>보낼 금액</span>
              <strong style={{ color: '#1f2a37' }}>${fee}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', flexWrap: 'wrap', borderTop: '1px solid rgba(17,24,39,0.08)', marginTop: 6 }}>
              <span style={{ color: '#6b7280' }}>메모(중요)</span>
              <strong style={{ color: '#1f2a37' }}>본인 이름 (예: 홍길동 덴버MT)</strong>
            </div>
          </div>
          <div style={{ color: '#6b7280', fontSize: '0.9rem', lineHeight: 1.7 }}>
            Zelle은 <strong>사용하시는 은행 앱 안에서 직접 송금</strong>하는 방식이라 바로 결제되는 링크가 없습니다.
            은행 앱 → <strong>Zelle(Send Money with Zelle)</strong> → 위 전화번호로 받는 사람을 추가하고 <strong>${fee}</strong>를 보내주세요.
            누가 보냈는지 확인할 수 있도록 <strong>메모에 본인 이름</strong>을 꼭 적어주세요. 🙏
          </div>
        </div>
      </div>
      )}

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
                    2/20(토) 눈 액티비티 <span style={{ color: '#9ca3af', fontWeight: 500, fontSize: '0.82rem' }}>(하나 선택)</span>
                  </label>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {SNOW_OPTS.map((o) => (
                      <label key={o.v} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600, padding: '8px 14px', borderRadius: 999, border: '1px solid', borderColor: form.snow_activity === o.v ? '#2ecc71' : 'rgba(17,24,39,0.16)', background: form.snow_activity === o.v ? 'rgba(46,204,113,0.1)' : '#fff', color: form.snow_activity === o.v ? '#1f7a3b' : '#374151' }}>
                        <input type="radio" name="snow_activity" checked={form.snow_activity === o.v} onChange={() => setForm({ ...form, snow_activity: o.v })} /> {o.label}
                      </label>
                    ))}
                  </div>
                </div>

                {/* 장비 렌탈 (스키·보드 선택 시에만) */}
                {(form.snow_activity === 'ski' || form.snow_activity === 'board') && (
                  <div style={{ padding: '14px 16px', borderRadius: 12, background: '#f4f8fb', border: '1px solid rgba(31,90,122,0.2)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 700, color: '#1f5a7a' }}>
                      <input type="checkbox" checked={form.rental_needed} onChange={(e) => setForm({ ...form, rental_needed: e.target.checked })} /> 🛠 장비 렌탈이 필요하신가요?
                    </label>
                    {form.rental_needed && (
                      <>
                        <div style={{ color: '#6b7280', fontSize: '0.85rem', margin: '10px 0 12px', lineHeight: 1.6 }}>
                          렌탈샵이 <strong>키·몸무게·발 사이즈</strong>로 장비 길이를 맞춰줘요. 범위만 골라주세요 🙂 (정확한 숫자는 안 받아요)
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
                          <div>
                            <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151', fontSize: '0.9rem' }}>키</label>
                            <select value={form.rental_height} onChange={(e) => setForm({ ...form, rental_height: e.target.value })} style={input}>
                              <option value="">선택</option>
                              {HEIGHT_OPTS.map((h) => <option key={h} value={h}>{h}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151', fontSize: '0.9rem' }}>몸무게 <span style={{ color: '#9ca3af', fontWeight: 500, fontSize: '0.78rem' }}>(범위)</span></label>
                            <select value={form.rental_weight} onChange={(e) => setForm({ ...form, rental_weight: e.target.value })} style={input}>
                              <option value="">선택</option>
                              {WEIGHT_OPTS.map((w) => <option key={w} value={w}>{w}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151', fontSize: '0.9rem' }}>발 사이즈</label>
                            <select value={form.boot_size} onChange={(e) => setForm({ ...form, boot_size: e.target.value })} style={input}>
                              <option value="">선택</option>
                              {BOOT_OPTS.map((b) => <option key={b} value={b}>{b}</option>)}
                            </select>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 8, color: '#374151' }}>
                    온천 <span style={{ color: '#9ca3af', fontWeight: 500, fontSize: '0.82rem' }}>(2/21, 선택 가능)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input type="checkbox" checked={form.onsen} onChange={(e) => setForm({ ...form, onsen: e.target.checked })} /> ♨️ 온천 참가
                  </label>
                  <div style={{ color: '#9ca3af', fontSize: '0.8rem', marginTop: 6 }}>* 눈 액티비티(스키/보드/썰매) 또는 온천 중 최소 하나는 선택해야 신청됩니다.</div>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151' }}>동반자 수</label>
                  <select value={form.companion_count} onChange={(e) => setForm({ ...form, companion_count: e.target.value })} style={{ ...input, width: 160 }}>
                    {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}명</option>)}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151' }}>🛬 도착 일정 <span style={{ color: '#9ca3af', fontWeight: 500, fontSize: '0.82rem' }}>(언제 합류)</span></label>
                    <input type="datetime-local" min="2027-02-18T00:00" max="2027-02-23T23:59" value={form.arrival_at} onChange={(e) => setForm({ ...form, arrival_at: e.target.value })} style={input} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151' }}>🛫 출발/복귀 일정 <span style={{ color: '#9ca3af', fontWeight: 500, fontSize: '0.82rem' }}>(언제 떠남)</span></label>
                    <input type="datetime-local" min="2027-02-18T00:00" max="2027-02-23T23:59" value={form.departure_at} onChange={(e) => setForm({ ...form, departure_at: e.target.value })} style={input} />
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#374151' }}>특이사항 (선택)</label>
                  <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} placeholder="식단·카풀·요청사항 등" style={{ ...input, resize: 'vertical' }} />
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  {(() => {
                    const canSubmit = ((form.snow_activity && form.snow_activity !== 'none') || form.onsen);
                    const disabled = saving || !canSubmit;
                    return (
                      <button type="submit" disabled={disabled} style={{ ...primaryBtn, opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}>{saving ? '저장 중…' : (myStatus ? '신청 수정' : '신청하기')}</button>
                    );
                  })()}
                  {myStatus && <button type="button" onClick={cancel} style={ghostBtn}>신청 취소</button>}
                </div>
                <div style={{ color: '#9ca3af', fontSize: '0.82rem' }}>이름·연락처는 회원 정보로 자동 등록됩니다.</div>
              </form>
            )}
          </>
        )}
      </div>

      {/* ===== 주최 ===== */}
      <div style={{ textAlign: 'center', color: '#9ca3af', fontSize: '0.85rem', marginTop: 10, lineHeight: 1.6 }}>
        주최 · <strong style={{ color: '#6b7280' }}>세계한인경제무역협회 (OKTA) 덴버</strong>
        <div>Denver OKTA · World-OKTA</div>
      </div>
    </div>
  );
};

export default DenverMT;
