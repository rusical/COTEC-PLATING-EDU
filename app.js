/* 생산4팀 도금교육 — app.js (v1.4.7)
 * v1.4.7: COTEC S.F(코텍 스마트팩토리) 그린 팔레트로 테마 통일 — 라이트 강조 #0f9d50·다크 #35d07a, 다크 배경 #0b1117/#121b24/#18232e, 차트·해설 PNG 색상 동기화
 * ① 학습 자료(주간 공유) / ② 시험 응시(응시자별 문제 배정·자동 저장) / ③ 관리자(출제·명단·결과·월별 그래프·출력)
 * v1.4.6: 상단 알약 세그먼트 컴팩트 통일(높이 30px·폰트 12px·라운드 10px·트랙 12px)
 * v1.4.5: TEAM 4 iframe 임베드 모드(?embed=1 또는 iframe 안 — 기존 헤더·하단 탭 숨김, 최상단 알약 세그먼트 "학습 자료 | 시험 응시 | 관리자") · ?theme=dark|light / postMessage 테마 동기화 · 하단 메뉴 알약 스타일
 * v1.4.4: 문항별 해설 이미지(PNG) 저장 · 다시 응시 완전 제거 · 같은 회차/월 재응시 차단
 * v1.4.3: 앱 이름·아이콘 라벨 TEAM 4 EDU 교체 (아이콘 이미지·manifest·title)
 * v1.4.2: 학습 화면 슬림 정리 — 상단 배지(공개 회차·문제 수) 삭제 · 회차 칩/강의 카드 날짜 제거 · 카드·칩 컴팩트 · 주간 복사 버튼 삭제
 * v1.4.1: 자동 오픈 스케줄 규칙 변경 — 매월 1·2주 월요일 06:00 교육 누적 · 3주 월요일 06:00 시험(기본 2일) · 4·5주 없음 · 기본 시작일 2027-01-04
 * v1.4: 하단 고정 탭바 · 매월 1·2·3주 월요일 06:00 교육 누적 자동 오픈 · 4주 월요일 06:00 시험 자동 오픈(기본 2일)
 * 오프라인 단독 실행 + Google Apps Script(시트) 연동 지원. 외부 라이브러리 없음.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ constants
  var LESSONS = window.PLATING_LESSONS || [];
  var META = window.PLATING_META || {};
  var ALL_Q = LESSONS.reduce(function (acc, l) {
    l.quiz.forEach(function (q) {
      acc.push({ id: q.id, day: l.day, question: q.question, options: q.options, answerIndex: q.answerIndex, explanation: q.explanation });
    });
    return acc;
  }, []);
  var STORE_KEY = 'cotecPlatingEdu_v1';
  var ADMIN_SESSION_KEY = 'cotecPlatingEdu_admin_v11';
  var ADMIN_PIN_SALT = 'cotec-t4:';
  // 관리자 PIN은 SHA-256 해시로만 비교합니다. (평문 PIN은 소스에 두지 않습니다)
  var ADMIN_PIN_HASH = '8ff6f600f32179c16f0a27abfffe1d65efc221929a1a706ed5b74d7708fa2b6d';
  var LINES = ['라인장', '은도금', '무전해', '기타'];
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var MONTH_COLORS = ['#0f9d50', '#1f6fd0', '#f59e0b', '#8b5cf6', '#c62828', '#22b366', '#64748b', '#d946ef'];
  var CHART_FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif';
  var OPT_MARKS = ['A', 'B', 'C', 'D', 'E', 'F'];

  // ---- v1.4.1 자동 오픈 스케줄 상수 (한국 시간 KST = UTC+9 기준) ----
  var KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  var AUTO_OPEN_HOUR = 6;                        // 매월 1·2주(교육)·3주(시험) 월요일 06:00 KST
  var AUTO_STUDY_START_DEFAULT = '2027-01-04';   // 2027년 1월 1주차 월요일 — 2026년 12월은 오픈 전(공개 0회차)
  var LEGACY_STUDY_START = '2026-12-07';         // v1.4 옛 기본값 → v1.4.1 새 기본값으로 자동 이전

  var state = {
    tab: 'study',
    embed: (function () { try { return new URLSearchParams(location.search).get('embed') === '1' || window.self !== window.top; } catch (e) { return false; } })(),
    theme: 'light',
    settings: null,
    quizCfg: null,
    roster: [],
    results: [],
    remoteResults: [],
    remoteLoaded: false,
    remoteStatus: 'none', // none | pending | ok | fail
    demo: false,
    sampleResults: [],
    studyDays: [],            // 지금 학습 화면에 표시 중인 회차 (허용 범위 안에서 선택)
    studyOpenDay: null,
    lineFilter: '전체',
    rosterFilter: '전체',
    urlQuizOverride: false,
    urlOverrides: { days: false, count: false, seats: false, session: false },
    urlStudyDays: null,       // ?mode=study&days=... 로 고정된 범위
    remoteStudyDays: null,    // Google 시트에서 불러온 공개 회차 (null = 미로드)
    studyAdminAll: false,     // 관리자 전체 1~10회차 보기
    adminUnlocked: false,
    publishDraft: null,
    qbank: null,
    qbankFilter: '전체',
    qbankEditing: null,
    quiz: null
  };

  // ------------------------------------------------------------------ utils
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function clampInt(v, min, max, dflt) {
    var n = parseInt(String(v), 10);
    if (isNaN(n)) return dflt;
    return Math.max(min, Math.min(max, n));
  }
  function normDays(arr) {
    var out = [];
    (Array.isArray(arr) ? arr : String(arr || '').split(',')).forEach(function (x) {
      var n = parseInt(x, 10);
      if (n >= 1 && n <= 10 && out.indexOf(n) < 0) out.push(n);
    });
    out.sort(function (a, b) { return a - b; });
    return out.length ? out : [1, 2, 3, 4, 5];
  }
  // 공개 회차처럼 '없음'을 허용하는 목록 정리 (빈 배열 허용)
  function normDayList(arr) {
    var out = [];
    (Array.isArray(arr) ? arr : String(arr == null ? '' : arr).split(',')).forEach(function (x) {
      var n = parseInt(x, 10);
      if (n >= 1 && n <= 10 && out.indexOf(n) < 0) out.push(n);
    });
    out.sort(function (a, b) { return a - b; });
    return out;
  }
  // 시험 기간 일시: 'YYYY-MM-DD' 또는 'YYYY-MM-DDTHH:MM' 로 정규화 (빈 값 허용)
  function normQuizDateTime(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '';
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (!m) return '';
    return m[1] + '-' + m[2] + '-' + m[3] + (m[4] ? 'T' + m[4] + ':' + m[5] : '');
  }
  // 날짜만이면 시작은 00:00:00, 종료는 23:59:59까지로 해석
  function parseQuizDateTime(v, isClose) {
    var s = normQuizDateTime(v);
    if (!s) return null;
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/);
    if (!m) return null;
    var hasTime = !!m[4];
    var y = +m[1], mo = +m[2] - 1, d = +m[3];
    var hh = hasTime ? +m[4] : (isClose ? 23 : 0);
    var mm = hasTime ? +m[5] : (isClose ? 59 : 0);
    var ss = isClose ? 59 : 0;
    var dt = new Date(y, mo, d, hh, mm, ss, isClose ? 999 : 0);
    return isNaN(dt.getTime()) ? null : dt;
  }
  function fmtQuizDateTime(v, isClose) {
    var s = normQuizDateTime(v);
    if (!s) return '';
    if (s.indexOf('T') >= 0) return s.replace('T', ' ');
    return s + (isClose ? ' 23:59' : ' 00:00');
  }

  // ------------------------------------------------------------------ 자동 오픈 스케줄 (v1.4.1, KST 기준)
  //  · 매월 1·2번째 월요일 06:00 → 교육 자료 1회차씩 누적 오픈 (최대 10회차)
  //  · 매월 3번째 월요일 06:00 → 시험 자동 오픈, quizDurationDays일(기본 2일) 후 자동 마감
  //  · 매월 4·5번째 월요일 → 없음 (교육·시험 오픈 없음)
  function truthyBool(v, dflt) {
    if (v === true || v === 'true' || v === 1 || v === '1') return true;
    if (v === false || v === 'false' || v === 0 || v === '0') return false;
    return dflt === undefined ? false : !!dflt;
  }
  function normDateOnly(v) {
    var s = String(v == null ? '' : v).trim();
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
    return m[1] + '-' + m[2] + '-' + m[3];
  }
  function kstMs(y, mo, d, hh, mm, ss) {
    return Date.UTC(y, mo - 1, d, hh || 0, mm || 0, ss || 0) - KST_OFFSET_MS;
  }
  function kstDateStr(ms) {
    var k = new Date(ms + KST_OFFSET_MS);
    return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate());
  }
  function kstDow(dateStr) {
    var m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    return WEEKDAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
  }
  // KST 기준 'YYYY-MM-DD(요일) HH:MM'
  function fmtKstDateTime(ms) {
    var k = new Date(ms + KST_OFFSET_MS);
    return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate()) +
      '(' + WEEKDAYS[k.getUTCDay()] + ') ' + pad2(k.getUTCHours()) + ':' + pad2(k.getUTCMinutes());
  }
  // 그 달(KST)의 월요일 목록 → [{ nth:1..5, date:'YYYY-MM-DD', y, m, d }]
  function kstMonthMondays(y, mo) {
    var firstDow = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(); // 0=일 .. 6=토
    var firstMonday = 1 + ((8 - firstDow) % 7);
    var dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    var out = []; var nth = 0;
    for (var d = firstMonday; d <= dim; d += 7) {
      nth++;
      out.push({ nth: nth, date: y + '-' + pad2(mo) + '-' + pad2(d), y: y, m: mo, d: d });
    }
    return out;
  }
  function weekRole(nth) { return nth <= 2 ? 'edu' : (nth === 3 ? 'exam' : 'skip'); }
  function resolveStudyStart(startDate) {
    var s = normDateOnly(startDate) || normDateOnly(state.settings && state.settings.autoStudyStart) || AUTO_STUDY_START_DEFAULT;
    return s === LEGACY_STUDY_START ? AUTO_STUDY_START_DEFAULT : s;
  }
  function lessonDayList() {
    return LESSONS.map(function (l) { return l.day; }).sort(function (a, b) { return a - b; });
  }
  // 기준 시작일 포함, now(ms)까지 06:00 KST가 지난 '유효 교육 오픈 월요일'(1·2주차) 목록
  function eduOpenMondaysUntil(nowMs, startDate) {
    var start = resolveStudyStart(startDate);
    var sy = +start.slice(0, 4), sm = +start.slice(5, 7);
    var nk = new Date(nowMs + KST_OFFSET_MS);
    var ny = nk.getUTCFullYear(), nm = nk.getUTCMonth() + 1;
    var out = []; var y = sy, m = sm, guard = 0;
    while ((y < ny || (y === ny && m <= nm)) && guard++ < 600) {
      kstMonthMondays(y, m).forEach(function (mo) {
        if (weekRole(mo.nth) !== 'edu') return;
        if (mo.date < start) return;
        var openMs = kstMs(mo.y, mo.m, mo.d, AUTO_OPEN_HOUR, 0, 0);
        if (openMs <= nowMs) out.push({ nth: mo.nth, date: mo.date, y: mo.y, m: mo.m, d: mo.d, openMs: openMs });
      });
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }
  // 자동 누적 공개 회차 (1회차부터 N회차까지, 최대 실제 회차 수)
  function computeAutoStudyDays(nowMs, startDate) {
    var now = (nowMs == null ? Date.now() : nowMs);
    var all = lessonDayList();
    var n = Math.min(eduOpenMondaysUntil(now, startDate).length, all.length);
    return all.slice(0, n);
  }
  // 다음 교육 오픈일 (06:00 KST) — { date, nth, openMs, nextLesson, openedCount }
  function nextEduOpen(nowMs, startDate) {
    var now = (nowMs == null ? Date.now() : nowMs);
    var start = resolveStudyStart(startDate);
    var opened = eduOpenMondaysUntil(now, start).length;
    var all = lessonDayList();
    var nk = new Date(now + KST_OFFSET_MS);
    var y = nk.getUTCFullYear(), m = nk.getUTCMonth() + 1;
    for (var i = 0; i < 24; i++) {
      var mons = kstMonthMondays(y, m);
      for (var j = 0; j < mons.length; j++) {
        var mo = mons[j];
        if (weekRole(mo.nth) !== 'edu') continue;
        if (mo.date < start) continue;
        var openMs = kstMs(mo.y, mo.m, mo.d, AUTO_OPEN_HOUR, 0, 0);
        if (openMs > now) {
          return { date: mo.date, nth: mo.nth, openMs: openMs, nextLesson: opened < all.length ? all[opened] : null, openedCount: opened };
        }
      }
      m++; if (m > 12) { m = 1; y++; }
    }
    return null;
  }
  // 그 달의 시험 기간: 3주 월요일 06:00 KST ~ +quizDurationDays일 06:00 KST (종료 시각 exclusive)
  //  기준 시작일보다 앞선 달(예: 2026년 12월)은 시험 없음 → null
  function examPeriodOfMonth(y, mo, durationDays, startDate) {
    var mons = kstMonthMondays(y, mo);
    var exam = null;
    for (var i = 0; i < mons.length; i++) if (mons[i].nth === 3) exam = mons[i];
    if (!exam) return null;
    if (exam.date < resolveStudyStart(startDate)) return null;
    var days = Math.max(1, Math.min(14, parseInt(durationDays, 10) || 2));
    var openMs = kstMs(exam.y, exam.m, exam.d, AUTO_OPEN_HOUR, 0, 0);
    var closeMs = openMs + days * 86400000;
    return {
      monthKey: y + '-' + pad2(mo), month: mo,
      openDate: exam.date, openMs: openMs, closeMs: closeMs, durationDays: days,
      openText: fmtKstDateTime(openMs), closeText: fmtKstDateTime(closeMs - 1000)
    };
  }
  function fmtExamPeriod(p) {
    if (!p) return '';
    return p.openText + ' ~ ' + p.closeText + ' (' + p.durationDays + '일간)';
  }
  // 지금 기준 자동 시험 정보: { active, next, last, durationDays }
  function getAutoQuizInfo(nowMs) {
    var now = (nowMs == null ? Date.now() : nowMs);
    var dur = clampInt(state.settings && state.settings.quizDurationDays, 1, 14, 2);
    var start = resolveStudyStart();
    var nk = new Date(now + KST_OFFSET_MS);
    var y = nk.getUTCFullYear(), m = nk.getUTCMonth() + 1;
    var active = null, next = null, last = null;
    for (var i = -12; i <= 24; i++) {
      var yy = y, mm = m + i;
      while (mm < 1) { mm += 12; yy--; }
      while (mm > 12) { mm -= 12; yy++; }
      var p = examPeriodOfMonth(yy, mm, dur, start);
      if (!p) continue;
      if (p.openMs <= now && now < p.closeMs) active = p;
      else if (p.openMs > now && (!next || p.openMs < next.openMs)) next = p;
      else if (p.closeMs <= now && (!last || p.closeMs > last.closeMs)) last = p;
    }
    return { active: active, next: next, last: last, durationDays: dur };
  }
  function isAutoStudyMode() {
    var s = state.settings || {};
    return s.autoStudySchedule === true && s.studyManualOverride !== true;
  }
  function isAutoQuizMode() {
    var s = state.settings || {};
    return s.autoQuizSchedule === true && s.quizManualOverride !== true;
  }
  // 자동 모드 출제 범위 = 시험 시점(진행 중/다음 시험)까지 누적 공개된 교육 회차 (없으면 수동 설정값으로 안전 폴백)
  function getAutoExamDays(nowMs) {
    var now = (nowMs == null ? Date.now() : nowMs);
    var s = state.settings || {};
    var start = resolveStudyStart();
    var info = getAutoQuizInfo(now);
    var p = info.active || info.next;
    var days = computeAutoStudyDays(p ? p.openMs : now, start);
    if (days.length) return days;
    return normDays(s.days ? s.days : [1, 2, 3, 4, 5]);
  }
  // 이번 달(KST) 일정 항목: 1·2주=교육, 3주=시험, 4·5주=없음(skip). 시작일 이전 주는 pre=true
  function monthScheduleItems(nowMs) {
    var now = (nowMs == null ? Date.now() : nowMs);
    var start = resolveStudyStart();
    var nk = new Date(now + KST_OFFSET_MS);
    var y = nk.getUTCFullYear(), m = nk.getUTCMonth() + 1;
    return kstMonthMondays(y, m).map(function (mo) {
      var role = weekRole(mo.nth);
      var openMs = kstMs(mo.y, mo.m, mo.d, AUTO_OPEN_HOUR, 0, 0);
      var pre = mo.date < start;
      return { nth: mo.nth, date: mo.date, role: role, openMs: openMs, pre: pre, done: (role !== 'skip' && !pre && openMs <= now) };
    });
  }
  function rotr32(x, n) { return ((x >>> n) | (x << (32 - n))) >>> 0; }
  // 외부 라이브러리 없이 쓰는 동기 SHA-256 (UTF-8 -> hex)
  function sha256Hex(str) {
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var bytes = [];
    var s = String(str);
    for (var ci = 0; ci < s.length; ci++) {
      var c = s.charCodeAt(ci);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xd800 && c <= 0xdbff && ci + 1 < s.length) {
        var c2 = s.charCodeAt(++ci);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    bytes.push(0, 0, 0, 0, (bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
    var w = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      var i;
      for (i = 0; i < 16; i++) {
        w[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) >>> 0;
      }
      for (i = 16; i < 64; i++) {
        var s0 = (rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0;
        var s1 = (rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0;
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], cc = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = (rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)) >>> 0;
        var ch = ((e & f) ^ ((~e) & g)) >>> 0;
        var t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = (rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)) >>> 0;
        var maj = ((a & b) ^ (a & cc) ^ (b & cc)) >>> 0;
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = cc; cc = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + cc) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(function (x) { return ('00000000' + x.toString(16)).slice(-8); }).join('');
  }
  function sameArr(a, b) { return a.length === b.length && a.every(function (x, i) { return x === b[i]; }); }
  function isHttp() { return /^https?:$/.test(location.protocol); }
  function baseUrl() { return location.href.split('#')[0].split('?')[0]; }
  function byDay(d) { for (var i = 0; i < LESSONS.length; i++) if (LESSONS[i].day === d) return LESSONS[i]; return null; }
  function fmtMonthDay(dateStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr || '');
    if (!m) return '';
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return (+m[2]) + '/' + (+m[3]) + ' (' + WEEKDAYS[d.getDay()] + ')';
  }
  function fmtDateYMD(dateStr) { return String(dateStr || '').replace(/-/g, '. '); }
  function localMonth(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
  function parseTs(ts) { var d = new Date(ts); return isNaN(d.getTime()) ? null : d; }
  function fmtDateTime(ts) {
    var d = parseTs(ts); if (!d) return String(ts || '');
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtDateTimeFull(ts) {
    var d = parseTs(ts); if (!d) return String(ts || '');
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function monthLabel(m) { // '2026-12' -> '2026.12'
    var p = String(m || '').split('-');
    return p.length >= 2 ? p[0] + '.' + p[1] : String(m || '');
  }
  function monthShort(m) { var p = String(m || '').split('-'); return p.length >= 2 ? (+p[1]) + '월' : String(m || ''); }
  function monthSpan(months) {
    if (!months || !months.length) return '-';
    return months.length === 1 ? monthLabel(months[0]) : monthLabel(months[0]) + ' ~ ' + monthLabel(months[months.length - 1]);
  }
  function rangeLabel(days) {
    var d = normDays(days);
    if (d.length === 10) return '1~10회차';
    var contiguous = d.every(function (x, i) { return i === 0 || x === d[i - 1] + 1; });
    if (contiguous && d.length >= 2) return d[0] + '~' + d[d.length - 1] + '회차';
    return d.join(', ') + '회차';
  }
  function weekLabel(days) {
    if (sameArr(days, [1, 2, 3, 4, 5])) return '1주차';
    if (sameArr(days, [6, 7, 8, 9, 10])) return '2주차';
    if (days.length === 10) return '전체 과정';
    return '선택 범위';
  }
  function normalizeLine(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '기타';
    if (s.indexOf('라인장') >= 0) return '라인장';
    if (s.indexOf('은도금') >= 0 || (s.indexOf('은') >= 0 && s.indexOf('도금') >= 0)) return '은도금';
    if (s.indexOf('무전해') >= 0) return '무전해';
    return '기타';
  }
  function showToast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { t.classList.remove('show'); }, ms || 2200);
  }
  function copyText(text, okMsg) {
    return new Promise(function (resolve) {
      function done(ok) {
        if (ok) { showToast(okMsg || '복사되었습니다'); }
        resolve(ok);
      }
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallback(); });
      } else { fallback(); }
      function fallback() {
        try {
          var ta = document.createElement('textarea');
          ta.value = text; ta.setAttribute('readonly', '');
          ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, ta.value.length);
          var ok = document.execCommand('copy'); ta.remove();
          if (ok) return done(true);
        } catch (e) {}
        try { window.prompt('아래 내용을 복사하세요 (Ctrl+C 또는 길게 눌러 복사):', text); } catch (e2) {}
        done(false);
      }
    });
  }
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  function roundRect(ctx, x, y, w, h, r) {
    if (h <= 0) { ctx.beginPath(); return; }
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  // ------------------------------------------------------------------ storage
  function defaultSession() {
    try {
      var d = new Date();
      var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      var dayNum = t.getUTCDay() || 7;
      t.setUTCDate(t.getUTCDate() + 4 - dayNum);
      var y = t.getUTCFullYear();
      var yearStart = new Date(Date.UTC(y, 0, 1));
      var week = Math.ceil((((t - yearStart) / 86400000) + 1) / 7);
      return y + '-W' + pad2(week);
    } catch (e) { return '2026-W52'; }
  }
  function defaultSettings() {
    return { days: [1, 2, 3, 4, 5], count: 10, seats: 10, session: defaultSession(), api: '', preventRetake: true, studyDays: [], quizOpen: false, quizOpenAt: '', quizCloseAt: '',
      autoStudySchedule: true, autoStudyStart: AUTO_STUDY_START_DEFAULT, studyManualOverride: false,
      autoQuizSchedule: true, quizDurationDays: 2, quizManualOverride: false };
  }
  function defaultQbank() {
    return { customQuestions: [], editedQuestions: {}, disabledQuestionIds: [] };
  }
  function normBankQuestion(q, opts) {
    if (!q || typeof q !== 'object') return null;
    var id = String(q.id || '').trim();
    if (!id && !(opts && opts.allowNewId)) return null;
    if (!id) id = 'cq' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var day = clampInt(q.day, 1, 10, 1);
    var question = String(q.question == null ? '' : q.question).trim();
    if (!question) return null;
    var opts4 = (Array.isArray(q.options) ? q.options : []).slice(0, 4).map(function (o) { return String(o == null ? '' : o).trim(); });
    while (opts4.length < 4) opts4.push('');
    if (opts4.some(function (o) { return !o; })) return null;
    var answerIndex = clampInt(q.answerIndex, 0, 3, 0);
    var explanation = String(q.explanation == null ? '' : q.explanation).trim();
    return { id: id, day: day, question: question, options: opts4, answerIndex: answerIndex, explanation: explanation };
  }
  function normQbank(raw) {
    var out = defaultQbank();
    if (!raw || typeof raw !== 'object') return out;
    var seen = {};
    (Array.isArray(raw.customQuestions) ? raw.customQuestions : []).forEach(function (q) {
      var n = normBankQuestion(q, { allowNewId: true });
      if (n && !seen[n.id]) { out.customQuestions.push(n); seen[n.id] = true; }
    });
    var eq = raw.editedQuestions && typeof raw.editedQuestions === 'object' ? raw.editedQuestions : {};
    Object.keys(eq).forEach(function (id) {
      var e = eq[id];
      if (!e || typeof e !== 'object') return;
      var diff = {};
      if (e.day !== undefined) diff.day = clampInt(e.day, 1, 10, 1);
      if (e.question !== undefined) { var qq = String(e.question || '').trim(); if (qq) diff.question = qq; }
      if (Array.isArray(e.options) && e.options.length === 4) {
        var oo = e.options.map(function (o) { return String(o == null ? '' : o).trim(); });
        if (oo.every(function (o) { return !!o; })) diff.options = oo;
      }
      if (e.answerIndex !== undefined) diff.answerIndex = clampInt(e.answerIndex, 0, 3, 0);
      if (e.explanation !== undefined) diff.explanation = String(e.explanation == null ? '' : e.explanation).trim();
      if (Object.keys(diff).length) out.editedQuestions[String(id)] = diff;
    });
    var dis = [];
    (Array.isArray(raw.disabledQuestionIds) ? raw.disabledQuestionIds : []).forEach(function (id) {
      id = String(id || '').trim();
      if (id && dis.indexOf(id) < 0) dis.push(id);
    });
    out.disabledQuestionIds = dis;
    return out;
  }
  function normRosterItem(r) {
    if (!r) return null;
    var name = String(r.name || '').trim();
    if (!name) return null;
    return { id: r.id || uid(), name: name, line: normalizeLine(r.line) };
  }
  function saveStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        settings: state.settings,
        roster: state.roster.map(function (r) { return { name: r.name, line: r.line }; }),
        results: state.results,
        qbank: state.qbank
      }));
    } catch (e) {}
  }
  function loadStore() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { raw = {}; }
    var d = defaultSettings();
    state.settings = Object.assign(d, raw.settings || {});
    state.settings.days = normDays(state.settings.days);
    state.settings.count = clampInt(state.settings.count, 1, 50, 10);
    state.settings.seats = clampInt(state.settings.seats, 1, 500, 10);
    state.settings.session = String(state.settings.session || '').trim() || d.session;
    state.settings.api = String(state.settings.api || '').trim();
    // v1.4.4: 재응시는 항상 차단 (예외: 관리자 PIN 해제 상태의 미리보기만)
    state.settings.preventRetake = true;
    state.settings.studyDays = normDayList(state.settings.studyDays);
    state.settings.quizOpen = state.settings.quizOpen === true || state.settings.quizOpen === 'true';
    state.settings.quizOpenAt = normQuizDateTime(state.settings.quizOpenAt);
    state.settings.quizCloseAt = normQuizDateTime(state.settings.quizCloseAt);
    // v1.4.1 자동 오픈 스케줄 설정 (옛 기본값 2026-12-07은 새 기본값 2027-01-04로 이전)
    state.settings.autoStudySchedule = truthyBool(state.settings.autoStudySchedule, true);
    var savedStart = normDateOnly(state.settings.autoStudyStart);
    state.settings.autoStudyStart = (!savedStart || savedStart === LEGACY_STUDY_START) ? AUTO_STUDY_START_DEFAULT : savedStart;
    state.settings.studyManualOverride = truthyBool(state.settings.studyManualOverride, false);
    state.settings.autoQuizSchedule = truthyBool(state.settings.autoQuizSchedule, true);
    state.settings.quizDurationDays = clampInt(state.settings.quizDurationDays, 1, 14, 2);
    state.settings.quizManualOverride = truthyBool(state.settings.quizManualOverride, false);
    state.roster = (Array.isArray(raw.roster) ? raw.roster.map(normRosterItem).filter(Boolean) : []);
    state.results = Array.isArray(raw.results) ? raw.results : [];
    state.qbank = normQbank(raw.qbank);
  }
  function applySettingsToQuizCfg() {
    var s = state.settings;
    state.quizCfg = { days: s.days.slice(), count: s.count, seats: s.seats, session: s.session, preventRetake: s.preventRetake };
    state.urlQuizOverride = false;
    state.urlOverrides = { days: false, count: false, seats: false, session: false };
  }

  // ------------------------------------------------------------------ admin PIN lock
  function adminToken() { return 'ok:' + ADMIN_PIN_HASH.slice(0, 24); }
  function readAdminSession() {
    try { return sessionStorage.getItem(ADMIN_SESSION_KEY) === adminToken(); } catch (e) { return false; }
  }
  function writeAdminSession(on) {
    state.adminUnlocked = !!on;
    try {
      if (on) sessionStorage.setItem(ADMIN_SESSION_KEY, adminToken());
      else sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch (e) {}
  }
  function verifyAdminPin(pin) {
    var v = String(pin == null ? '' : pin).replace(/\D/g, '');
    if (v.length !== 4) return false;
    return sha256Hex(ADMIN_PIN_SALT + v) === ADMIN_PIN_HASH;
  }
  function resetQuizState() {
    state.quiz = {
      started: false, submitted: false, pick: null, manual: false, manualName: '', manualLine: '기타',
      linePick: '전체', name: '', line: '', rosterId: null, slot: 0, set: '',
      questions: [], answers: [], idx: 0, result: null, saveStatus: '', overrideRetake: false
    };
  }

  // ------------------------------------------------------------------ URL params
  // ------------------------------------------------------------------ v1.4.5 테마 동기화 (TEAM 4 ?theme= / postMessage {type:'team4-theme'})
  function applyTheme(theme) {
    theme = theme === 'dark' ? 'dark' : 'light';
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b1117' : '#0f9d50');
    return theme;
  }
  function initThemeSync() {
    var q = null;
    try { q = new URLSearchParams(location.search).get('theme'); } catch (e) {}
    applyTheme(q === 'dark' ? 'dark' : 'light');
    window.addEventListener('message', function (e) {
      var d = e && e.data;
      if (d && d.type === 'team4-theme' && (d.theme === 'dark' || d.theme === 'light')) applyTheme(d.theme);
    });
    window.addEventListener('storage', function (e) { if (e && e.key === 'team4_theme') applyTheme(e.newValue === 'dark' ? 'dark' : 'light'); });
  }

  function parseURLParams() {
    var _p = new URLSearchParams(location.search);
    if (_p.get('theme') === 'dark' || _p.get('theme') === 'light') applyTheme(_p.get('theme'));
    var p = new URLSearchParams(location.search);
    if (p.get('api')) { state.settings.api = p.get('api').trim(); saveStore(); }
    var mode = p.get('mode');
    if (mode && ['study', 'quiz', 'admin'].indexOf(mode) >= 0) state.tab = mode;
    if (p.get('days')) {
      var d = normDays(p.get('days'));
      if (state.tab === 'study') { state.urlStudyDays = d; state.studyDays = d.slice(); }
      else { state.quizCfg.days = d; state.urlOverrides.days = true; state.urlQuizOverride = true; }
    }
    if (p.get('count')) { state.quizCfg.count = clampInt(p.get('count'), 1, 50, state.quizCfg.count); state.urlOverrides.count = true; state.urlQuizOverride = true; }
    if (p.get('seats')) { state.quizCfg.seats = clampInt(p.get('seats'), 1, 500, state.quizCfg.seats); state.urlOverrides.seats = true; state.urlQuizOverride = true; }
    if (p.get('session')) { state.quizCfg.session = p.get('session').trim().slice(0, 40) || state.quizCfg.session; state.urlOverrides.session = true; state.urlQuizOverride = true; }
    if (p.get('focus')) { state.studyOpenDay = clampInt(p.get('focus'), 1, 10, null); state.focusDay = state.studyOpenDay; }
  }

  // ------------------------------------------------------------------ links & texts
  function studyLink(days) { return baseUrl() + '?mode=study&days=' + normDays(days).join(','); }
  function dayLink(day) { return baseUrl() + '?mode=study&days=' + day + '&focus=' + day; }
  function quizLinkFrom(cfg) {
    var auto = isAutoQuizMode();
    var u = baseUrl() + '?mode=quiz';
    if (!auto) u += '&days=' + normDays(cfg.days).join(',');
    u += '&count=' + cfg.count + '&seats=' + cfg.seats;
    if (!auto) u += '&session=' + encodeURIComponent(cfg.session);
    if (state.settings.api) u += '&api=' + encodeURIComponent(state.settings.api);
    return u;
  }
  function getPublicStudyDays(nowMs) {
    if (isAutoStudyMode()) return computeAutoStudyDays(nowMs, state.settings.autoStudyStart);
    if (state.settings.api && state.remoteStudyDays !== null) return normDayList(state.remoteStudyDays);
    return normDayList(state.settings.studyDays);
  }
  function studyAllowedDays() {
    if (state.studyAdminAll && state.adminUnlocked) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    if (state.urlStudyDays) return normDayList(state.urlStudyDays);
    return getPublicStudyDays();
  }
  function ensureStudySelection() {
    var allowed = studyAllowedDays();
    var sel = normDayList(state.studyDays).filter(function (d) { return allowed.indexOf(d) >= 0; });
    if (!sel.length) sel = allowed.slice();
    state.studyDays = sel;
    return allowed;
  }
  function studyCfgFromDays(days) {
    var pool = getPool(days);
    return {
      days: normDays(days),
      count: Math.max(1, Math.min(state.settings.count, pool.length || state.settings.count)),
      seats: state.settings.seats,
      session: state.settings.session
    };
  }
  function buildDayShareText(l) {
    var lines = [];
    lines.push('📚 [생산4팀 도금교육] ' + l.roundLabel + ' · ' + fmtMonthDay(l.date));
    lines.push(l.title);
    lines.push('');
    lines.push(l.summary);
    lines.push('');
    l.steps.forEach(function (s, i) { lines.push((i + 1) + '. ' + s.heading); });
    lines.push('');
    lines.push('💡 ' + l.tip);
    lines.push('→ 도해와 함께 보기: ' + dayLink(l.day));
    return lines.join('\n');
  }
  function buildNoticeText() {
    syncSettingsFromInputs();
    var days = state.settings.days;
    var autoStudy = isAutoStudyMode() ? computeAutoStudyDays() : [];
    var sdays = autoStudy.length ? autoStudy : (normDayList(state.settings.studyDays).length ? normDayList(state.settings.studyDays) : days);
    var qdays = isAutoQuizMode() ? getAutoExamDays() : days;
    var qcfg = { days: qdays, count: Math.max(1, Math.min(state.settings.count, getPool(qdays).length || 1)), seats: state.settings.seats, session: state.quizCfg.session || state.settings.session };
    var lines = [];
    lines.push('📚 [생산4팀 도금교육 안내]');
    lines.push('');
    lines.push('안녕하세요. 이번 주 도금 기초 교육 자료와 온라인 테스트를 아래 링크로 공유드립니다.');
    lines.push('');
    lines.push('■ 이번 주 학습 범위: ' + rangeLabel(sdays) + ' (' + weekDaysTitle(sdays) + ')');
    lines.push('📖 학습 자료: ' + studyLink(sdays));
    lines.push('📝 온라인 테스트: ' + quizLinkFrom(qcfg) + ' (' + qcfg.count + '문항 · 정원 ' + qcfg.seats + '명)');
    lines.push('');
    lines.push('• 카톡 안에서 링크를 누르면 바로 열립니다.');
    lines.push('• 이름을 선택하고 풀면 점수와 문항별 해설이 바로 나오며, 결과는 자동 저장됩니다.');
    lines.push('• 이번 시험(' + qcfg.session + ')은 1인 1회 응시이며, 제출 후 재응시는 불가합니다.');
    return lines.join('\n');
  }
  function weekDaysTitle(days) {
    var d = normDays(days);
    var first = byDay(d[0]), last = byDay(d[d.length - 1]);
    if (!first || !last) return rangeLabel(d);
    return first.title.replace(/^\d+강:\s*/, '').split(' — ')[0] + ' ~ ' + last.title.replace(/^\d+강:\s*/, '').split(' — ')[0];
  }

  // ------------------------------------------------------------------ remote helpers (JSONP / POST)
  function jsonpGet(apiUrl, params, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var cb = 'cotecCb_' + Math.random().toString(36).slice(2, 10);
      var script = document.createElement('script');
      var done = false, timer = null;
      function cleanup() {
        if (done) return; done = true;
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        if (timer) clearTimeout(timer);
      }
      timer = setTimeout(function () { cleanup(); reject(new Error('timeout')); }, timeoutMs || 10000);
      window[cb] = function (data) { cleanup(); resolve(data); };
      script.onerror = function () { cleanup(); reject(new Error('script error')); };
      try {
        var u = new URL(apiUrl);
        Object.keys(params || {}).forEach(function (k) { u.searchParams.set(k, params[k]); });
        u.searchParams.set('callback', cb);
        script.src = u.toString();
        document.head.appendChild(script);
      } catch (e) { cleanup(); reject(e); }
    });
  }
  function postJson(apiUrl, payload) {
    return new Promise(function (resolve) {
      fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow'
      }).then(function (res) {
        return res.text().then(function (txt) {
          try { var j = JSON.parse(txt); resolve(j); } catch (e) { resolve({ ok: res.ok, opaque: true }); }
        });
      }).catch(function () {
        // CORS 응답을 못 읽는 경우에도 no-cors로 한 번 더 전송 시도
        fetch(apiUrl, {
          method: 'POST', mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        }).then(function () { resolve({ ok: true, opaque: true }); })
          .catch(function (e) { resolve({ ok: false, error: String(e) }); });
      });
    });
  }
  function toISO(v) {
    if (!v) return '';
    if (v instanceof Date) return v.toISOString();
    var s = String(v);
    var d = new Date(s);
    return isNaN(d.getTime()) ? s : d.toISOString();
  }
  function rosterLineOf(name) {
    for (var i = 0; i < state.roster.length; i++) if (state.roster[i].name === name) return state.roster[i].line;
    return '기타';
  }
  function toSheetRecord(rec) {
    return {
      id: rec.id || '', timestamp: rec.timestamp || new Date().toISOString(), month: rec.month || localMonth(new Date()),
      name: rec.name, line: rec.line || '기타', days: normDays(rec.days).join(','), count: rec.count,
      correct: rec.correct, score: rec.score, set: rec.set || '', session: rec.session || ''
    };
  }
  function fromSheetRecord(r) {
    var daysStr = Array.isArray(r.days) ? r.days.join(',') : String(r.days || '');
    var days = normDays(daysStr);
    var ts = toISO(r.timestamp);
    var d = parseTs(ts);
    return {
      id: r.id || '', timestamp: ts, month: r.month || (d ? localMonth(d) : String(ts).slice(0, 7)),
      name: String(r.name || '').trim(), line: normalizeLine(r.line || rosterLineOf(String(r.name || '').trim())),
      days: days, count: +r.count || 0, correct: +r.correct || 0, score: +r.score || 0,
      set: r.set || '', session: r.session || '', source: 'sheet'
    };
  }

  // ------------------------------------------------------------------ assignment algorithm
  function hashStr(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seededShuffle(arr, seed) {
    var rnd = mulberry32(seed >>> 0);
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function baseQById(id) {
    for (var i = 0; i < ALL_Q.length; i++) if (ALL_Q[i].id === id) return ALL_Q[i];
    return null;
  }
  // 기본 50문항 + 직접 추가/수정(diff)/비활성 설정을 합친 실제 출제 문제은행
  function effectiveQuestions() {
    var qb = state.qbank || defaultQbank();
    var out = [];
    ALL_Q.forEach(function (q) {
      var diff = qb.editedQuestions && qb.editedQuestions[q.id];
      var m = {
        id: q.id, day: q.day, question: q.question, options: q.options.slice(), answerIndex: q.answerIndex, explanation: q.explanation,
        custom: false, edited: !!diff, active: qb.disabledQuestionIds.indexOf(q.id) < 0
      };
      if (diff) {
        if (diff.day !== undefined) m.day = diff.day;
        if (diff.question !== undefined) m.question = diff.question;
        if (diff.options !== undefined) m.options = diff.options.slice();
        if (diff.answerIndex !== undefined) m.answerIndex = diff.answerIndex;
        if (diff.explanation !== undefined) m.explanation = diff.explanation;
      }
      out.push(m);
    });
    (qb.customQuestions || []).forEach(function (q) {
      out.push({
        id: q.id, day: q.day, question: q.question, options: q.options.slice(), answerIndex: q.answerIndex, explanation: q.explanation,
        custom: true, edited: false, active: qb.disabledQuestionIds.indexOf(q.id) < 0
      });
    });
    return out;
  }
  function getPool(days) {
    var ds = normDays(days);
    return effectiveQuestions().filter(function (q) { return q.active && ds.indexOf(q.day) >= 0; });
  }
  // 좌석(응시 인원)별 문제 세트: 풀을 세션 시드로 섞어, 사용 횟수가 가장 적은 문제부터 고르되
  // 한 좌석 안에서는 문제가 겹치지 않게 배정합니다. (문제 풀이 고르게 분산·중복 최소화)
  function buildSeatSets(days, seats, count, session) {
    var pool = getPool(days);
    var P = pool.length;
    if (!P) return [];
    var seatN = Math.max(1, seats | 0);
    var c = Math.max(1, Math.min(count | 0, P));
    var seed = hashStr(session + '|' + normDays(days).join(',') + '|pool');
    var usage = {};
    pool.forEach(function (q) { usage[q.id] = 0; });
    var sets = [];
    for (var s = 0; s < seatN; s++) {
      var order = seededShuffle(pool, seed ^ hashStr('seat|' + s));
      var chosen = [], usedIds = {};
      for (var k = 0; k < c; k++) {
        var best = null, bestU = Infinity;
        for (var i = 0; i < order.length; i++) {
          var q = order[i];
          if (usedIds[q.id]) continue;
          if (usage[q.id] < bestU) { bestU = usage[q.id]; best = q; }
        }
        if (!best) break;
        chosen.push(best); usedIds[best.id] = true; usage[best.id]++;
      }
      var ord = seededShuffle(chosen, seed ^ hashStr('order|' + s));
      sets.push({ set: 'S' + pad2(s + 1), questions: ord });
    }
    return sets;
  }
  function resolveSlot(name, session, seats) {
    var n = String(name || '').trim().replace(/\s+/g, '').toLowerCase();
    return hashStr(n + '|' + session) % Math.max(1, seats | 0);
  }
  function presentQuestions(seatSet, name, session) {
    return seatSet.questions.map(function (q) {
      var shift = hashStr(session + '|' + name + '|' + q.id) % 4;
      return {
        qid: q.id, day: q.day, question: q.question,
        options: q.options.map(function (_, j) { return q.options[(j + shift) % 4]; }),
        answerIndex: (q.answerIndex - shift + 4) % 4,
        explanation: q.explanation
      };
    });
  }

  // ------------------------------------------------------------------ actual results
  function getActualResults() {
    if (state.settings.api && state.remoteLoaded) return state.remoteResults;
    return state.results;
  }
  function getDisplayResults() {
    return state.demo ? state.sampleResults : getActualResults();
  }
  function getFilteredResults() {
    var all = getDisplayResults();
    if (state.lineFilter === '전체') return all.slice();
    return all.filter(function (r) { return (r.line || '기타') === state.lineFilter; });
  }
  // v1.4.4: 같은 사람(이름+라인)이 같은 회차/월(세션)에 이미 제출한 기록이 있는지 — 로컬+시트 결과 모두 확인
  function findSubmitted(name, session, line) {
    var nm = String(name == null ? '' : name).trim();
    if (!nm) return null;
    var sess = String(session == null ? '' : session);
    var wantLine = (line == null || line === '') ? null : normalizeLine(line);
    var lists = [state.results || []];
    if (Array.isArray(state.remoteResults) && state.remoteResults.length) lists.push(state.remoteResults);
    for (var li = 0; li < lists.length; li++) {
      var list = lists[li] || [];
      for (var i = list.length - 1; i >= 0; i--) {
        var r = list[i];
        if (!r) continue;
        if (String(r.name == null ? '' : r.name).trim() !== nm) continue;
        if (String(r.session || '') !== sess) continue;
        if (wantLine && normalizeLine(r.line || '기타') !== wantLine) continue;
        return r;
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ header / tabs / render all
  function renderTabs() {
    var showAdmin = !!state.adminUnlocked;
    $$('#tabs .tabbtn').forEach(function (b) {
      var isAdmin = b.dataset.tab === 'admin';
      if (isAdmin) b.classList.toggle('hidden', !showAdmin);
      var on = b.dataset.tab === state.tab;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // v1.4.5: 임베드 모드 최상단 알약 세그먼트 메뉴 (학습 자료 | 시험 응시 | 관리자 항상 표시)
    var embedNav = $('#embedNav');
    if (embedNav) {
      embedNav.classList.toggle('hidden', !state.embed);
      $$('.seg-btn', embedNav).forEach(function (b) {
        var on = b.dataset.tab === state.tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
    }
    var link = $('#quietAdminLink');
    if (link) link.classList.toggle('hidden', showAdmin || state.tab === 'admin');
    ['study', 'quiz', 'admin'].forEach(function (t) {
      var el = $('#view-' + t);
      if (el) el.classList.toggle('hidden', state.tab !== t);
    });
  }
  function renderHeader() {
    var b = $('#connBadge');
    if (!state.settings.api) { b.textContent = '로컬 모드'; b.className = 'badge badge-local'; }
    else if (state.remoteStatus === 'ok') { b.textContent = '시트 연결됨'; b.className = 'badge badge-ok'; }
    else if (state.remoteStatus === 'fail') { b.textContent = '시트 연결 확인 필요'; b.className = 'badge badge-err'; }
    else { b.textContent = '시트 연동 설정됨'; b.className = 'badge badge-pending'; }
    updateSheetBadge();
  }
  function updateSheetBadge() {
    var b = $('#sheetStatusBadge'); if (!b) return;
    if (!state.settings.api) { b.textContent = '미연결'; b.className = 'badge badge-local'; }
    else if (state.remoteStatus === 'ok') { b.textContent = '연결됨 ✓'; b.className = 'badge badge-ok'; }
    else if (state.remoteStatus === 'fail') { b.textContent = '연결 실패'; b.className = 'badge badge-err'; }
    else if (state.remoteStatus === 'pending') { b.textContent = '확인 중…'; b.className = 'badge badge-pending'; }
    else { b.textContent = '연결 대기'; b.className = 'badge badge-pending'; }
  }
  function switchTab(tab) {
    if (['study', 'quiz', 'admin'].indexOf(tab) < 0) return;
    state.tab = tab;
    try {
      var u = new URL(location.href);
      var keep = new URLSearchParams(location.search);
      u.search = '';
      u.searchParams.set('mode', tab);
      ['embed', 'theme', 'v'].forEach(function (k) { if (keep.get(k)) u.searchParams.set(k, keep.get(k)); });
      history.replaceState(null, '', u.toString());
    } catch (e) {}
    renderTabs();
    if (tab === 'study') renderStudy();
    if (tab === 'quiz') {
      if (state.settings.api && !state.remoteLoaded) fetchRemoteResults(true); // v1.4.4: 다른 기기 응시 기록 확인
      renderQuiz();
    }
    if (tab === 'admin') {
      renderAdmin();
      if (!state.adminUnlocked) {
        setTimeout(function () {
          var pi = $('#pinInput');
          if (pi && !$('#view-admin').classList.contains('hidden')) { try { pi.focus(); } catch (e) {} }
        }, 30);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function renderAll() {
    renderTabs();
    renderHeader();
    renderStudy();
    renderQuiz();
    renderAdmin();
  }

  // ================================================================== STUDY
  function renderStudy() {
    var allowed = ensureStudySelection();
    var days = state.studyDays.slice();
    var adminAll = !!(state.studyAdminAll && state.adminUnlocked);
    var isAdmin = !!state.adminUnlocked;
    var banner = $('#studyAdminBanner');
    if (banner) banner.classList.toggle('hidden', !adminAll);
    var metaChips = $('#studyMetaChips');

    if (!allowed.length) {
      // 아직 공개된 회차가 없을 때
      $('#studyEmpty').classList.remove('hidden');
      $('#studySelectorCard').classList.add('hidden');
      if (metaChips) { metaChips.innerHTML = ''; metaChips.classList.add('hidden'); }
      $('#studyList').innerHTML = '';
      $('#studyRangeLabel').textContent = '';
      var ed = $('#studyEmptyDesc');
      if (ed) {
        var nx = isAutoStudyMode() ? nextEduOpen(Date.now(), state.settings.autoStudyStart) : null;
        ed.textContent = nx ? ('다음 자동 오픈: ' + fmtKstDateTime(nx.openMs) + (nx.nextLesson ? ' → ' + nx.nextLesson + '회차' : '')) : '';
      }
      return;
    }
    $('#studyEmpty').classList.add('hidden');
    $('#studySelectorCard').classList.remove('hidden');

    if (!state.studyOpenDay || days.indexOf(state.studyOpenDay) < 0) state.studyOpenDay = days[0];

    // v1.4.2: '공개 N회차' · '문제 N개' 배지 삭제 (자동 오픈 안내 칩만 유지)
    if (metaChips) {
      var autoChip = isAutoStudyMode() ? '<span class="chip chip-badge study-auto-chip">🤖 매월 1·2주 월요일 06:00 자동 누적 · 3주 시험</span>' : '';
      metaChips.innerHTML = autoChip;
      metaChips.classList.toggle('hidden', !autoChip);
    }

    // 주차 프리셋: 허용된(공개된) 회차만 표시하고, 버튼 범위도 공개 회차로 한정
    var w1 = allowed.filter(function (d) { return d <= 5; });
    var w2 = allowed.filter(function (d) { return d >= 6; });
    var presetHtml = '';
    if (w1.length) presetHtml += '<button type="button" class="chip' + (sameArr(w1, days) ? ' active' : '') + '" data-week="1">1주차 · ' + rangeLabel(w1) + '</button>';
    if (w2.length) presetHtml += '<button type="button" class="chip' + (sameArr(w2, days) ? ' active' : '') + '" data-week="2">2주차 · ' + rangeLabel(w2) + '</button>';
    if (allowed.length > 1) presetHtml += '<button type="button" class="chip' + (sameArr(allowed, days) ? ' active' : '') + '" data-week="all">전체 · ' + rangeLabel(allowed) + '</button>';
    $('#weekPresetChips').innerHTML = presetHtml;

    // 회차 칩: 공개(허용)된 회차만 표시 (v1.4.2: 날짜 제거 · 한 줄 '1회차')
    $('#studyDayChips').innerHTML = LESSONS.filter(function (l) { return allowed.indexOf(l.day) >= 0; }).map(function (l) {
      var on = days.indexOf(l.day) >= 0;
      return '<button type="button" class="day-chip' + (on ? ' active' : '') + '" data-day="' + l.day + '" aria-pressed="' + on + '">' +
        '<span>' + l.day + '회차</span></button>';
    }).join('');

    $('#studyRangeLabel').textContent = weekLabel(days) + ' · ' + rangeLabel(days) + ' · ' + days.length + '일';

    $('#studyList').innerHTML = days.map(function (d) {
      var l = byDay(d); if (!l) return '';
      var open = state.studyOpenDay === d;
      var html = '<article class="day-card' + (open ? ' open' : '') + '" data-day="' + l.day + '">' +
        '<button type="button" class="day-head" data-action="toggle-day" data-day="' + l.day + '" aria-expanded="' + open + '">' +
        '<span class="day-num">' + l.day + '</span>' +
        '<span class="day-info"><span class="day-round">' + l.roundLabel + '</span>' +
        '<span class="day-title">' + esc(l.title) + '</span></span>' +
        '<span class="day-caret">▾</span></button>';
      if (open) {
        html += '<div class="day-body">' +
          '<p class="day-summary">' + esc(l.summary) + '</p>' +
          '<img class="day-img" src="' + esc(l.image) + '" alt="' + l.roundLabel + ' 도해 이미지" loading="lazy">' +
          '<ol class="steps">' + l.steps.map(function (s) {
            return '<li><h4>' + esc(s.heading) + '</h4><p>' + esc(s.body) + '</p></li>';
          }).join('') + '</ol>' +
          '<div class="tip-box"><b>현장 팁</b><br>' + esc(l.tip) + '</div>' +
          (isAdmin ? '<div class="btn-row">' +
          '<button type="button" class="btn primary small" data-action="copy-day" data-day="' + l.day + '">💬 이 회차 카톡 복사</button>' +
          '<button type="button" class="btn ghost small" data-action="copy-day-link" data-day="' + l.day + '">🔗 이 회차 링크 복사</button>' +
          '</div>' : '') + '</div>';
      }
      html += '</article>';
      return html;
    }).join('');

    var hintEl = $('#studyLinkHint');
    if (!isHttp()) {
      hintEl.classList.remove('hidden');
      hintEl.textContent = '⚠️ 로컬 파일로 열려 있습니다. GitHub Pages 주소로 열면 링크가 작동합니다.';
    } else {
      hintEl.classList.add('hidden');
      hintEl.textContent = '';
    }
  }

  function onStudyListClick(e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var action = btn.dataset.action;
    var day = parseInt(btn.dataset.day, 10);
    if (action === 'toggle-day') {
      state.studyOpenDay = state.studyOpenDay === day ? null : day;
      renderStudy();
    } else if (action === 'copy-day') {
      if (!state.adminUnlocked) return;
      var l = byDay(day); if (l) copyText(buildDayShareText(l), l.roundLabel + ' 카톡 공유 텍스트를 복사했습니다');
    } else if (action === 'copy-day-link') {
      if (!state.adminUnlocked) return;
      copyText(dayLink(day), '이 회차 링크를 복사했습니다');
    }
  }
  function onStudyDayChipClick(e) {
    var btn = e.target.closest('.day-chip'); if (!btn) return;
    var day = parseInt(btn.dataset.day, 10);
    var allowed = studyAllowedDays();
    if (allowed.indexOf(day) < 0) return;
    var days = state.studyDays.slice();
    var i = days.indexOf(day);
    if (i >= 0) { if (days.length === 1) { showToast('최소 1개 회차는 선택해야 합니다'); return; } days.splice(i, 1); }
    else days.push(day);
    state.studyDays = normDayList(days); renderStudy();
  }
  function onWeekPresetClick(e) {
    var btn = e.target.closest('.chip[data-week]'); if (!btn) return;
    var allowed = studyAllowedDays();
    var w = btn.dataset.week;
    var group = w === '1' ? allowed.filter(function (d) { return d <= 5; })
      : w === '2' ? allowed.filter(function (d) { return d >= 6; }) : allowed.slice();
    if (!group.length) return;
    state.studyDays = normDayList(group);
    renderStudy();
  }

  // ================================================================== QUIZ
  function currentlySelectedPerson() {
    var q = state.quiz;
    if (q.manual || !state.roster.length) {
      var nm = String(q.manualName || '').trim();
      return nm ? { name: nm, line: q.manualLine || '기타', rosterId: null } : null;
    }
    if (q.pick) {
      for (var i = 0; i < state.roster.length; i++) {
        if (state.roster[i].id === q.pick) return { name: state.roster[i].name, line: state.roster[i].line, rosterId: state.roster[i].id };
      }
    }
    return null;
  }
  // 시험 진행 가능 여부: 자동 모드(매월 3주 월요일 06:00 ~ quizDurationDays일) 또는 수동 설정(quizOpen + 기간)
  function syncQuizScope(nowMs) {
    if (!isAutoQuizMode()) return state.quizCfg;
    var now = (nowMs == null ? Date.now() : nowMs);
    state.quizCfg.days = getAutoExamDays(now).slice();
    var info = getAutoQuizInfo(now);
    var p = info.active || info.next;
    if (p) state.quizCfg.session = p.monthKey;
    state.urlOverrides.days = false;
    state.urlOverrides.session = false;
    return state.quizCfg;
  }
  function getQuizAvailability(nowMs) {
    var s = state.settings || {};
    var now = (nowMs == null ? Date.now() : nowMs);
    if (isAutoQuizMode()) {
      var info = getAutoQuizInfo(now);
      var p = info.active || info.next;
      var baseAuto = {
        auto: true, open: false, state: 'idle', title: '', desc: '',
        openAt: p ? new Date(p.openMs) : null, closeAt: p ? new Date(p.closeMs) : null,
        openAtText: p ? p.openText : '', closeAtText: p ? p.closeText : '',
        period: p, activePeriod: info.active, nextPeriod: info.next, lastPeriod: info.last
      };
      if (info.active) return Object.assign(baseAuto, { open: true, state: 'open', title: '', desc: '' });
      var np = info.next;
      var scopeAtNext = np ? computeAutoStudyDays(np.openMs, s.autoStudyStart) : [];
      var scopeText = scopeAtNext.length ? ('출제 범위 ' + rangeLabel(scopeAtNext) + ' (' + scopeAtNext.length + '회차 누적)') : '';
      return Object.assign(baseAuto, {
        state: 'before',
        title: '현재 진행 중인 시험이 없습니다.',
        desc: np ? ('다음 자동 시험: ' + fmtExamPeriod(np) + (scopeText ? ' · ' + scopeText : '')) : ''
      });
    }
    var openAt = parseQuizDateTime(s.quizOpenAt, false);
    var closeAt = parseQuizDateTime(s.quizCloseAt, true);
    var base = { auto: false, open: false, openAt: openAt, closeAt: closeAt, openAtText: fmtQuizDateTime(s.quizOpenAt, false), closeAtText: fmtQuizDateTime(s.quizCloseAt, true) };
    if (s.quizOpen !== true) return Object.assign(base, { state: 'idle', title: '현재 진행 중인 시험이 없습니다.', desc: '' });
    if (openAt && now < openAt.getTime()) return Object.assign(base, { state: 'before', title: '시험 기간 전입니다.', desc: '(시작: ' + base.openAtText + ')' });
    if (closeAt && now > closeAt.getTime()) return Object.assign(base, { state: 'expired', title: '시험 기간이 마감되었습니다.', desc: '' });
    return Object.assign(base, { open: true, state: 'open', title: '', desc: '' });
  }
  var quizAutoTimer = null;
  function scheduleQuizAutoClose(avail) {
    if (quizAutoTimer) { clearTimeout(quizAutoTimer); quizAutoTimer = null; }
    if (!avail) return;
    var target = null;
    if (avail.state === 'open' && avail.closeAt) target = avail.closeAt.getTime();
    else if (avail.state === 'before' && avail.openAt) target = avail.openAt.getTime();
    if (!target) return;
    var ms = target - Date.now() + 400;
    if (ms > 0 && ms < 2147483000) {
      quizAutoTimer = setTimeout(function () {
        quizAutoTimer = null;
        if (state.tab === 'quiz') renderQuiz();
        if (state.tab === 'admin' && state.adminUnlocked) renderQuizPeriodUI();
      }, ms);
    }
  }
  function renderQuiz() {
    var q = state.quiz;
    $('#quizIntro').classList.toggle('hidden', q.started || q.submitted);
    $('#quizRun').classList.toggle('hidden', !q.started || q.submitted);
    $('#quizResult').classList.toggle('hidden', !q.submitted);
    if (!q.started && !q.submitted) renderQuizIntro();
    else if (q.started && !q.submitted) renderQuizRun();
    else renderQuizResult();
  }
  function renderQuizIntro() {
    syncQuizScope();
    var cfg = state.quizCfg;
    var pool = getPool(cfg.days);
    var effCount = Math.max(1, Math.min(cfg.count, pool.length || 1));
    var q = state.quiz;

    // 시험 열림/기간 판정 — 관리자 PIN 해제 상태에서는 닫혀 있어도 미리보기 가능
    var avail = getQuizAvailability();
    scheduleQuizAutoClose(avail);
    var adminPreview = !!state.adminUnlocked;
    var canTake = avail.open || adminPreview;
    var closedCard = $('#quizClosedCard');
    var openArea = $('#quizOpenArea');
    var previewBanner = $('#quizPreviewBanner');
    if (closedCard) closedCard.classList.toggle('hidden', canTake);
    if (openArea) openArea.classList.toggle('hidden', !canTake);
    if (previewBanner) previewBanner.classList.toggle('hidden', !(adminPreview && !avail.open));
    if (adminPreview && !avail.open) {
      var label = avail.state === 'before' ? '시작 전' : avail.state === 'expired' ? '마감됨' : '대기 중';
      var pv = $('#quizPreviewText');
      if (pv) pv.textContent = '👀 관리자 미리보기 (팀원 차단됨 · 현재 상태: ' + label + ')'; 
    }
    if (!canTake) {
      var ct = $('#quizClosedTitle');
      var cd = $('#quizClosedDesc');
      if (avail.auto && avail.state === 'before' && avail.nextPeriod) {
        var np = avail.nextPeriod;
        var sc = computeAutoStudyDays(np.openMs, state.settings.autoStudyStart);
        if (ct) ct.textContent = '현재 진행 중인 시험이 없습니다.';
        if (cd) cd.innerHTML = '🕒 다음 자동 시험<br><b class="auto-next-badge exam">' + esc(fmtExamPeriod(np)) + '</b>' +
          (sc.length ? '<br>출제 범위: <b>' + esc(rangeLabel(sc)) + '</b> (' + sc.length + '회차 누적)' : '');
      } else {
        if (ct) ct.textContent = avail.title;
        if (cd) cd.textContent = avail.desc || '';
      }
      var sb0 = $('#btnQuizStart'); if (sb0) sb0.disabled = true;
      return;
    }

    $('#quizInfoChips').innerHTML =
      '<span class="chip chip-badge">📘 ' + rangeLabel(cfg.days) + '</span>' +
      '<span class="chip chip-badge">✏️ ' + effCount + '문항</span>' +
      '<span class="chip chip-badge">👥 정원 ' + cfg.seats + '명</span>' +
      '<span class="chip chip-badge">🗓️ ' + esc(cfg.session) + '</span>' +
      (avail.open && avail.closeAt ? '<span class="chip chip-badge">🕒 마감 ' + esc(avail.closeAtText) + '</span>' : '') +
      (!avail.open ? '<span class="chip chip-badge">👀 관리자 미리보기 (팀원 차단됨)</span>' : '');

    // 응시자 명단 → 라인별 optgroup 드롭다운
    var hasRoster = state.roster.length > 0;
    var sel = $('#quizRosterSelect');
    var emptyEl = $('#quizRosterEmpty');
    $('#quizRosterCount').textContent = hasRoster ? (state.roster.length + '명') : '';
    if (hasRoster) {
      var opts = '<option value="">응시자를 선택하세요</option>';
      LINES.forEach(function (ln) {
        var list = state.roster.filter(function (r) { return r.line === ln; });
        if (!list.length) return;
        opts += '<optgroup label="' + esc(ln) + '">';
        list.forEach(function (r) {
          var done = !!findSubmitted(r.name, cfg.session, r.line);
          opts += '<option value="' + esc(r.id) + '">' + esc(r.name) + (done ? ' (응시완료)' : '') + '</option>';
        });
        opts += '</optgroup>';
      });
      opts += '<option value="__manual__">명단에 없음 (직접 입력)</option>';
      sel.innerHTML = opts;
      var curVal = q.manual ? '__manual__' : (q.pick || '');
      var exists = Array.prototype.some.call(sel.options, function (o) { return o.value === curVal; });
      sel.value = exists ? curVal : '';
      sel.classList.remove('hidden');
      emptyEl.classList.add('hidden');
      emptyEl.textContent = '';
    } else {
      sel.innerHTML = '';
      sel.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      emptyEl.textContent = '등록된 명단이 없습니다. 이름을 직접 입력하세요.';
    }

    var manualVisible = q.manual || !hasRoster;
    $('#quizManualArea').classList.toggle('hidden', !manualVisible);
    var nameInput = $('#quizNameInput');
    if (document.activeElement !== nameInput) nameInput.value = q.manualName || '';
    $('#quizLineSelect').value = q.manualLine || '기타';

    updateQuizSelectionUI();
  }
  function updateQuizSelectionUI() {
    var q = state.quiz, cfg = state.quizCfg;
    var p = currentlySelectedPerson();
    var prev = p ? findSubmitted(p.name, cfg.session, p.line) : null;
    var warn = $('#quizRetakeWarn');
    var startBtn = $('#btnQuizStart');
    var allowedNow = getQuizAvailability().open || !!state.adminUnlocked;
    if (!allowedNow) {
      warn.classList.add('hidden'); warn.innerHTML = '';
      startBtn.disabled = true;
      return;
    }
    var admin = !!state.adminUnlocked;
    if (p && prev && !(admin && q.overrideRetake)) {
      warn.classList.remove('hidden');
      warn.innerHTML = '🚫 <b>' + esc(p.name) + '</b> (' + esc(p.line || '기타') + ') 님은 이미 응시했습니다 (' + prev.score + '점 · ' + esc(fmtDateTime(prev.timestamp)) + ')<br>' +
        '<b>이미 이번 시험을 응시했습니다 (재응시 불가)</b>' +
        (admin ? '<br><button type="button" class="btn ghost small" data-action="retake-override">관리자: 다시 응시 허용</button>' : '');
      startBtn.disabled = true;
    } else {
      warn.classList.add('hidden'); warn.innerHTML = '';
      startBtn.disabled = !p;
    }
  }
  function startQuiz(p) {
    syncQuizScope();
    if (!getQuizAvailability().open && !state.adminUnlocked) { renderQuiz(); return; }
    var cfg = state.quizCfg;
    var prev = findSubmitted(p.name, cfg.session, p.line);
    if (prev && !(state.adminUnlocked && state.quiz.overrideRetake)) {
      showToast('이미 이번 시험을 응시했습니다 (재응시 불가)');
      renderQuizIntro();
      return;
    }
    var pool = getPool(cfg.days);
    if (!pool.length) { showToast('출제 범위에 문제가 없습니다.'); return; }
    var seats = Math.max(1, cfg.seats | 0);
    var count = Math.max(1, Math.min(cfg.count | 0, pool.length));
    var seatSets = buildSeatSets(cfg.days, seats, count, cfg.session);
    var slot = resolveSlot(p.name, cfg.session, seats);
    var s = seatSets[slot];
    var qs = presentQuestions(s, p.name, cfg.session);
    state.quiz = Object.assign(state.quiz, {
      started: true, submitted: false, name: p.name, line: p.line || '기타', rosterId: p.rosterId || null,
      manual: false, slot: slot, set: s.set, questions: qs, answers: new Array(qs.length).fill(null),
      idx: 0, result: null, saveStatus: '', overrideRetake: false
    });
    saveStore();
    renderQuiz();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function renderQuizRun() {
    var q = state.quiz;
    var n = q.questions.length;
    var cur = q.questions[q.idx];
    $('#quizRunName').textContent = q.name + ' · ' + q.line;
    $('#quizRunCount').textContent = (q.idx + 1) + ' / ' + n + '문항';
    $('#quizProgressBar').style.width = Math.round((q.idx + 1) / n * 100) + '%';

    var answered = q.answers[q.idx];
    var html = '<div class="q-meta">' + (q.idx + 1) + '번 문제 · ' + cur.day + '회차 범위 · 배정세트 ' + q.set + '</div>' +
      '<p class="q-text">' + esc(cur.question) + '</p>' +
      '<div class="opt-list">' + cur.options.map(function (opt, i) {
        return '<button type="button" class="opt' + (answered === i ? ' selected' : '') + '" data-opt="' + i + '">' +
          '<span class="opt-mark">' + OPT_MARKS[i] + '</span><span>' + esc(opt) + '</span></button>';
      }).join('') + '</div>';
    $('#questionCard').innerHTML = html;

    $('#btnQuizPrev').disabled = q.idx === 0;
    $('#btnQuizNext').classList.toggle('hidden', q.idx === n - 1);
    $('#btnQuizSubmit').classList.toggle('hidden', q.idx !== n - 1);
  }
  function renderQuizResult() {
    var q = state.quiz;
    var res = q.result; if (!res) return;
    var rec = res.rec, detail = res.detail;
    var pct = Math.max(0, Math.min(100, rec.score));
    var saveClass = /실패/.test(q.saveStatus || '') ? 'badge-err' : /전송|전송됨|확인 불가/.test(q.saveStatus || '') ? 'badge-pending' : 'badge-ok';
    var statusText = q.saveStatus || (state.settings.api ? '전송 중...' : '이 기기에 저장됨');
    var html = '<div class="card hero result-hero">' +
      '<div class="result-person">' + esc(rec.name) + ' · ' + esc(rec.line) + ' · ' + esc(fmtDateTime(rec.timestamp)) + '</div>' +
      '<div class="score-ring" style="--pct:' + pct + '%"><span class="score-num">' + rec.score + '</span><span class="score-unit">점</span></div>' +
      '<div class="chips" style="justify-content:center">' +
      '<span class="chip chip-badge">정답 ' + rec.correct + ' / ' + rec.count + '</span>' +
      '<span class="chip chip-badge">배정세트 ' + esc(rec.set) + '</span>' +
      '<span class="chip chip-badge">' + esc(rangeLabel(rec.days)) + '</span>' +
      '<span class="chip chip-badge">세션 ' + esc(rec.session) + '</span>' +
      '</div>' +
      '<div class="chips" style="justify-content:center"><span class="badge ' + saveClass + '">💾 ' + esc(statusText) + '</span></div>' +
      (state.settings.api && /실패/.test(statusText) ? '<div class="btn-row" style="justify-content:center"><button type="button" class="btn ghost small" data-action="resend">시트로 다시 전송</button></div>' : '') +
      '<div class="btn-row" style="justify-content:center">' +
      '<button type="button" class="btn ghost" data-action="go-study">📚 이 범위 학습 보기</button>' +
      '</div></div>';

    html += '<div class="card review-card">' +
      '<div class="section-head"><h3>문항별 해설</h3>' +
      '<button type="button" class="btn primary small" data-action="save-review-img">📷 해설 이미지 저장</button></div>' + detail.map(function (d, i) {
      var opts = d.options.map(function (opt, oi) {
        var cls = '';
        if (oi === d.answerIndex) cls = ' correct';
        else if (oi === d.chosen) cls = ' wrong';
        var mark = oi === d.answerIndex ? ' ✓ 정답' : (oi === d.chosen ? ' ✗ 내 선택' : '');
        return '<div class="review-opt' + cls + '">' + OPT_MARKS[oi] + '. ' + esc(opt) + mark + '</div>';
      }).join('');
      return '<div class="review-item">' +
        '<p class="review-q"><span class="rq-badge ' + (d.correct ? 'rq-ok' : 'rq-ng') + '">' + (d.correct ? '정답' : '오답') + '</span>' + (i + 1) + '. ' + esc(d.question) + '</p>' +
        '<div class="review-opts">' + opts + '</div>' +
        '<p class="review-exp"><b>해설</b> ' + esc(d.explanation) + '</p></div>';
    }).join('') + '</div>' +
      '<div class="btn-row"><button type="button" class="btn ghost" data-action="go-study">📚 이 범위 학습 보기</button></div>';

    $('#quizResult').innerHTML = html;
  }

  // ---------- v1.4.4: 문항별 해설 이미지(PNG) 생성·저장 ----------
  function wrapCanvasLines(ctx, text, maxW) {
    var s = String(text == null ? '' : text);
    var out = [];
    var paras = s.split(/\r?\n/);
    for (var pi = 0; pi < paras.length; pi++) {
      var para = paras[pi];
      if (!para) { out.push(''); continue; }
      var tokens = para.split(/(\s+)/);
      var line = '';
      for (var ti = 0; ti < tokens.length; ti++) {
        var tok = tokens[ti];
        if (!tok) continue;
        if (/^\s+$/.test(tok)) {
          if (line && /\S$/.test(line)) line += ' ';
          continue;
        }
        var trial = line + tok;
        if (ctx.measureText(trial).width <= maxW) { line = trial; continue; }
        if (line.trim()) { out.push(line.replace(/\s+$/, '')); line = ''; }
        if (ctx.measureText(tok).width <= maxW) { line = tok; continue; }
        var piece = '';
        for (var ci = 0; ci < tok.length; ci++) {
          var ch = tok.charAt(ci);
          if (piece && ctx.measureText(piece + ch).width > maxW) { out.push(piece); piece = ch; }
          else piece += ch;
        }
        line = piece;
      }
      if (line.trim()) out.push(line.replace(/\s+$/, ''));
    }
    if (!out.length) out.push('');
    return out;
  }
  function drawReviewImage(ctx, rec, detail, W, H) {
    var FONT = CHART_FONT;
    var padX = 30;
    var contentW = W - padX * 2;
    var C = { text: '#0e1a24', text2: '#33475a', muted: '#566878', border: '#ccd8e2', primary: '#0f9d50', ok: '#15803d', okSoft: '#dcfce7', danger: '#c62828', dangerSoft: '#fbeaea', box: '#f4f7fa', white: '#ffffff', sep: '#e2e9ef' };
    if (H) {
      ctx.fillStyle = C.white; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = C.primary; ctx.fillRect(0, 0, W, 10);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    var y = 42;
    // header: 이름·라인·점수·날짜·출제범위
    ctx.fillStyle = C.primary; ctx.font = '800 15px ' + FONT;
    if (H) ctx.fillText('TEAM 4 EDU · 문항별 해설', padX, y);
    y += 32;
    ctx.fillStyle = C.text; ctx.font = '800 27px ' + FONT;
    if (H) ctx.fillText(String(rec.name || '') + ' · ' + String(rec.line || '기타'), padX, y);
    y += 28;
    ctx.fillStyle = C.muted; ctx.font = '600 14px ' + FONT;
    if (H) ctx.fillText('점수 ' + rec.score + '점 (정답 ' + rec.correct + ' / ' + rec.count + ')  ·  세션 ' + (rec.session || '-') + '  ·  배정세트 ' + (rec.set || '-'), padX, y);
    y += 21;
    if (H) ctx.fillText('응시일 ' + fmtDateTimeFull(rec.timestamp) + '  ·  출제범위 ' + rangeLabel(rec.days), padX, y);
    y += 20;
    if (H) { ctx.strokeStyle = C.border; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(padX, y); ctx.lineTo(W - padX, y); ctx.stroke(); }
    y += 24;
    // items
    detail.forEach(function (d, i) {
      var ok = !!d.correct;
      var badgeW = 64, badgeH = 24;
      var qFont = '700 17px ' + FONT, qLineH = 25;
      ctx.font = qFont;
      var qTextX = padX + badgeW + 10;
      var qLines = wrapCanvasLines(ctx, (i + 1) + '. ' + d.question, contentW - badgeW - 10);
      if (H) {
        ctx.fillStyle = ok ? C.okSoft : C.dangerSoft;
        roundRect(ctx, padX, y - 18, badgeW, badgeH, 12); ctx.fill();
        ctx.fillStyle = ok ? C.ok : C.danger; ctx.font = '800 13px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(ok ? 'O 정답' : 'X 오답', padX + badgeW / 2, y - 18 + badgeH / 2 + 1);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = C.text; ctx.font = qFont;
        qLines.forEach(function (ln, li) { ctx.fillText(ln, qTextX, y + li * qLineH); });
      }
      y += qLines.length * qLineH + 8;
      // 내 답 · 정답
      var chosenOpt = (d.chosen != null && d.chosen >= 0 && d.options && d.options[d.chosen] != null)
        ? (OPT_MARKS[d.chosen] + '. ' + d.options[d.chosen]) : '미응답';
      var ansOpt = OPT_MARKS[d.answerIndex] + '. ' + d.options[d.answerIndex];
      var labelW = 48, aFont = '600 15px ' + FONT, aLineH = 22;
      function drawRow(label, text, colorHex, yTop) {
        var lines;
        ctx.font = aFont;
        lines = wrapCanvasLines(ctx, text, contentW - labelW);
        if (H) {
          ctx.fillStyle = C.muted; ctx.font = '800 14px ' + FONT;
          ctx.fillText(label, padX + 2, yTop + 15);
          ctx.fillStyle = colorHex; ctx.font = aFont;
          lines.forEach(function (ln, li) { ctx.fillText(ln, padX + labelW, yTop + 15 + li * aLineH); });
        }
        return lines.length * aLineH + 3;
      }
      y += drawRow('내 답', chosenOpt, ok ? C.ok : C.danger, y);
      y += drawRow('정답', ansOpt, C.ok, y);
      y += 4;
      // 해설 box
      var boxPadX = 12, boxPadY = 11, expLabelW = 42, eFont = '500 15px ' + FONT, eLineH = 23;
      ctx.font = eFont;
      var eLines = wrapCanvasLines(ctx, d.explanation || '해설이 없습니다.', contentW - boxPadX * 2 - expLabelW);
      var boxH = eLines.length * eLineH + boxPadY * 2;
      if (H) {
        ctx.fillStyle = C.box;
        roundRect(ctx, padX, y, contentW, boxH, 10); ctx.fill();
        ctx.fillStyle = C.primary; ctx.font = '800 14px ' + FONT;
        ctx.fillText('해설', padX + boxPadX, y + boxPadY + 15);
        ctx.fillStyle = C.text2; ctx.font = eFont;
        eLines.forEach(function (ln, li) { ctx.fillText(ln, padX + boxPadX + expLabelW, y + boxPadY + 15 + li * eLineH); });
      }
      y += boxH + 18;
      if (i < detail.length - 1) {
        if (H) { ctx.strokeStyle = C.sep; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(padX, y); ctx.lineTo(W - padX, y); ctx.stroke(); }
        y += 18;
      }
    });
    y += 4;
    if (H) {
      ctx.fillStyle = C.muted; ctx.font = '500 12px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText('TEAM 4 EDU · 생산 4팀 도금 기초교육 · 문항별 해설', W / 2, y + 14);
      ctx.textAlign = 'left';
    }
    y += 34;
    return Math.ceil(y);
  }
  function buildReviewImageCanvas(rec, detail) {
    var W = 640, SCALE = 2;
    var measureCanvas = document.createElement('canvas');
    measureCanvas.width = W; measureCanvas.height = 100;
    var mctx = measureCanvas.getContext('2d');
    var H = drawReviewImage(mctx, rec, detail, W, null);
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(H * SCALE);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawReviewImage(ctx, rec, detail, W, H);
    return canvas;
  }
  function reviewImageFilename(rec) {
    var d = parseTs(rec.timestamp) || new Date();
    var stamp = d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '_' + pad2(d.getHours()) + pad2(d.getMinutes());
    var safeName = String(rec.name || '응시자').replace(/[\\/:*?"<>|\s]+/g, '_');
    return 'TEAM4_EDU_해설_' + safeName + '_' + stamp + '.png';
  }
  var reviewPreviewEl = null;
  function closeReviewPreview() {
    if (reviewPreviewEl && reviewPreviewEl.parentNode) reviewPreviewEl.parentNode.removeChild(reviewPreviewEl);
    reviewPreviewEl = null;
  }
  function showReviewImagePreview(canvas, blob, filename) {
    closeReviewPreview();
    var dataUrl = '';
    try { dataUrl = canvas.toDataURL('image/png'); } catch (e) {}
    var wrap = document.createElement('div');
    wrap.className = 'img-preview-overlay';
    wrap.id = 'reviewImgPreview';
    wrap.innerHTML = '<div class="img-preview-card" role="dialog" aria-modal="true" aria-label="문항별 해설 이미지 미리보기">' +
      '<div class="img-preview-head"><b>📷 문항별 해설 이미지</b><button type="button" class="btn ghost small" data-pv="close">닫기</button></div>' +
      (dataUrl ? '<div class="img-preview-body"><img src="' + dataUrl + '" alt="문항별 해설 이미지" /></div>' : '') +
      '<p class="img-preview-hint">📱 모바일에서는 이미지를 길게 눌러 <b>사진에 저장</b>하거나 아래 <b>공유/저장</b> 버튼을 누르세요.</p>' +
      '<div class="btn-row" style="justify-content:center">' +
      '<button type="button" class="btn primary" data-pv="share">📤 공유/저장</button>' +
      '<button type="button" class="btn ghost" data-pv="close">닫기</button>' +
      '</div></div>';
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) { closeReviewPreview(); return; }
      var b = e.target.closest('[data-pv]'); if (!b) return;
      var act = b.dataset.pv;
      if (act === 'close') { closeReviewPreview(); return; }
      if (act === 'share') {
        var file = null;
        try { file = new File([blob], filename, { type: 'image/png' }); } catch (err) {}
        if (file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: 'TEAM 4 EDU 문항별 해설', text: '문항별 해설 이미지' }).catch(function () {});
        } else {
          downloadBlob(blob, filename);
          showToast('해설 이미지를 저장했습니다');
        }
      }
    });
    document.body.appendChild(wrap);
    reviewPreviewEl = wrap;
  }
  function exportReviewImage() {
    var res = state.quiz && state.quiz.result;
    if (!res || !res.rec || !res.detail || !res.detail.length) { showToast('저장할 문항별 해설이 없습니다'); return; }
    var canvas;
    try { canvas = buildReviewImageCanvas(res.rec, res.detail); }
    catch (e) { showToast('해설 이미지 생성 실패'); return; }
    var filename = reviewImageFilename(res.rec);
    canvas.toBlob(function (blob) {
      if (!blob) { showToast('해설 이미지 생성 실패'); return; }
      downloadBlob(blob, filename);
      showToast('문항별 해설 이미지를 저장했습니다');
      showReviewImagePreview(canvas, blob, filename);
    }, 'image/png');
  }
  function cancelQuizRun() {
    var q = state.quiz;
    if (!q || !q.started) return;
    var answered = (q.answers || []).filter(function (a) { return a != null; }).length;
    if (answered > 0) {
      if (!window.confirm('진행 중인 시험을 취소하고 이름 선택 화면으로 돌아갈까요?')) return;
    }
    resetQuizState();
    state.quiz.linePick = '전체';
    renderQuiz();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast('시험 응시를 취소했습니다');
  }
  function submitQuiz() {
    var q = state.quiz;
    var n = q.questions.length;
    var unanswered = q.answers.filter(function (a) { return a == null; }).length;
    if (unanswered > 0) {
      if (!window.confirm('아직 풀지 않은 문제가 ' + unanswered + '개 있습니다. 그래도 제출할까요?')) return;
    }
    var correct = 0;
    var detail = q.questions.map(function (qq, i) {
      var chosen = q.answers[i];
      var ok = chosen === qq.answerIndex;
      if (ok) correct++;
      return { qid: qq.qid, day: qq.day, question: qq.question, options: qq.options, answerIndex: qq.answerIndex, explanation: qq.explanation, chosen: chosen, correct: ok };
    });
    var score = Math.round(correct / n * 100);
    var now = new Date();
    var cfg = state.quizCfg;
    var rec = {
      id: 'r' + now.getTime().toString(36) + Math.random().toString(36).slice(2, 6),
      timestamp: now.toISOString(), month: localMonth(now),
      name: q.name, line: q.line || '기타', days: normDays(cfg.days), count: n, correct: correct, score: score,
      set: q.set, session: cfg.session,
      answers: q.answers.map(function (chosen, i) { return { qid: q.questions[i].qid, chosen: chosen, correct: chosen === q.questions[i].answerIndex }; }),
      source: 'local'
    };
    state.results.push(rec);
    saveStore();
    state.quiz.started = false; state.quiz.submitted = true;
    state.quiz.result = { rec: rec, detail: detail };
    state.quiz.saveStatus = state.settings.api ? '전송 중...' : '이 기기에 저장됨 (시트 미연결)';
    renderQuiz();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (state.settings.api) sendResultRemote(rec);
  }
  function sendResultRemote(rec) {
    if (!state.settings.api) return;
    var payload = { action: 'submit', record: toSheetRecord(rec) };
    state.quiz.saveStatus = '전송 중...';
    if (state.quiz.result && state.quiz.result.rec.id === rec.id) renderQuizResult();
    postJson(state.settings.api, payload).then(function (j) {
      var status;
      if (j && j.ok === false) status = '시트 전송 실패 — 이 기기에만 저장됨';
      else if (j && j.ok === true && !j.opaque) status = 'Google 시트에 저장됨 ✓';
      else status = 'Google 시트로 전송됨 (응답 확인 불가)';
      if (state.quiz.result && state.quiz.result.rec.id === rec.id) {
        state.quiz.saveStatus = status;
        renderQuizResult();
      }
      if (/저장됨 ✓/.test(status)) {
        if (state.remoteLoaded) fetchRemoteResults(true);
      } else if (/실패/.test(status)) {
        state.remoteStatus = 'fail'; renderHeader();
      }
    });
  }

  // ================================================================== ADMIN
  function renderAdmin() {
    var locked = !state.adminUnlocked;
    var lockEl = $('#adminLock');
    var contentEl = $('#adminContent');
    if (lockEl) lockEl.classList.toggle('hidden', !locked);
    if (contentEl) contentEl.classList.toggle('hidden', locked);
    if (locked) {
      var modalEl = $('#qbModal');
      if (modalEl) modalEl.classList.add('hidden');
      return;
    }
    renderStudyPublish();
    renderAdminSettingsValues();
    renderQbank();
    renderRoster();
    renderApiCard();
    renderResults();
  }

  // ---------- admin PIN lock ----------
  function tryUnlockAdminPin() {
    var input = $('#pinInput');
    var raw = String(input.value || '').replace(/\D/g, '').slice(0, 4);
    input.value = raw;
    var err = $('#pinError');
    if (raw.length !== 4) { err.textContent = '4자리 숫자를 입력하세요.'; return; }
    if (verifyAdminPin(raw)) {
      writeAdminSession(true);
      input.value = '';
      err.textContent = '';
      state.publishDraft = null;
      renderTabs(); renderHeader(); renderStudy(); renderAdmin(); renderQuiz();
      showToast('관리자 잠금을 해제했습니다');
    } else {
      err.textContent = 'PIN이 올바르지 않습니다';
      input.value = '';
      var card = $('#adminLock');
      card.classList.remove('shake');
      void card.offsetWidth;
      card.classList.add('shake');
      try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
    }
  }
  function lockAdmin() {
    writeAdminSession(false);
    state.studyAdminAll = false;
    state.publishDraft = null;
    var err = $('#pinError'); if (err) err.textContent = '';
    var input = $('#pinInput'); if (input) input.value = '';
    closeQbankEditor();
    renderTabs(); renderHeader(); renderStudy(); renderAdmin(); renderQuiz();
    showToast('관리자를 잠갔습니다');
  }

  // ---------- study publish (팀원 공개 교육 회차) ----------
  function buildSheetConfig() {
    var s = state.settings;
    var qb = state.qbank || defaultQbank();
    return {
      days: s.days.slice(), count: s.count, seats: s.seats, session: s.session, preventRetake: s.preventRetake,
      studyDays: normDayList(s.studyDays),
      quizOpen: s.quizOpen === true, quizOpenAt: s.quizOpenAt || '', quizCloseAt: s.quizCloseAt || '',
      autoStudySchedule: s.autoStudySchedule === true, autoStudyStart: s.autoStudyStart || '', studyManualOverride: s.studyManualOverride === true,
      autoQuizSchedule: s.autoQuizSchedule === true, quizDurationDays: clampInt(s.quizDurationDays, 1, 14, 2), quizManualOverride: s.quizManualOverride === true,
      customQuestions: qb.customQuestions,
      editedQuestions: qb.editedQuestions,
      disabledQuestionIds: qb.disabledQuestionIds
    };
  }
  function pushSheetConfig(onDone) {
    if (!state.settings.api) { if (onDone) onDone(null); return Promise.resolve(null); }
    return postJson(state.settings.api, { action: 'saveConfig', config: buildSheetConfig() }).then(function (j) {
      if (onDone) onDone(j);
      return j;
    });
  }
  function pushConfigToast(msg) {
    if (!state.settings.api) { showToast(msg + ' (이 기기에만 저장)'); return; }
    pushSheetConfig(function (j) {
      if (j && j.ok === false) showToast(msg + ' · 시트 반영 실패');
      else showToast(msg);
    });
  }
  function renderAutoStudyBox() {
    var s = state.settings;
    var now = Date.now();
    var autoOn = s.autoStudySchedule === true;
    var override = s.studyManualOverride === true;
    var autoDays = computeAutoStudyDays(now, s.autoStudyStart);
    var stEl = $('#autoStudyState');
    if (stEl) { stEl.textContent = autoOn ? 'ON' : 'OFF'; stEl.classList.toggle('off', !autoOn); }
    var tg = $('#btnToggleAutoStudy');
    if (tg) { tg.textContent = autoOn ? '자동 오픈 끄기' : '자동 오픈 켜기'; tg.classList.toggle('primary', !autoOn); tg.classList.toggle('ghost', autoOn); }
    var info = $('#autoStudyInfo');
    if (info) {
      if (autoOn) {
        info.innerHTML = override
          ? '✋ 수동 공개 범위가 우선 적용 중 — 자동 누적은 잠시 멈춤'
          : '자동 공개 범위: <b>' + (autoDays.length ? rangeLabel(autoDays) + ' (' + autoDays.length + '회차)' : '아직 없음') + '</b>';
      } else {
        var md = normDayList(s.studyDays);
        info.innerHTML = '자동 오픈 OFF — 수동 공개 범위 <b>' + (md.length ? rangeLabel(md) : '없음') + '</b> 사용 중';
      }
    }
    var nx = $('#autoStudyNext');
    if (nx) {
      var n = nextEduOpen(now, s.autoStudyStart);
      if (autoOn && n) {
        nx.innerHTML = '다음 자동 오픈: <b class="auto-next-badge">' + esc(fmtKstDateTime(n.openMs)) + '</b>' +
          (n.nextLesson ? ' → <b>' + n.nextLesson + '회차</b>' : ' (전체 회차 공개 완료)');
      } else if (autoOn) {
        nx.textContent = '후속 자동 오픈 일정이 없습니다.';
      } else {
        nx.textContent = '수동 공개 범위 모드 — 매월 1·2주 월요일 06:00 누적 오픈은 꺼져 있습니다.';
      }
    }
    var startInput = $('#setAutoStudyStart');
    if (startInput && document.activeElement !== startInput) startInput.value = s.autoStudyStart || AUTO_STUDY_START_DEFAULT;
    var ov = $('#studyOverrideInfo');
    if (ov) ov.classList.toggle('hidden', !(autoOn && override));
    var ot = $('#studyOverrideText');
    if (ot) {
      var sd = normDayList(s.studyDays);
      ot.textContent = '✋ 수동 공개 범위 적용 중: ' + (sd.length ? rangeLabel(sd) : '공개 없음');
    }
  }
  function renderStudyPublish() {
    if (!state.publishDraft) {
      state.publishDraft = isAutoStudyMode() ? computeAutoStudyDays() : normDayList(state.settings.studyDays);
    }
    var draft = normDayList(state.publishDraft);
    var saved = normDayList(state.settings.studyDays);
    var autoMode = isAutoStudyMode();
    var cur = autoMode ? computeAutoStudyDays() : saved;

    $('#studyPublishSummary').textContent = (autoMode ? '🤖 자동 · ' : '') + (cur.length
      ? ('현재 공개: ' + rangeLabel(cur) + ' (' + cur.length + '회차)')
      : '현재 공개 없음');

    var presets = [
      { key: '1', label: '1주차 · 1~5회차', days: [1, 2, 3, 4, 5] },
      { key: '2', label: '2주차 · 6~10회차', days: [6, 7, 8, 9, 10] },
      { key: 'all', label: '전체 · 1~10회차', days: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
      { key: 'none', label: '공개 안 함', days: [] }
    ];
    $('#publishPresets').innerHTML = presets.map(function (p) {
      return '<button type="button" class="chip' + (sameArr(p.days, draft) ? ' active' : '') + '" data-pub="' + p.key + '">' + p.label + '</button>';
    }).join('');

    $('#publishDayChips').innerHTML = LESSONS.map(function (l) {
      var on = draft.indexOf(l.day) >= 0;
      return '<button type="button" class="day-chip' + (on ? ' active' : '') + '" data-pday="' + l.day + '" aria-pressed="' + on + '">' +
        '<span>' + l.day + '회차</span><span class="dc-sub">' + fmtMonthDay(l.date).split(' ')[0] + '</span></button>';
    }).join('');
    renderAutoStudyBox();
  }
  function toggleAutoStudy() {
    if (!state.adminUnlocked) return;
    var s = state.settings;
    s.autoStudySchedule = s.autoStudySchedule !== true;
    s.studyManualOverride = false;
    state.publishDraft = null;
    saveStore();
    renderStudyPublish();
    renderStudy();
    pushConfigToast(s.autoStudySchedule ? '교육 자동 오픈을 켰습니다 (매월 1·2주 월요일 06:00 누적)' : '교육 자동 오픈을 껐습니다 (수동 공개 범위 사용)');
  }
  function restoreAutoStudy() {
    if (!state.adminUnlocked) return;
    state.settings.studyManualOverride = false;
    state.publishDraft = null;
    saveStore();
    renderStudyPublish();
    renderStudy();
    pushConfigToast('교육 자동 오픈으로 되돌렸습니다');
  }
  function saveAutoStudyStart() {
    if (!state.adminUnlocked) return;
    var v = normDateOnly($('#setAutoStudyStart').value);
    if (!v) { showToast('기준 시작일을 YYYY-MM-DD 형식으로 입력하세요'); return; }
    state.settings.autoStudyStart = v;
    state.publishDraft = null;
    saveStore();
    renderStudyPublish();
    renderStudy();
    pushConfigToast('기준 시작일을 ' + v + '로 저장했습니다');
  }
  function onPublishPresetClick(e) {
    var btn = e.target.closest('[data-pub]'); if (!btn) return;
    var k = btn.dataset.pub;
    state.publishDraft = k === '1' ? [1, 2, 3, 4, 5] : k === '2' ? [6, 7, 8, 9, 10] : k === 'all' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [];
    renderStudyPublish();
  }
  function onPublishDayChipClick(e) {
    var btn = e.target.closest('[data-pday]'); if (!btn) return;
    var day = parseInt(btn.dataset.pday, 10);
    var draft = normDayList(state.publishDraft);
    var i = draft.indexOf(day);
    if (i >= 0) draft.splice(i, 1); else draft.push(day);
    state.publishDraft = normDayList(draft);
    renderStudyPublish();
  }
  function saveStudyPublish() {
    var draft = normDayList(state.publishDraft);
    var s = state.settings;
    var wasAuto = isAutoStudyMode();
    s.studyDays = draft.slice();
    if (s.autoStudySchedule === true) s.studyManualOverride = true; // 수동 공개 범위가 자동 누적보다 우선
    state.remoteStudyDays = s.api ? draft.slice() : null;
    state.publishDraft = null;
    saveStore();
    renderStudyPublish();
    renderStudy();
    if (!s.api) {
      showToast(wasAuto ? '수동 공개 범위로 덮어썼습니다 (이 기기에만 저장)' : (draft.length ? '공개 범위를 저장했습니다 (이 기기에만 저장)' : '공개 회차를 모두 해제했습니다 (이 기기에만 저장)'));
      return;
    }
    pushSheetConfig(function (j) {
      if (j && j.ok === false) showToast('이 기기에 저장됨 · 시트 반영 실패');
      else if (j && j.ok && j.opaque) showToast('공개 범위 저장 · 시트로 전송됨 (응답 확인 불가)');
      else showToast(wasAuto ? '수동 공개 범위를 저장하고 시트에 반영했습니다 ✓' : (draft.length ? '공개 범위를 저장하고 시트에 반영했습니다 ✓' : '공개 회차를 모두 해제하고 시트에 반영했습니다 ✓'));
    });
  }
  function copyPublicStudyLink() {
    var days = getPublicStudyDays();
    if (!days.length) { showToast('공개된 회차가 없습니다. 먼저 공개 범위를 저장하세요'); return; }
    copyText(studyLink(days), '공개 학습 링크(' + rangeLabel(days) + ')를 복사했습니다');
  }
  function copyPublicQuizLink() {
    syncSettingsFromInputs();
    copyText(quizLinkFrom(state.quizCfg), '카톡 시험 링크를 복사했습니다');
  }
  function viewAllStudyAsAdmin() {
    if (!state.adminUnlocked) return;
    state.studyAdminAll = true;
    state.studyDays = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    switchTab('study');
  }
  function exitStudyAdminAll() {
    state.studyAdminAll = false;
    state.urlStudyDays = null;
    state.studyDays = getPublicStudyDays();
    renderStudy();
  }

  // ---------- question bank management ----------
  function qbankCounts() {
    var eff = effectiveQuestions();
    var active = eff.filter(function (q) { return q.active; });
    var custom = eff.filter(function (q) { return q.custom; }).length;
    var edited = eff.filter(function (q) { return q.edited; }).length;
    return { total: eff.length, active: active.length, custom: custom, edited: edited, off: eff.length - active.length };
  }
  function effById(id) {
    var eff = effectiveQuestions();
    for (var i = 0; i < eff.length; i++) if (eff[i].id === id) return eff[i];
    return null;
  }
  function renderQbank() {
    var eff = effectiveQuestions();
    var c = qbankCounts();
    $('#qbankSummary').textContent = '출제 가능 ' + c.active + '문항 · 비활성 ' + c.off + ' · 직접 추가 ' + c.custom + ' · 수정 ' + c.edited;

    var filter = state.qbankFilter;
    if (filter !== '전체' && !LESSONS.some(function (l) { return l.day === filter; })) filter = '전체';
    state.qbankFilter = filter;

    var countsByDay = {};
    eff.forEach(function (q) { var k = 'd' + q.day; var v = countsByDay[k] || { total: 0, active: 0 }; v.total++; if (q.active) v.active++; countsByDay[k] = v; });

    $('#qbankDayFilter').innerHTML = '<button type="button" class="chip small-chip' + (filter === '전체' ? ' active' : '') + '" data-qbf="all">전체 ' + eff.length + '</button>' +
      LESSONS.map(function (l) {
        var v = countsByDay['d' + l.day] || { total: 0, active: 0 };
        return '<button type="button" class="chip small-chip' + (filter === l.day ? ' active' : '') + '" data-qbf="' + l.day + '">' + l.day + '회차 ' + v.active + '/' + v.total + '</button>';
      }).join('');

    var list = filter === '전체' ? eff : eff.filter(function (q) { return q.day === filter; });
    $('#qbankList').innerHTML = list.map(function (q) {
      var flags = '';
      if (q.custom) flags += '<span class="qb-flag qb-flag-custom">직접 추가</span>';
      if (q.edited) flags += '<span class="qb-flag qb-flag-edited">수정됨</span>';
      if (!q.active) flags += '<span class="qb-flag qb-flag-off">비활성</span>';
      var opts = q.options.map(function (o, i) {
        return '<span class="qb-opt' + (i === q.answerIndex ? ' correct' : '') + '">' + OPT_MARKS[i] + '. ' + esc(o) + (i === q.answerIndex ? ' ✓' : '') + '</span>';
      }).join('');
      return '<div class="qbank-item' + (q.active ? '' : ' off') + '" data-qid="' + esc(q.id) + '">' +
        '<div class="qb-head">' +
        '<span class="qb-day">' + q.day + '회차</span>' + flags +
        '<label class="qb-toggle"><input type="checkbox" data-qb-toggle="' + esc(q.id) + '"' + (q.active ? ' checked' : '') + '> 출제 포함</label>' +
        '<button type="button" class="qb-btn" data-qb-edit="' + esc(q.id) + '">✏️ 수정</button>' +
        '<button type="button" class="qb-btn danger" data-qb-del="' + esc(q.id) + '">🗑 ' + (q.custom ? '삭제' : '비활성') + '</button>' +
        '</div>' +
        '<p class="qb-q">' + esc(q.question) + '</p>' +
        '<div class="qb-opts">' + opts + '</div>' +
        (q.explanation ? '<p class="qb-exp"><b>해설</b> ' + esc(q.explanation) + '</p>' : '') +
        '</div>';
    }).join('') || '<div class="hint-box">이 회차에 등록된 문제가 없습니다.</div>';
  }
  function persistQbank(msg) {
    saveStore();
    renderQbank();
    renderAdminSettingsValues();
    renderStudy();
    if (state.quiz && !state.quiz.started && !state.quiz.submitted) renderQuiz();
    if (!state.settings.api) { showToast(msg + ' (이 기기에 저장)'); return; }
    pushSheetConfig(function (j) {
      if (j && j.ok === false) showToast(msg + ' · 시트 반영 실패');
      else if (j && j.ok && j.opaque) showToast(msg + ' · 시트로 전송됨(응답 확인 불가)');
      else showToast(msg + ' ✓ 시트 반영');
    });
  }
  function onQbankFilterClick(e) {
    var btn = e.target.closest('[data-qbf]'); if (!btn) return;
    var v = btn.dataset.qbf;
    state.qbankFilter = v === 'all' ? '전체' : parseInt(v, 10);
    renderQbank();
  }
  function onQbankToggle(id, on) {
    var qb = state.qbank;
    var idx = qb.disabledQuestionIds.indexOf(id);
    if (on) { if (idx >= 0) qb.disabledQuestionIds.splice(idx, 1); }
    else if (idx < 0) qb.disabledQuestionIds.push(id);
    persistQbank(on ? '문제를 출제에 포함했습니다' : '문제를 출제에서 제외했습니다');
  }
  function onQbankDelete(id) {
    var q = effById(id);
    if (!q) return;
    if (q.custom) {
      if (!window.confirm('직접 추가한 문제를 삭제할까요?')) return;
      state.qbank.customQuestions = state.qbank.customQuestions.filter(function (x) { return x.id !== id; });
      state.qbank.disabledQuestionIds = state.qbank.disabledQuestionIds.filter(function (x) { return x !== id; });
      persistQbank('문제를 삭제했습니다');
    } else {
      if (state.qbank.disabledQuestionIds.indexOf(id) >= 0) { showToast('이미 비활성 상태입니다'); return; }
      if (!window.confirm('기본 문제는 삭제할 수 없어 출제에서 제외(비활성)합니다. 계속할까요?')) return;
      state.qbank.disabledQuestionIds.push(id);
      persistQbank('기본 문제를 비활성으로 전환했습니다');
    }
  }
  function openQbankEditor(id) {
    var modal = $('#qbModal');
    var editing = id ? effById(id) : null;
    state.qbankEditing = id ? id : '__new__';
    $('#qbModalTitle').textContent = editing ? '문제 수정 · ' + editing.day + '회차' : '새 문제 추가';
    var daySel = $('#qbDay');
    if (!daySel.options.length) {
      LESSONS.forEach(function (l) {
        var o = document.createElement('option'); o.value = String(l.day); o.textContent = l.day + '회차'; daySel.appendChild(o);
      });
    }
    daySel.value = String(editing ? editing.day : (state.qbankFilter === '전체' ? 1 : state.qbankFilter));
    $('#qbQuestion').value = editing ? editing.question : '';
    for (var i = 0; i < 4; i++) $('#qbOpt' + i).value = editing ? editing.options[i] : '';
    $('#qbAnswer').value = String(editing ? editing.answerIndex : 0);
    $('#qbExplanation').value = editing ? editing.explanation : '';
    $('#qbError').textContent = '';
    modal.classList.remove('hidden');
    setTimeout(function () { try { $('#qbQuestion').focus(); } catch (e) {} }, 30);
  }
  function closeQbankEditor() {
    state.qbankEditing = null;
    var modal = $('#qbModal');
    if (modal) modal.classList.add('hidden');
  }
  function saveQbankEditor() {
    var day = clampInt($('#qbDay').value, 1, 10, 1);
    var question = String($('#qbQuestion').value || '').trim();
    var opts = [0, 1, 2, 3].map(function (i) { return String($('#qbOpt' + i).value || '').trim(); });
    var answerIndex = clampInt($('#qbAnswer').value, 0, 3, 0);
    var explanation = String($('#qbExplanation').value || '').trim();
    if (!question) { $('#qbError').textContent = '질문을 입력하세요.'; return; }
    if (opts.some(function (o) { return !o; })) { $('#qbError').textContent = '보기 A~D 4개를 모두 입력하세요.'; return; }
    var id = state.qbankEditing;
    if (!id) return;
    if (id === '__new__') {
      var nid = 'cq' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      state.qbank.customQuestions.push({ id: nid, day: day, question: question, options: opts, answerIndex: answerIndex, explanation: explanation });
      closeQbankEditor();
      persistQbank('새 문제를 추가했습니다');
      return;
    }
    var custom = null;
    for (var i = 0; i < state.qbank.customQuestions.length; i++) if (state.qbank.customQuestions[i].id === id) custom = state.qbank.customQuestions[i];
    if (custom) {
      custom.day = day; custom.question = question; custom.options = opts; custom.answerIndex = answerIndex; custom.explanation = explanation;
      closeQbankEditor();
      persistQbank('문제를 수정했습니다');
      return;
    }
    var base = baseQById(id);
    if (!base) { closeQbankEditor(); return; }
    var diff = {};
    if (day !== base.day) diff.day = day;
    if (question !== base.question) diff.question = question;
    if (!sameArr(opts, base.options)) diff.options = opts;
    if (answerIndex !== base.answerIndex) diff.answerIndex = answerIndex;
    if (explanation !== base.explanation) diff.explanation = explanation;
    if (Object.keys(diff).length) state.qbank.editedQuestions[id] = diff;
    else delete state.qbank.editedQuestions[id];
    closeQbankEditor();
    persistQbank(Object.keys(diff).length ? '문제 수정을 저장했습니다' : '기본 문제와 같아 수정을 해제했습니다');
  }
  function restoreDefaultQbank() {
    var c = qbankCounts();
    if (!c.custom && !c.edited && !c.off) { showToast('이미 기본 문제은행 그대로입니다'); return; }
    if (!window.confirm('직접 추가한 문제와 수정·비활성 설정을 모두 지우고 기본 50문항으로 되돌릴까요?')) return;
    state.qbank = defaultQbank();
    state.qbankFilter = '전체';
    persistQbank('기본 문제은행으로 복원했습니다');
  }

  function renderAdminSettingsValues() {
    var s = state.settings;
    var autoMode = isAutoQuizMode();
    syncQuizScope();
    var scopeDays = autoMode ? state.quizCfg.days : s.days;
    var chipsEl = $('#adminDayChips');
    if (chipsEl) {
      chipsEl.classList.toggle('auto-locked', autoMode);
      chipsEl.innerHTML = LESSONS.map(function (l) {
        var on = scopeDays.indexOf(l.day) >= 0;
        return '<button type="button" class="day-chip' + (on ? ' active' : '') + '" data-sday="' + l.day + '" aria-pressed="' + on + '">' +
          '<span>' + l.day + '회차</span><span class="dc-sub">' + monthShort(l.date ? l.date.slice(0, 7) : '') + '</span></button>';
      }).join('');
    }
    var note = $('#quizScopeAutoNote');
    if (note) {
      note.classList.toggle('hidden', !autoMode);
      if (autoMode) note.textContent = '🤖 자동 모드 — 누적 공개 회차(' + rangeLabel(scopeDays) + ')가 출제 범위로 자동 적용됩니다.';
    }
    $('#setCount').value = s.count;
    $('#setSeats').value = s.seats;
    $('#setSession').value = s.session;
    $('#setPreventRetake').checked = true; // v1.4.4: 재응시 항상 차단
    renderCountPresets();
    renderQuizPeriodUI();
    updateAdminSettingsSummary();
  }
  // ---------- 시험 진행 상태 · 시험 기간 (v1.4.1 자동 스케줄 + 수동 제어) ----------
  function renderQuizPeriodUI() {
    var s = state.settings || {};
    var now = Date.now();
    var autoOn = s.autoQuizSchedule === true;
    var override = s.quizManualOverride === true;
    syncQuizScope(now);
    var avail = getQuizAvailability(now);

    // --- 자동 시험 카드 ---
    var stEl = $('#autoQuizState');
    if (stEl) { stEl.textContent = autoOn ? 'ON' : 'OFF'; stEl.classList.toggle('off', !autoOn); }
    var atg = $('#btnToggleAutoQuiz');
    if (atg) { atg.textContent = autoOn ? '자동 오픈 끄기' : '자동 오픈 켜기'; atg.classList.toggle('primary', !autoOn); atg.classList.toggle('ghost', autoOn); }
    var info = getAutoQuizInfo(now);
    var curP = info.active || info.next;
    var nx = $('#autoQuizNext');
    if (nx) {
      if (info.active) {
        nx.innerHTML = '🟢 자동 시험 진행 중: <b class="auto-next-badge exam">' + esc(fmtExamPeriod(info.active)) + '</b>';
      } else if (info.next) {
        nx.innerHTML = '다음 자동 시험: <b class="auto-next-badge">' + esc(fmtExamPeriod(info.next)) + '</b>';
      } else {
        nx.textContent = '자동 시험 일정이 없습니다.';
      }
    }
    var sc = $('#autoQuizScope');
    if (sc) {
      var scopeDays = curP ? computeAutoStudyDays(curP.openMs, s.autoStudyStart) : computeAutoStudyDays(now, s.autoStudyStart);
      if (!scopeDays.length) scopeDays = normDays(s.days || [1, 2, 3, 4, 5]);
      sc.innerHTML = '자동 출제 범위(누적): <b>' + esc(rangeLabel(scopeDays)) + '</b> (' + scopeDays.length + '회차) <span class="muted">— 월이 지날수록 누적</span>';
    }
    var mc = $('#autoQuizMonth');
    if (mc) {
      var items = monthScheduleItems(now);
      var startStr = resolveStudyStart();
      var preNote = items.length && items.every(function (it) { return it.pre; })
        ? '<span class="muted"> (' + fmtKstDateTime(kstMs(+startStr.slice(0, 4), +startStr.slice(5, 7), +startStr.slice(8, 10), AUTO_OPEN_HOUR, 0, 0)) + ' 오픈 전)</span>' : '';
      mc.innerHTML = '이번 달 일정' + preNote + ': ' + items.map(function (it) {
        var lbl = it.nth + '주(' + (+it.date.slice(5, 7)) + '/' + (+it.date.slice(8, 10)) + ')';
        if (it.pre) return '<span class="auto-sched-chip skip">' + lbl + ' 오픈 전</span>';
        if (it.role === 'edu') return '<span class="auto-sched-chip edu' + (it.done ? ' done' : '') + '">' + lbl + ' 교육</span>';
        if (it.role === 'exam') return '<span class="auto-sched-chip exam' + (it.done ? ' done' : '') + '">' + lbl + ' 시험</span>';
        return '<span class="auto-sched-chip skip">' + lbl + ' 없음</span>';
      }).join(' ');
    }
    var durEl = $('#setQuizDurationDays');
    if (durEl && document.activeElement !== durEl) durEl.value = clampInt(s.quizDurationDays, 1, 14, 2);
    var ov = $('#quizOverrideInfo');
    if (ov) ov.classList.toggle('hidden', !(autoOn && override));

    // --- 상태 배지 ---
    var badge = $('#quizPeriodBadge');
    if (badge) {
      if (avail.auto) {
        if (avail.state === 'open') { badge.textContent = '🟢 진행 중 (자동)'; badge.className = 'badge badge-ok'; }
        else if (avail.nextPeriod) { badge.textContent = '⏳ 다음 자동 시험 ' + avail.nextPeriod.openText; badge.className = 'badge badge-pending'; }
        else { badge.textContent = '⚪ 대기 중'; badge.className = 'badge badge-local'; }
      } else if (avail.state === 'open') { badge.textContent = '🟢 진행 중'; badge.className = 'badge badge-ok'; }
      else if (avail.state === 'before') { badge.textContent = '⏳ 시작 전 (' + avail.openAtText + ' 시작)'; badge.className = 'badge badge-pending'; }
      else if (avail.state === 'expired') { badge.textContent = '🔴 마감됨 (' + avail.closeAtText + ' 경과)'; badge.className = 'badge badge-err'; }
      else { badge.textContent = '⚪ 대기 중 (닫힘)'; badge.className = 'badge badge-local'; }
    }

    // --- 수동 제어 ---
    var toggle = $('#btnQuizOpenToggle');
    if (toggle) {
      var on = s.quizOpen === true;
      toggle.textContent = on ? '🟢 시험 진행 중 (열림)' : '⚪ 시험 대기 중 (닫힘)';
      toggle.classList.toggle('primary', on);
      toggle.classList.toggle('ghost', !on);
      toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var oa = $('#setQuizOpenAt'); if (oa && document.activeElement !== oa) oa.value = s.quizOpenAt || '';
    var ca = $('#setQuizCloseAt'); if (ca && document.activeElement !== ca) ca.value = s.quizCloseAt || '';

    var sum = $('#quizPeriodSummary');
    if (sum) {
      if (avail.auto) {
        if (avail.state === 'open' && avail.activePeriod) {
          sum.textContent = '자동 시험 진행 중: ' + fmtExamPeriod(avail.activePeriod) + ' · 출제 범위 ' + rangeLabel(state.quizCfg.days);
        } else if (avail.nextPeriod) {
          sum.textContent = '자동 스케줄 적용 중 — 다음 자동 시험: ' + fmtExamPeriod(avail.nextPeriod) + ' · 출제 범위 ' + rangeLabel(state.quizCfg.days);
        } else {
          sum.textContent = '자동 스케줄 적용 중';
        }
      } else {
        sum.textContent = '수동 설정 — 시험 기간: ' + (avail.openAtText || '제한 없음') + ' ~ ' + (avail.closeAtText || '제한 없음');
      }
    }
  }
  function toggleQuizOpen() {
    if (!state.adminUnlocked) return;
    var s = state.settings;
    if (isAutoQuizMode()) { s.quizManualOverride = true; s.quizOpen = false; } // 자동 → 수동 전환 뒤 아래에서 한 번 더 토글
    s.quizOpen = s.quizOpen !== true;
    applySettingsToQuizCfg();
    syncQuizScope();
    saveStore();
    renderAdminSettingsValues();
    renderQuiz();
    var msg = (s.quizOpen ? '시험을 열었습니다' : '시험을 닫았습니다') + (s.autoQuizSchedule ? ' (수동 설정 우선)' : '');
    pushConfigToast(msg);
  }
  function saveQuizPeriod() {
    if (!state.adminUnlocked) return;
    var s = state.settings;
    var oaRaw = normQuizDateTime($('#setQuizOpenAt').value);
    var caRaw = normQuizDateTime($('#setQuizCloseAt').value);
    var oa = parseQuizDateTime(oaRaw, false), ca = parseQuizDateTime(caRaw, true);
    if (oa && ca && oa.getTime() > ca.getTime()) {
      showToast('시작 일시가 종료 일시보다 늦습니다');
      renderQuizPeriodUI();
      return;
    }
    s.quizOpenAt = oaRaw;
    s.quizCloseAt = caRaw;
    s.quizManualOverride = true; // 수동 기간 설정이 자동 스케줄보다 우선
    saveStore();
    renderAdminSettingsValues();
    renderQuiz();
    var msg = '시험 기간을 저장했습니다' + (s.autoQuizSchedule ? ' (수동 설정 우선)' : '');
    if (!s.api) { showToast(msg + ' (이 기기에만 저장)'); return; }
    pushSheetConfig(function (j) {
      if (j && j.ok === false) showToast('시험 기간 저장 · 시트 반영 실패');
      else showToast(msg);
    });
  }
  function clearQuizPeriod() {
    if (!state.adminUnlocked) return;
    var s = state.settings;
    if (isAutoQuizMode()) { showToast('자동 모드에서는 시험 기간이 자동으로 정해집니다'); return; }
    s.quizOpenAt = '';
    s.quizCloseAt = '';
    saveStore();
    renderAdminSettingsValues();
    renderQuiz();
    if (s.api) {
      pushSheetConfig(function (j) {
        if (j && j.ok === false) showToast('기간 비우기 · 시트 반영 실패');
        else showToast('시험 기간을 비웠습니다');
      });
    } else {
      showToast('시험 기간을 비웠습니다 (이 기기에만 저장)');
    }
  }
  function toggleAutoQuiz() {
    if (!state.adminUnlocked) return;
    var s = state.settings;
    s.autoQuizSchedule = s.autoQuizSchedule !== true;
    s.quizManualOverride = false;
    if (!s.autoQuizSchedule) s.quizOpen = false; // 자동 OFF → 수동 제어는 닫힘 상태에서 시작(의도치 않게 열리지 않도록)
    applySettingsToQuizCfg();
    syncQuizScope();
    saveStore();
    renderAdminSettingsValues();
    renderQuiz();
    pushConfigToast(s.autoQuizSchedule ? '시험 자동 오픈을 켰습니다 (매월 3주 월요일 06:00 · 기본 2일간)' : '시험 자동 오픈을 껐습니다 (수동 제어 · 닫힘 상태)');
  }
  function restoreAutoQuiz() {
    if (!state.adminUnlocked) return;
    state.settings.quizManualOverride = false;
    applySettingsToQuizCfg();
    syncQuizScope();
    saveStore();
    renderAdminSettingsValues();
    renderQuiz();
    pushConfigToast('시험 자동 스케줄로 되돌렸습니다');
  }
  function saveQuizDuration() {
    if (!state.adminUnlocked) return;
    var v = clampInt($('#setQuizDurationDays').value, 1, 14, 2);
    state.settings.quizDurationDays = v;
    saveStore();
    renderQuizPeriodUI();
    renderQuiz();
    pushConfigToast('시험 기간을 ' + v + '일로 저장했습니다');
  }
  function renderCountPresets() {
    var el = $('#countPresets');
    if (!el) return;
    var cur = clampInt($('#setCount') ? $('#setCount').value : state.settings.count, 1, 50, state.settings.count);
    el.innerHTML = [5, 10, 15, 20].map(function (n) {
      return '<button type="button" class="chip small-chip' + (cur === n ? ' active' : '') + '" data-count="' + n + '">' + n + '문항</button>';
    }).join('');
  }
  function setQuizCount(n, fromPreset) {
    var v = clampInt(n, 1, 50, state.settings.count);
    var input = $('#setCount');
    if (input) input.value = v;
    syncSettingsFromInputs();
    renderCountPresets();
    if (!state.quiz.started && !state.quiz.submitted) renderQuiz();
    if (fromPreset) showToast(v + '문항으로 설정했습니다');
    if (state.settings.api) pushSheetConfig(function (j) {
      if (j && j.ok === false) showToast(v + '문항 저장 · 시트 반영 실패');
    });
  }
  function updateAdminSettingsSummary() {
    var s = state.settings;
    var autoMode = isAutoQuizMode();
    var effDays = autoMode ? state.quizCfg.days : s.days;
    var eff = Math.max(1, Math.min(s.count, getPool(effDays).length || 1));
    var el = $('#adminSettingsSummary');
    if (!el) return;
    el.innerHTML = '현재 설정: <b>' + rangeLabel(effDays) + '</b> · <b>' + eff + '문항</b> · 정원 <b>' + s.seats + '명</b> · 세션 <b>' + esc(autoMode ? state.quizCfg.session : s.session) + '</b>' +
      (autoMode ? ' · 🤖 자동 스케줄' : '') +
      ' · 재응시 차단 ON';
  }
  function syncSettingsFromInputs() {
    var s = state.settings;
    s.count = clampInt($('#setCount').value, 1, 50, s.count);
    s.seats = clampInt($('#setSeats').value, 1, 500, s.seats);
    s.session = String($('#setSession').value || '').trim().slice(0, 40) || defaultSession();
    s.preventRetake = true; // v1.4.4: 재응시 항상 차단 (토글 없음)
    applySettingsToQuizCfg();
    syncQuizScope();
    saveStore();
    renderCountPresets();
    updateAdminSettingsSummary();
  }
  function onAdminDayChipClick(e) {
    var btn = e.target.closest('[data-sday]'); if (!btn) return;
    if (isAutoQuizMode()) { showToast('자동 모드에서는 누적 공개 회차가 출제 범위로 자동 적용됩니다'); return; }
    var day = parseInt(btn.dataset.sday, 10);
    var days = state.settings.days.slice();
    var i = days.indexOf(day);
    if (i >= 0) { if (days.length === 1) { showToast('최소 1개 회차는 선택해야 합니다'); return; } days.splice(i, 1); }
    else days.push(day);
    state.settings.days = normDays(days);
    applySettingsToQuizCfg(); saveStore();
    renderAdminSettingsValues();
  }

  // ---------- roster ----------
  function rosterSessionResults() {
    var sess = state.quizCfg.session;
    return getActualResults().filter(function (r) { return String(r.session || '') === String(sess || ''); });
  }
  function renderRoster() {
    var roster = state.roster;
    var sessRes = rosterSessionResults();
    var doneNames = {};
    sessRes.forEach(function (r) { doneNames[r.name] = true; });
    var doneCount = roster.filter(function (r) { return doneNames[r.name]; }).length;
    $('#rosterSummary').textContent = roster.length ? ('등록 ' + roster.length + '명 · 응시 완료 ' + doneCount + '명 / 미응시 ' + (roster.length - doneCount) + '명 (세션 ' + state.quizCfg.session + ')') : '등록된 응시자가 없습니다';

    var filterLines = ['전체'].concat(LINES.filter(function (ln) { return roster.some(function (r) { return r.line === ln; }); }));
    if (filterLines.indexOf(state.rosterFilter) < 0) state.rosterFilter = '전체';
    $('#rosterFilterChips').innerHTML = filterLines.map(function (ln) {
      return '<button type="button" class="chip small-chip' + (state.rosterFilter === ln ? ' active' : '') + '" data-rfilter="' + esc(ln) + '">' + esc(ln) + '</button>';
    }).join('');

    var list = roster.filter(function (r) { return state.rosterFilter === '전체' || r.line === state.rosterFilter; });
    $('#rosterList').innerHTML = list.length ? list.map(function (r) {
      var done = !!doneNames[r.name];
      return '<div class="roster-row" data-id="' + esc(r.id) + '">' +
        '<input type="text" class="rr-name" value="' + esc(r.name) + '" maxlength="30" aria-label="이름">' +
        '<select class="rr-line" aria-label="라인">' + LINES.map(function (ln) {
          return '<option value="' + ln + '"' + (r.line === ln ? ' selected' : '') + '>' + ln + '</option>';
        }).join('') + '</select>' +
        '<span class="status-badge ' + (done ? 'status-done' : 'status-wait') + '">' + (done ? '응시 완료' : '미응시') + '</span>' +
        '<button type="button" class="roster-del" data-action="del-roster" title="삭제" aria-label="삭제">🗑</button>' +
        '</div>';
    }).join('') : '<div class="hint-box">명단이 없습니다.</div>';

    $('#newRosterLine').value = $('#newRosterLine').value || '은도금';
  }
  function afterRosterChange(opt) {
    opt = opt || {};
    if (state.roster.length > 0) {
      state.settings.seats = state.roster.length;
      state.quizCfg.seats = state.roster.length;
      var seatsInput = $('#setSeats'); if (seatsInput) seatsInput.value = state.settings.seats;
      updateAdminSettingsSummary();
    }
    saveStore();
    if (state.settings.api) pushRosterRemote(true);
    renderRoster();
    renderQuiz();
    if (opt.refreshResults !== false) renderResults();
  }
  function pushRosterRemote(silent) {
    if (!state.settings.api) return Promise.resolve({ ok: false });
    return postJson(state.settings.api, { action: 'saveRoster', roster: state.roster.map(function (r) { return { name: r.name, line: r.line }; }) }).then(function (j) {
      if (!silent) showToast(j && j.ok !== false ? ('시트에 명단 ' + state.roster.length + '명 동기화됨 ✓') : '명단 동기화 실패 — 시트 URL/권한을 확인하세요');
      return j;
    });
  }
  function parseRosterPaste(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var lineName = '기타';
      var namesPart = line;
      var m = line.split(/\s*[-–—:：=]\s*/);
      if (m.length >= 2 && m[0].trim()) {
        lineName = normalizeLine(m[0]);
        namesPart = m.slice(1).join(' ');
      } else {
        var tokens = line.split(/[\s,，、\/]+/);
        var first = normalizeLine(tokens[0]);
        if (tokens.length > 1 && first !== '기타') { lineName = first; namesPart = tokens.slice(1).join(' '); }
        else if (tokens.length > 1 && /^(라인장|은도금|무전해)$/.test(tokens[0])) { lineName = tokens[0]; namesPart = tokens.slice(1).join(' '); }
      }
      // 쉼표가 있으면 쉼표 기준(이름에 공백 허용), 없으면 공백 기준으로 나눕니다.
      var parts = /[,，、\/]/.test(namesPart)
        ? namesPart.split(/[,，、\/]+/)
        : namesPart.split(/\s+/);
      parts.forEach(function (n) {
        n = n.trim();
        if (n) out.push({ name: n, line: lineName });
      });
    });
    return out;
  }
  function applyRosterPaste() {
    var ta = $('#rosterPaste');
    var items = parseRosterPaste(ta.value);
    if (!items.length) { showToast('붙여넣은 내용에서 이름을 찾지 못했습니다'); return; }
    var added = 0, updated = 0;
    items.forEach(function (it) {
      var ex = null;
      for (var i = 0; i < state.roster.length; i++) if (state.roster[i].name === it.name) { ex = state.roster[i]; break; }
      if (ex) {
        if (ex.line !== it.line) { ex.line = it.line; updated++; }
      } else {
        state.roster.push({ id: uid(), name: it.name, line: it.line });
        added++;
      }
    });
    ta.value = '';
    showToast('추가 ' + added + '명 · 갱신 ' + updated + '명 (총 ' + state.roster.length + '명)');
    afterRosterChange();
  }
  function addRosterManual() {
    var nameInput = $('#newRosterName');
    var name = String(nameInput.value || '').trim();
    var line = normalizeLine($('#newRosterLine').value);
    if (!name) { showToast('이름을 입력하세요'); return; }
    var ex = state.roster.filter(function (r) { return r.name === name; })[0];
    if (ex) { ex.line = line; showToast(name + ' 님의 라인을 ' + line + '(으)로 갱신했습니다'); }
    else { state.roster.push({ id: uid(), name: name, line: line }); showToast(name + ' 님을 명단에 추가했습니다'); }
    nameInput.value = '';
    afterRosterChange();
  }
  function demoRoster() {
    var arr = [{ name: '라인장 A', line: '라인장' }];
    for (var i = 1; i <= 6; i++) arr.push({ name: '은도금 ' + i, line: '은도금' });
    for (var j = 1; j <= 3; j++) arr.push({ name: '무전해 ' + j, line: '무전해' });
    return arr;
  }
  function onRosterListChange(e) {
    var row = e.target.closest('.roster-row'); if (!row) return;
    var id = row.dataset.id;
    var item = state.roster.filter(function (r) { return r.id === id; })[0]; if (!item) return;
    if (e.target.classList.contains('rr-name')) {
      var nm = String(e.target.value || '').trim();
      if (!nm) { e.target.value = item.name; showToast('이름은 비워둘 수 없습니다'); return; }
      var dup = state.roster.some(function (r) { return r.id !== id && r.name === nm; });
      if (dup) { e.target.value = item.name; showToast('이미 명단에 있는 이름입니다'); return; }
      if (nm !== item.name) { item.name = nm; showToast('이름을 수정했습니다'); afterRosterChange(); }
    } else if (e.target.classList.contains('rr-line')) {
      var ln = normalizeLine(e.target.value);
      if (ln !== item.line) { item.line = ln; showToast(item.name + ' 님 라인 → ' + ln); afterRosterChange(); }
    }
  }
  function onRosterListClick(e) {
    var btn = e.target.closest('[data-action="del-roster"]'); if (!btn) return;
    var row = btn.closest('.roster-row'); var id = row && row.dataset.id;
    var item = state.roster.filter(function (r) { return r.id === id; })[0]; if (!item) return;
    if (!window.confirm('"' + item.name + '" 님을 명단에서 삭제할까요?')) return;
    state.roster = state.roster.filter(function (r) { return r.id !== id; });
    showToast(item.name + ' 님을 삭제했습니다');
    afterRosterChange();
  }
  function syncRosterWithRemote(silent) {
    if (!state.settings.api) return Promise.resolve();
    return jsonpGet(state.settings.api, { action: 'roster' }, 10000).then(function (j) {
      if (!j || !j.ok) return;
      var remote = (Array.isArray(j.roster) ? j.roster : []).map(normRosterItem).filter(Boolean);
      if (remote.length > 0) {
        var changed = remote.length !== state.roster.length || remote.some(function (r, i) { return !state.roster[i] || state.roster[i].name !== r.name || state.roster[i].line !== r.line; });
        if (changed) {
          state.roster = remote.map(function (r) { return { id: uid(), name: r.name, line: r.line }; });
          afterRosterChange({ refreshResults: false });
          if (!silent) showToast('시트 명단 ' + state.roster.length + '명을 불러왔습니다');
        }
      } else if (state.roster.length > 0) {
        pushRosterRemote(true);
      }
    }).catch(function () {});
  }

  // ---------- API card ----------
  function renderApiCard() {
    var input = $('#apiUrlInput');
    if (document.activeElement !== input) input.value = state.settings.api || '';
    updateSheetBadge();
    var hint = $('#apiHint');
    hint.textContent = state.settings.api ? '연결됨 · 시트에 자동 저장' : '미연결 · 이 기기에만 저장';
  }
  function saveApiFromInput() {
    var v = String($('#apiUrlInput').value || '').trim();
    if (v && !/^https:\/\/(script\.google\.com|script\.googleusercontent\.com)\//.test(v)) {
      if (!window.confirm('Google Apps Script 웹 앱 URL(https://script.google.com/...)이 아닌 것 같습니다. 그래도 저장할까요?')) return;
    }
    state.settings.api = v;
    state.remoteStatus = v ? 'pending' : 'none';
    state.remoteLoaded = false;
    saveStore(); renderHeader(); renderApiCard(); renderQuiz();
    showToast(v ? 'Google 시트 URL을 저장했습니다' : 'Google 시트 URL을 비웠습니다');
    if (v) pingRemote(false);
  }
  function pingRemote(silent) {
    if (!state.settings.api) return Promise.resolve(false);
    state.remoteStatus = 'pending'; renderHeader();
    return jsonpGet(state.settings.api, { action: 'ping' }, 10000).then(function (j) {
      if (j && j.ok) {
        state.remoteStatus = 'ok';
        if (!silent) showToast('연결 성공 · 저장된 결과 ' + (j.rows || 0) + '건');
        renderHeader();
        syncRosterWithRemote(true);
        return true;
      }
      state.remoteStatus = 'fail';
      if (!silent) showToast('연결 실패: ' + ((j && j.error) || '응답 오류'));
      renderHeader();
      return false;
    }).catch(function () {
      state.remoteStatus = 'fail';
      if (!silent) showToast('연결 실패 — URL과 배포 권한(모든 사용자)을 확인하세요');
      renderHeader();
      return false;
    });
  }
  function fetchRemoteResults(silent) {
    if (!state.settings.api) { if (!silent) showToast('Google 시트 URL을 먼저 저장하세요'); return; }
    return jsonpGet(state.settings.api, { action: 'list' }, 15000).then(function (j) {
      if (j && j.ok && Array.isArray(j.results)) {
        state.remoteResults = j.results.map(fromSheetRecord);
        state.remoteLoaded = true;
        state.remoteStatus = 'ok';
        if (!silent) showToast('시트에서 ' + state.remoteResults.length + '건 불러왔습니다');
        renderHeader(); renderResults();
        syncRosterWithRemote(true);
        if (state.tab === 'quiz') renderQuiz(); // v1.4.4: 다른 기기 응시 기록도 즉시 재응시 차단에 반영
      } else {
        if (!silent) showToast('불러오기 실패: ' + ((j && j.error) || '응답 오류'));
      }
    }).catch(function () {
      if (!silent) showToast('시트에서 불러오지 못했습니다 — 연결 상태를 확인하세요');
    });
  }

  // ---------- results / stats / table ----------
  function buildChartData(results) {
    var months = [];
    results.forEach(function (r) { if (r.month && months.indexOf(r.month) < 0) months.push(r.month); });
    months.sort();
    var avgByMonth = months.map(function (m) {
      var rs = results.filter(function (r) { return r.month === m; });
      var sum = rs.reduce(function (a, r) { return a + (+r.score || 0); }, 0);
      return { month: m, avg: rs.length ? sum / rs.length : 0, n: rs.length };
    });
    var nameSet = [], nameMap = {};
    results.forEach(function (r) { if (!nameMap[r.name]) { nameMap[r.name] = true; nameSet.push(r.name); } });
    var respondents = nameSet.map(function (name) {
      var rs = results.filter(function (r) { return r.name === name; });
      var byM = {};
      months.forEach(function (m) {
        var x = rs.filter(function (r) { return r.month === m; });
        byM[m] = x.length ? x.reduce(function (a, r) { return a + (+r.score || 0); }, 0) / x.length : null;
      });
      var sum = rs.reduce(function (a, r) { return a + (+r.score || 0); }, 0);
      return { name: name, line: rs[rs.length - 1].line || '기타', byM: byM, avg: rs.length ? sum / rs.length : 0 };
    });
    respondents.sort(function (a, b) {
      var la = LINES.indexOf(a.line), lb = LINES.indexOf(b.line);
      if (la !== lb) return la - lb;
      return a.name.localeCompare(b.name, 'ko');
    });
    return { months: months, avgByMonth: avgByMonth, respondents: respondents };
  }
  function renderResults() {
    var all = getDisplayResults();
    var filtered = getFilteredResults();
    var data = buildChartData(filtered);

    // source label
    var src = state.demo ? '🧪 샘플 데모 데이터 (체험용)' : (state.settings.api && state.remoteLoaded ? ('☁️ Google 시트 ' + state.remoteResults.length + '건') : ('💾 이 기기 로컬 ' + state.results.length + '건'));
    $('#resultSourceLabel').textContent = src;
    var banner = $('#demoBanner');
    if (state.demo) {
      banner.classList.remove('hidden');
      banner.innerHTML = '🧪 샘플 데모 데이터 표시 중';
    } else banner.classList.add('hidden');
    $('#btnDemoOn').classList.toggle('active', state.demo);
    $('#btnDemoOff').classList.toggle('active', !state.demo);

    // line filter chips
    $('#adminLineFilter').innerHTML = ['전체'].concat(LINES).map(function (ln) {
      return '<button type="button" class="chip small-chip' + (state.lineFilter === ln ? ' active' : '') + '" data-afilter="' + esc(ln) + '">' + esc(ln) + '</button>';
    }).join('');

    // summary stats
    var n = filtered.length;
    var names = {};
    filtered.forEach(function (r) { names[r.name] = true; });
    var uniq = Object.keys(names).length;
    var avg = n ? filtered.reduce(function (a, r) { return a + (+r.score || 0); }, 0) / n : 0;
    var top = n ? Math.max.apply(null, filtered.map(function (r) { return +r.score || 0; })) : 0;
    var lastMonth = data.months.length ? data.months[data.months.length - 1] : null;
    var lastAvg = lastMonth ? data.avgByMonth[data.avgByMonth.length - 1].avg : 0;
    $('#summaryStats').innerHTML =
      '<div class="stat-card"><div class="st-label">응시 건수</div><div class="st-value">' + n + '건</div><div class="st-sub">' + esc(state.lineFilter) + ' 필터</div></div>' +
      '<div class="stat-card"><div class="st-label">전체 평균</div><div class="st-value">' + (n ? avg.toFixed(1) : '-') + '점</div><div class="st-sub">응시 인원 ' + uniq + '명</div></div>' +
      '<div class="stat-card"><div class="st-label">최고 점수</div><div class="st-value">' + (n ? top : '-') + '점</div><div class="st-sub">100점 만점</div></div>' +
      '<div class="stat-card"><div class="st-label">' + (lastMonth ? monthLabel(lastMonth) + ' 평균' : '최근 월 평균') + '</div><div class="st-value">' + (lastMonth ? lastAvg.toFixed(1) : '-') + '점</div><div class="st-sub">' + (lastMonth ? data.avgByMonth[data.avgByMonth.length - 1].n + '명 응시' : '데이터 없음') + '</div></div>';

    // table (newest first)
    var rows = filtered.slice().sort(function (a, b) { return String(b.timestamp || '').localeCompare(String(a.timestamp || '')); });
    var tbody = $('#resultTbody');
    if (!rows.length) {
      tbody.innerHTML = '<tr class="empty-row"><td colspan="8">표시할 응시 결과가 없습니다.</td></tr>';
    } else {
      tbody.innerHTML = rows.map(function (r) {
        return '<tr>' +
          '<td>' + esc(fmtDateTime(r.timestamp)) + '</td>' +
          '<td>' + esc(r.month || '') + '</td>' +
          '<td>' + esc(r.name) + '</td>' +
          '<td><span class="line-tag line-' + esc(r.line || '기타') + '">' + esc(r.line || '기타') + '</span></td>' +
          '<td>' + esc(rangeLabel(r.days)) + '</td>' +
          '<td>' + (+r.correct) + ' / ' + (+r.count) + '</td>' +
          '<td><span class="score-pill">' + (+r.score) + '점</span></td>' +
          '<td>' + esc(r.set || '-') + '</td>' +
          '</tr>';
      }).join('');
    }

    updatePrintHead();
    renderCharts();
  }
  function updatePrintHead() {
    var card = $('#resultTable').closest('.card');
    var head = card.querySelector('.print-report-head');
    if (!head) {
      head = document.createElement('div');
      head.className = 'print-report-head';
      card.insertBefore(head, card.firstChild);
    }
    var n = getFilteredResults().length;
    head.innerHTML = '<h1>TEAM 4 도금 기초 교육 — 시험 결과 보고</h1>' +
      '<p>출력일 ' + new Date().toLocaleDateString('ko-KR') + ' · 라인 필터: ' + esc(state.lineFilter) + ' · 응시 ' + n + '건' +
      (state.demo ? ' · [샘플 데모 데이터]' : '') + '</p>';
  }

  // ---------- charts (canvas) ----------
  function prepCanvas(canvas, cssW, cssH, scale) {
    canvas.width = Math.round(cssW * scale);
    canvas.height = Math.round(cssH * scale);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    return ctx;
  }
  function drawNoData(ctx, W, H, msg) {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#566878'; ctx.font = '600 13px ' + CHART_FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(msg || '표시할 데이터가 없습니다', W / 2, H / 2);
  }
  function drawChart1(ctx, W, H, data, o) {
    o = o || {};
    var padL = o.padL || 44, padR = o.padR || 16, padT = o.padT || 42, padB = o.padB || 44;
    var titleSize = o.titleSize || 14, subSize = o.subSize || 11, axisSize = o.axisSize || 11, valSize = o.valSize || 12;
    var barMaxW = o.barMaxW || 56;
    ctx.save();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    if (o.title) {
      ctx.fillStyle = '#0e1a24'; ctx.font = '800 ' + titleSize + 'px ' + CHART_FONT;
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(o.title, padL, o.titleY || 22);
    }
    if (o.subtitle) {
      ctx.fillStyle = '#566878'; ctx.font = '500 ' + subSize + 'px ' + CHART_FONT;
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(o.subtitle, padL, (o.titleY || 22) + subSize + 8);
    }
    if (!data.avgByMonth.length) { ctx.restore(); drawNoData(ctx, W, H, '월별 평균 데이터가 없습니다'); return; }
    var x0 = padL, y0 = padT, pw = W - padL - padR, ph = H - padT - padB;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.font = '500 ' + axisSize + 'px ' + CHART_FONT;
    for (var v = 0; v <= 100; v += 20) {
      var gy = y0 + ph - (v / 100) * ph;
      ctx.strokeStyle = v === 0 ? '#b3c4d2' : '#e2e9ef'; ctx.lineWidth = v === 0 ? 1.2 : 1;
      ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + pw, gy); ctx.stroke();
      ctx.fillStyle = '#566878'; ctx.fillText(String(v), x0 - 7, gy);
    }
    var n = data.avgByMonth.length;
    var slot = pw / n;
    var barW = Math.min(barMaxW, slot * 0.46);
    data.avgByMonth.forEach(function (d, i) {
      var cx = x0 + slot * (i + 0.5);
      var h = Math.max(0, (d.avg / 100) * ph);
      var bx = cx - barW / 2, by = y0 + ph - h;
      var g = ctx.createLinearGradient(0, by, 0, y0 + ph);
      g.addColorStop(0, '#22b366'); g.addColorStop(1, '#0f9d50');
      ctx.fillStyle = g;
      roundRect(ctx, bx, by, barW, h, Math.min(8, barW / 2)); ctx.fill();
      ctx.fillStyle = '#0b7f40'; ctx.font = '700 ' + valSize + 'px ' + CHART_FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(d.avg.toFixed(1) + '점', cx, by - 4);
      ctx.fillStyle = '#33475a'; ctx.font = '600 ' + axisSize + 'px ' + CHART_FONT;
      ctx.textBaseline = 'top';
      ctx.fillText(monthLabel(d.month), cx, y0 + ph + 8);
      ctx.fillStyle = '#566878'; ctx.font = '500 ' + Math.max(9, axisSize - 1) + 'px ' + CHART_FONT;
      ctx.fillText(d.n + '명', cx, y0 + ph + 8 + axisSize + 5);
    });
    // 추이선
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
    ctx.beginPath();
    data.avgByMonth.forEach(function (d, i) {
      var cx = x0 + slot * (i + 0.5), cy = y0 + ph - (d.avg / 100) * ph;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    data.avgByMonth.forEach(function (d, i) {
      var cx = x0 + slot * (i + 0.5), cy = y0 + ph - (d.avg / 100) * ph;
      ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.4; ctx.stroke();
    });
    ctx.restore();
  }
  function drawChart2(ctx, W, H, data, o) {
    o = o || {};
    var padL = o.padL || 44, padR = o.padR || 16, padT = o.padT || 62, padB = o.padB || 50;
    var titleSize = o.titleSize || 14, subSize = o.subSize || 11, axisSize = o.axisSize || 11;
    var barMaxW = o.barMaxW || 18;
    ctx.save();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    if (o.title) {
      ctx.fillStyle = '#0e1a24'; ctx.font = '800 ' + titleSize + 'px ' + CHART_FONT;
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(o.title, padL, o.titleY || 22);
    }
    if (o.subtitle) {
      ctx.fillStyle = '#566878'; ctx.font = '500 ' + subSize + 'px ' + CHART_FONT;
      ctx.fillText(o.subtitle, padL, (o.titleY || 22) + subSize + 8);
    }
    if (!data.respondents.length) { ctx.restore(); drawNoData(ctx, W, H, '응시자별 데이터가 없습니다'); return; }
    // 범례
    var legendX = padL, legendY = padT - 16;
    if (!o.noLegend) {
      ctx.font = '600 ' + axisSize + 'px ' + CHART_FONT; ctx.textBaseline = 'middle';
      data.months.forEach(function (m, i) {
        ctx.fillStyle = MONTH_COLORS[i % MONTH_COLORS.length];
        roundRect(ctx, legendX, legendY - 5, 11, 11, 3); ctx.fill();
        ctx.fillStyle = '#33475a';
        var label = monthLabel(m);
        ctx.fillText(label, legendX + 16, legendY + 1);
        legendX += 16 + ctx.measureText(label).width + 16;
      });
    }
    var x0 = padL, y0 = padT, pw = W - padL - padR, ph = H - padT - padB;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.font = '500 ' + axisSize + 'px ' + CHART_FONT;
    for (var v = 0; v <= 100; v += 20) {
      var gy = y0 + ph - (v / 100) * ph;
      ctx.strokeStyle = v === 0 ? '#b3c4d2' : '#e2e9ef'; ctx.lineWidth = v === 0 ? 1.2 : 1;
      ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + pw, gy); ctx.stroke();
      ctx.fillStyle = '#566878'; ctx.fillText(String(v), x0 - 7, gy);
    }
    var rn = data.respondents.length;
    var mn = Math.max(1, data.months.length);
    var groupW = pw / rn;
    var gap = 2;
    var bw = Math.min(barMaxW, Math.max(4, (groupW * 0.82 - gap * (mn - 1)) / mn));
    data.respondents.forEach(function (resp, ri) {
      var gx = x0 + ri * groupW;
      var center = gx + groupW / 2;
      var totalW = mn * bw + (mn - 1) * gap;
      var startX = center - totalW / 2;
      data.months.forEach(function (m, mi) {
        var val = resp.byM[m];
        if (val == null) return;
        var h = Math.max(0, (val / 100) * ph);
        var bx = startX + mi * (bw + gap);
        var by = y0 + ph - h;
        ctx.fillStyle = MONTH_COLORS[mi % MONTH_COLORS.length];
        roundRect(ctx, bx, by, bw, h, Math.min(4, bw / 2)); ctx.fill();
        if (bw >= 14 && o.showValues) {
          ctx.fillStyle = '#33475a'; ctx.font = '600 ' + Math.max(9, valSizeOf(o) - 3) + 'px ' + CHART_FONT;
          ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          ctx.fillText(Math.round(val) + '', bx + bw / 2, by - 2);
        }
      });
      // 이름 + 라인
      ctx.fillStyle = '#33475a'; ctx.font = '700 ' + (o.nameSize || 11) + 'px ' + CHART_FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      var nm = resp.name;
      var maxChars = Math.max(3, Math.floor(groupW / (o.nameSize || 11)) - 1);
      if (nm.length > maxChars) nm = nm.slice(0, maxChars) + '…';
      ctx.fillText(nm, center, y0 + ph + 7);
      if (o.showLine !== false) {
        ctx.fillStyle = '#566878'; ctx.font = '500 ' + Math.max(8, (o.nameSize || 11) - 2) + 'px ' + CHART_FONT;
        ctx.fillText(resp.line, center, y0 + ph + 7 + (o.nameSize || 11) + 4);
      }
    });
    ctx.restore();
  }
  function valSizeOf(o) { return o.valSize || 11; }

  function renderCharts() {
    var data = buildChartData(getFilteredResults());
    // chart 1
    var wrap1 = $('#chart1Wrap'), c1 = $('#chart1');
    var w1 = Math.max(300, wrap1.clientWidth - 2);
    var ctx1 = prepCanvas(c1, w1, 300, 2);
    drawChart1(ctx1, w1, 300, data, { padT: 44, padB: 46 });

    // chart 2
    var wrap2 = $('#chart2Wrap'), c2 = $('#chart2');
    var avail = Math.max(300, wrap2.clientWidth - 2);
    var mn = Math.max(1, data.months.length);
    var perResp = mn * 18 + 26;
    var need = 70 + data.respondents.length * perResp;
    var w2 = Math.max(avail, need);
    var ctx2 = prepCanvas(c2, w2, 320, 2);
    drawChart2(ctx2, w2, 320, data, { padT: 66, padB: 54, nameSize: 11 });
  }

  // ---------- exports ----------
  function csvEscape(v) {
    var s = String(v == null ? '' : v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function exportCSV() {
    var rows = getFilteredResults().slice().sort(function (a, b) { return String(a.timestamp || '').localeCompare(String(b.timestamp || '')); });
    var header = ['날짜', '월', '이름', '라인', '출제범위', '문항수', '정답수', '점수', '배정세트', '세션'];
    var lines = [header.map(csvEscape).join(',')];
    rows.forEach(function (r) {
      lines.push([fmtDateTimeFull(r.timestamp), r.month || '', r.name, r.line || '기타', rangeLabel(r.days), r.count, r.correct, r.score, r.set || '', r.session || ''].map(csvEscape).join(','));
    });
    var csv = '\uFEFF' + lines.join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var d = new Date();
    var fn = 'COTEC_plating_edu_results_' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.csv';
    downloadBlob(blob, fn);
    showToast('CSV ' + rows.length + '건을 내려받았습니다 (엑셀에서 바로 열림)');
  }
  function exportSingleChartPNG(which) {
    var data = buildChartData(getFilteredResults());
    var W = 1400, H = which === 1 ? 480 : 560;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var d = new Date();
    var stamp = d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
    var sub = monthSpan(data.months) + ' · 응시 ' + getFilteredResults().length + '건 · 라인: ' + state.lineFilter;
    if (which === 1) drawChart1(ctx, W, H, data, { title: '① 월별 전체 평균 점수 추이', subtitle: sub, padL: 70, padT: 84, titleY: 34, titleSize: 22, subSize: 14, axisSize: 14, valSize: 16, barMaxW: 110 });
    else drawChart2(ctx, W, H, data, { title: '② 응시자별 월별 점수 비교', subtitle: sub, padL: 70, padT: 112, padB: 62, titleY: 34, titleSize: 22, subSize: 14, axisSize: 14, nameSize: 15, barMaxW: 34, showValues: true });
    c.toBlob(function (blob) {
      if (!blob) { showToast('이미지 생성 실패'); return; }
      downloadBlob(blob, 'COTEC_plating_edu_chart' + which + '_' + stamp + '.png');
      showToast('그래프 PNG 이미지를 저장했습니다 (PPT에 바로 붙여넣기)');
    }, 'image/png');
  }
  function exportCombinedPNG() {
    var results = getFilteredResults();
    var data = buildChartData(results);
    var W = 1600, H = 1180;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0f9d50'; ctx.fillRect(0, 0, W, 12);
    ctx.fillStyle = '#0e1a24'; ctx.font = '800 36px ' + CHART_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('생산 4팀 도금 기초교육 — 시험 결과 보고', 64, 82);
    ctx.fillStyle = '#566878'; ctx.font = '500 19px ' + CHART_FONT;
    ctx.fillText('기간 ' + monthSpan(data.months) + ' · 응시 ' + results.length + '건 · ' + data.respondents.length + '명 · 라인 필터: ' + state.lineFilter + ' · 생성일 ' + new Date().toLocaleDateString('ko-KR'), 64, 120);
    ctx.strokeStyle = '#ccd8e2'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(64, 142); ctx.lineTo(W - 64, 142); ctx.stroke();

    var c1 = document.createElement('canvas'); c1.width = W; c1.height = 420;
    drawChart1(c1.getContext('2d'), W, 420, data, { title: '① 월별 전체 평균 점수 추이', subtitle: '막대 = 월 평균 점수 · 선 = 추이', padL: 92, padT: 112, padB: 52, titleY: 46, titleSize: 24, subSize: 16, axisSize: 15, valSize: 18, barMaxW: 140 });
    ctx.drawImage(c1, 0, 150);

    var c2 = document.createElement('canvas'); c2.width = W; c2.height = 560;
    drawChart2(c2.getContext('2d'), W, 560, data, { title: '② 응시자별 월별 점수 비교', subtitle: '각 막대 = 응시자별 월 평균 점수(100점 만점)', padL: 92, padT: 128, padB: 70, titleY: 46, titleSize: 24, subSize: 16, axisSize: 15, nameSize: 17, barMaxW: 40, showValues: true });
    ctx.drawImage(c2, 0, 580);

    c.toBlob(function (blob) {
      if (!blob) { showToast('이미지 생성 실패'); return; }
      var d = new Date();
      downloadBlob(blob, 'COTEC_plating_edu_report_' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.png');
      showToast('보고용 그래프 PNG를 저장했습니다 (1600×1180, PPT용)');
    }, 'image/png');
  }
  function printReport() {
    updatePrintHead();
    setTimeout(function () { window.print(); }, 80);
  }

  // ---------- sample demo data ----------
  function makeSampleResults() {
    var people = [{ name: '라인장 A', line: '라인장' }];
    for (var i = 1; i <= 6; i++) people.push({ name: '은도금 ' + i, line: '은도금' });
    for (var j = 1; j <= 3; j++) people.push({ name: '무전해 ' + j, line: '무전해' });
    var offsets = [4, 2, -2, 6, -4, 0, 8, -2, 4, -6];
    var months = [
      { m: '2026-10', base: 60, days: [1, 2, 3, 4, 5], session: '2026-W41' },
      { m: '2026-11', base: 72, days: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], session: '2026-W45' },
      { m: '2026-12', base: 82, days: [6, 7, 8, 9, 10], session: '2026-W50' }
    ];
    var out = [];
    months.forEach(function (mo, mi) {
      people.forEach(function (p, pi) {
        var jitter = ((pi * 7 + mi * 5) % 5 - 2) * 4;
        var raw = mo.base + offsets[pi] + jitter;
        var correct = Math.max(1, Math.min(10, Math.round(raw / 10)));
        var score = correct * 10;
        var day = 8 + ((pi * 3 + mi * 5) % 16);
        var hh = 8 + (pi % 8);
        var mm = (pi * 7 + mi * 11) % 60;
        var ts = mo.m + '-' + pad2(day) + 'T' + pad2(hh) + ':' + pad2(mm) + ':00+09:00';
        out.push({
          id: 'demo-' + mi + '-' + pi, timestamp: new Date(ts).toISOString(), month: mo.m,
          name: p.name, line: p.line, days: mo.days.slice(), count: 10, correct: correct, score: score,
          set: 'S' + pad2((pi % 10) + 1), session: mo.session, source: 'demo'
        });
      });
    });
    return out;
  }

  // ================================================================== events
  function bindEvents() {
    // tabs
    $('#tabs').addEventListener('click', function (e) {
      var b = e.target.closest('.tabbtn'); if (b) switchTab(b.dataset.tab);
    });
    var embedNavEl = $('#embedNav');
    if (embedNavEl) embedNavEl.addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn'); if (b) switchTab(b.dataset.tab);
    });
    var qAdmin = $('#quietAdminLink');
    if (qAdmin) qAdmin.addEventListener('click', function () { switchTab('admin'); });

    // admin PIN lock
    $('#btnAdminLock').addEventListener('click', lockAdmin);
    $('#btnPinBack').addEventListener('click', function () { switchTab('study'); });
    $('#pinKeypad').addEventListener('click', function (e) {
      var b = e.target.closest('[data-pin]'); if (!b) return;
      var k = b.dataset.pin;
      var input = $('#pinInput');
      if (k === 'del') { input.value = String(input.value || '').slice(0, -1); $('#pinError').textContent = ''; return; }
      if (k === 'ok') { tryUnlockAdminPin(); return; }
      if (/^\d$/.test(k)) {
        var v = String(input.value || '').replace(/\D/g, '');
        if (v.length >= 4) return;
        input.value = (v + k).slice(0, 4);
        $('#pinError').textContent = '';
        if (input.value.length === 4) tryUnlockAdminPin();
      }
    });
    $('#pinInput').addEventListener('input', function (e) {
      var v = String(e.target.value || '').replace(/\D/g, '').slice(0, 4);
      if (v !== e.target.value) e.target.value = v;
      if (v.length === 4) tryUnlockAdminPin();
    });
    $('#pinInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); tryUnlockAdminPin(); }
    });

    // study
    $('#weekPresetChips').addEventListener('click', onWeekPresetClick);
    $('#studyDayChips').addEventListener('click', onStudyDayChipClick);
    $('#studyList').addEventListener('click', onStudyListClick);
    $('#btnStudyAdminExit').addEventListener('click', exitStudyAdminAll);

    // quiz intro (static inputs)
    var lineSel = $('#quizLineSelect');
    LINES.forEach(function (ln) {
      var o = document.createElement('option'); o.value = ln; o.textContent = ln; lineSel.appendChild(o);
    });
    var newLineSel = $('#newRosterLine');
    LINES.forEach(function (ln) {
      var o = document.createElement('option'); o.value = ln; o.textContent = ln; newLineSel.appendChild(o);
    });
    newLineSel.value = '은도금';

    $('#quizRosterSelect').addEventListener('change', function (e) {
      var v = e.target.value;
      var q = state.quiz;
      if (v === '__manual__') { q.manual = true; q.pick = null; }
      else if (v) { q.manual = false; q.pick = v; }
      else { q.pick = null; q.manual = false; }
      q.overrideRetake = false;
      renderQuizIntro();
    });
    $('#quizNameInput').addEventListener('input', function (e) {
      state.quiz.manualName = e.target.value;
      state.quiz.manual = true;
      state.quiz.overrideRetake = false;
      updateQuizSelectionUI();
    });
    $('#quizLineSelect').addEventListener('change', function (e) {
      state.quiz.manualLine = normalizeLine(e.target.value);
      updateQuizSelectionUI();
    });
    $('#quizRetakeWarn').addEventListener('click', function (e) {
      var b = e.target.closest('[data-action="retake-override"]'); if (!b) return;
      if (!state.adminUnlocked) return; // v1.4.4: 재응시 허용은 관리자 미리보기에서만
      state.quiz.overrideRetake = true;
      updateQuizSelectionUI();
    });
    $('#btnQuizStart').addEventListener('click', function () {
      if (!getQuizAvailability().open && !state.adminUnlocked) { renderQuiz(); return; }
      var p = currentlySelectedPerson(); if (!p) return;
      var cfg = state.quizCfg;
      var prev = findSubmitted(p.name, cfg.session, p.line);
      if (prev && !(state.adminUnlocked && state.quiz.overrideRetake)) {
        updateQuizSelectionUI();
        showToast('이미 이번 시험을 응시했습니다 (재응시 불가)');
        return;
      }
      startQuiz(p);
    });

    // quiz run
    $('#questionCard').addEventListener('click', function (e) {
      var b = e.target.closest('.opt'); if (!b) return;
      var q = state.quiz; if (!q.started || q.submitted) return;
      q.answers[q.idx] = parseInt(b.dataset.opt, 10);
      renderQuizRun();
    });
    $('#btnQuizPrev').addEventListener('click', function () {
      if (state.quiz.idx > 0) { state.quiz.idx--; renderQuizRun(); }
    });
    $('#btnQuizNext').addEventListener('click', function () {
      var q = state.quiz;
      if (q.idx < q.questions.length - 1) { q.idx++; renderQuizRun(); }
    });
    $('#btnQuizSubmit').addEventListener('click', submitQuiz);
    $('#btnQuizCancel').addEventListener('click', cancelQuizRun);

    // quiz result
    $('#quizResult').addEventListener('click', function (e) {
      var b = e.target.closest('[data-action]'); if (!b) return;
      var action = b.dataset.action;
      if (action === 'save-review-img') {
        exportReviewImage();
      } else if (action === 'go-study') {
        var days = state.quizCfg.days.slice();
        state.studyAdminAll = false;
        state.urlStudyDays = null;
        state.studyDays = normDayList(days);
        state.studyOpenDay = null;
        switchTab('study');
      } else if (action === 'resend') {
        if (state.quiz.result) sendResultRemote(state.quiz.result.rec);
      }
    });

    // admin settings
    $('#adminDayChips').addEventListener('click', onAdminDayChipClick);
    $('#countPresets').addEventListener('click', function (e) {
      var b = e.target.closest('[data-count]'); if (!b) return;
      setQuizCount(b.dataset.count, true);
    });
    ['setCount', 'setSeats', 'setSession'].forEach(function (id) {
      $('#' + id).addEventListener('change', function () {
        if (id === 'setCount') setQuizCount($('#setCount').value, false);
        else syncSettingsFromInputs();
      });
    });
    $('#setPreventRetake').addEventListener('change', function () { syncSettingsFromInputs(); });
    $('#btnQuizOpenToggle').addEventListener('click', toggleQuizOpen);
    $('#btnSaveQuizPeriod').addEventListener('click', saveQuizPeriod);
    $('#btnClearQuizPeriod').addEventListener('click', clearQuizPeriod);
    $('#btnToggleAutoQuiz').addEventListener('click', toggleAutoQuiz);
    $('#btnQuizAutoRestore').addEventListener('click', restoreAutoQuiz);
    $('#btnSaveQuizDuration').addEventListener('click', saveQuizDuration);
    $('#btnToggleAutoStudy').addEventListener('click', toggleAutoStudy);
    $('#btnStudyAutoRestore').addEventListener('click', restoreAutoStudy);
    $('#btnSaveAutoStart').addEventListener('click', saveAutoStudyStart);
    $('#btnSaveSettings').addEventListener('click', function () {
      syncSettingsFromInputs();
      renderStudyPublish();
      showToast('출제 설정을 저장했습니다');
      if (state.settings.api) pushSheetConfig();
    });
    $('#btnSeatsFromRoster').addEventListener('click', function () {
      if (!state.roster.length) { showToast('먼저 명단을 등록하세요'); return; }
      state.settings.seats = state.roster.length;
      $('#setSeats').value = state.roster.length;
      syncSettingsFromInputs();
      showToast('총 응시 인원을 명단 인원(' + state.roster.length + '명)에 맞췄습니다');
    });
    $('#btnCopyQuizLink').addEventListener('click', function () {
      syncSettingsFromInputs();
      var cfg = state.quizCfg;
      copyText(quizLinkFrom(cfg), '카톡 시험 링크를 복사했습니다');
    });
    $('#btnCopyNotice').addEventListener('click', function () {
      copyText(buildNoticeText(), '카톡 공지문(학습+시험)을 복사했습니다');
    });

    // study publish (팀원 공개 교육 회차)
    $('#publishPresets').addEventListener('click', onPublishPresetClick);
    $('#publishDayChips').addEventListener('click', onPublishDayChipClick);
    $('#btnSaveStudyPublish').addEventListener('click', saveStudyPublish);
    $('#btnCopyPublicStudyLink').addEventListener('click', copyPublicStudyLink);
    $('#btnCopyPublicQuizLink').addEventListener('click', copyPublicQuizLink);
    $('#btnViewAllStudy').addEventListener('click', viewAllStudyAsAdmin);

    // question bank management
    $('#qbankDayFilter').addEventListener('click', onQbankFilterClick);
    $('#qbankList').addEventListener('change', function (e) {
      var cb = e.target.closest('[data-qb-toggle]');
      if (cb) onQbankToggle(cb.dataset.qbToggle, !!cb.checked);
    });
    $('#qbankList').addEventListener('click', function (e) {
      var ed = e.target.closest('[data-qb-edit]');
      if (ed) { openQbankEditor(ed.dataset.qbEdit); return; }
      var del = e.target.closest('[data-qb-del]');
      if (del) { onQbankDelete(del.dataset.qbDel); return; }
    });
    $('#btnQbankAdd').addEventListener('click', function () { openQbankEditor(null); });
    $('#btnQbankRestore').addEventListener('click', restoreDefaultQbank);
    $('#btnQbSave').addEventListener('click', saveQbankEditor);
    $('#btnQbCancel').addEventListener('click', closeQbankEditor);
    $('#btnQbClose').addEventListener('click', closeQbankEditor);
    $('#qbModal').addEventListener('click', function (e) { if (e.target === this) closeQbankEditor(); });

    // roster
    $('#btnRosterPaste').addEventListener('click', applyRosterPaste);
    $('#btnRosterAdd').addEventListener('click', addRosterManual);
    $('#newRosterName').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addRosterManual(); } });
    $('#btnRosterDemo').addEventListener('click', function () {
      if (state.roster.length && !window.confirm('현재 명단을 데모 명단(10명)으로 바꿀까요?')) return;
      state.roster = demoRoster().map(function (r) { return { id: uid(), name: r.name, line: r.line }; });
      showToast('데모 명단 10명을 채웠습니다');
      afterRosterChange();
    });
    $('#btnRosterClear').addEventListener('click', function () {
      if (!state.roster.length) { showToast('비울 명단이 없습니다'); return; }
      if (!window.confirm('응시자 명단 ' + state.roster.length + '명을 모두 비울까요? (기존 응시 결과는 남습니다)')) return;
      state.roster = [];
      showToast('명단을 비웠습니다');
      afterRosterChange();
    });
    $('#btnRosterSync').addEventListener('click', function () {
      if (!state.settings.api) { showToast('Google 시트 URL을 먼저 저장하세요'); return; }
      syncRosterWithRemote(false).then(function () { pushRosterRemote(false); });
    });
    $('#rosterFilterChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-rfilter]'); if (!b) return;
      state.rosterFilter = b.dataset.rfilter; renderRoster();
    });
    $('#rosterList').addEventListener('change', onRosterListChange);
    $('#rosterList').addEventListener('click', onRosterListClick);

    // api
    $('#btnSaveApi').addEventListener('click', saveApiFromInput);
    $('#btnTestApi').addEventListener('click', function () {
      var v = String($('#apiUrlInput').value || '').trim();
      if (v !== state.settings.api) { state.settings.api = v; saveStore(); }
      if (!state.settings.api) { showToast('Google 시트 URL을 입력하세요'); return; }
      pingRemote(false);
    });
    $('#btnFetchRemote').addEventListener('click', function () { fetchRemoteResults(false); });

    // results controls
    $('#adminLineFilter').addEventListener('click', function (e) {
      var b = e.target.closest('[data-afilter]'); if (!b) return;
      state.lineFilter = b.dataset.afilter; renderResults();
    });
    $('#btnDemoOn').addEventListener('click', function () { state.demo = true; renderResults(); });
    $('#btnDemoOff').addEventListener('click', function () { state.demo = false; renderResults(); });
    $('#btnCsv').addEventListener('click', exportCSV);
    $('#btnPng').addEventListener('click', exportCombinedPNG);
    $('#btnPrint').addEventListener('click', printReport);
    $$('[data-chart-dl]').forEach(function (b) {
      b.addEventListener('click', function () { exportSingleChartPNG(parseInt(b.dataset.chartDl, 10)); });
    });

    // resize charts
    var rTimer = null;
    window.addEventListener('resize', function () {
      if (state.tab !== 'admin') return;
      clearTimeout(rTimer);
      rTimer = setTimeout(function () { renderCharts(); }, 180);
    });
    window.addEventListener('beforeprint', updatePrintHead);
  }

  // ================================================================== init
  function fetchSharedConfig() {
    if (!state.settings.api) return Promise.resolve();
    return jsonpGet(state.settings.api, { action: 'config' }, 8000).then(function (j) {
      if (!j || !j.ok || !j.config) return;
      var c = j.config;
      // 1) 팀원 공개 교육 회차 (studyDays) — 시트가 기준
      var hasStudy = c.studyDays !== undefined && c.studyDays !== null && c.studyDays !== '';
      if (hasStudy) {
        state.remoteStudyDays = normDayList(c.studyDays);
        if (!sameArr(normDayList(state.settings.studyDays), state.remoteStudyDays)) {
          state.settings.studyDays = state.remoteStudyDays.slice();
          state.publishDraft = null;
          saveStore();
        }
      }
      // 2) 시험 출제 설정 — URL에 명시된 항목은 URL 우선, 나머지는 시트 최신값
      if (!state.quiz.started && !state.quiz.submitted) {
        if (c.days && !state.urlOverrides.days) state.quizCfg.days = normDays(c.days);
        if (c.count && !state.urlOverrides.count) state.quizCfg.count = clampInt(c.count, 1, 50, state.quizCfg.count);
        if (c.seats && !state.urlOverrides.seats) state.quizCfg.seats = clampInt(c.seats, 1, 500, state.quizCfg.seats);
        if (c.session && !state.urlOverrides.session) state.quizCfg.session = String(c.session).slice(0, 40);
      }
      // 2b) 관리자 기본 설정도 시트 최신값과 맞춥니다 (새 기기에서 저장한 값이 시트를 덮어쓰지 않도록)
      var s = state.settings;
      var sChanged = false;
      if (c.days) { var sd = normDays(c.days); if (!sameArr(s.days, sd)) { s.days = sd; sChanged = true; } }
      if (c.count) { var sc = clampInt(c.count, 1, 50, s.count); if (s.count !== sc) { s.count = sc; sChanged = true; } }
      if (c.seats) { var sseat = clampInt(c.seats, 1, 500, s.seats); if (s.seats !== sseat) { s.seats = sseat; sChanged = true; } }
      if (c.session) { var ssess = String(c.session).slice(0, 40); if (s.session !== ssess) { s.session = ssess; sChanged = true; } }
      // v1.4.4: 재응시는 항상 차단 (시트 설정값과 무관하게 true 유지)
      if (s.preventRetake !== true) { s.preventRetake = true; sChanged = true; }
      // 시험 진행 상태 · 기간 — 시트가 기준
      if (c.quizOpen !== undefined && c.quizOpen !== null && c.quizOpen !== '') {
        var sqo = (c.quizOpen === true || c.quizOpen === 'true');
        if (s.quizOpen !== sqo) { s.quizOpen = sqo; sChanged = true; }
      }
      if (c.quizOpenAt !== undefined && c.quizOpenAt !== null) {
        var sqa = normQuizDateTime(c.quizOpenAt);
        if (s.quizOpenAt !== sqa) { s.quizOpenAt = sqa; sChanged = true; }
      }
      if (c.quizCloseAt !== undefined && c.quizCloseAt !== null) {
        var sqc = normQuizDateTime(c.quizCloseAt);
        if (s.quizCloseAt !== sqc) { s.quizCloseAt = sqc; sChanged = true; }
      }
      // v1.4.1 자동 오픈 스케줄 설정 — 시트가 기준
      if (c.autoStudySchedule !== undefined && c.autoStudySchedule !== null && c.autoStudySchedule !== '') {
        var sas = truthyBool(c.autoStudySchedule, true);
        if (s.autoStudySchedule !== sas) { s.autoStudySchedule = sas; sChanged = true; }
      }
      if (c.autoStudyStart !== undefined && c.autoStudyStart !== null && c.autoStudyStart !== '') {
        var sast = normDateOnly(c.autoStudyStart);
        if (sast === LEGACY_STUDY_START) sast = AUTO_STUDY_START_DEFAULT;
        if (sast && s.autoStudyStart !== sast) { s.autoStudyStart = sast; sChanged = true; }
      }
      if (c.studyManualOverride !== undefined && c.studyManualOverride !== null && c.studyManualOverride !== '') {
        var smo = truthyBool(c.studyManualOverride, false);
        if (s.studyManualOverride !== smo) { s.studyManualOverride = smo; sChanged = true; }
      }
      if (c.autoQuizSchedule !== undefined && c.autoQuizSchedule !== null && c.autoQuizSchedule !== '') {
        var saq = truthyBool(c.autoQuizSchedule, true);
        if (s.autoQuizSchedule !== saq) { s.autoQuizSchedule = saq; sChanged = true; }
      }
      if (c.quizDurationDays !== undefined && c.quizDurationDays !== null && c.quizDurationDays !== '') {
        var sqd = clampInt(c.quizDurationDays, 1, 14, 2);
        if (s.quizDurationDays !== sqd) { s.quizDurationDays = sqd; sChanged = true; }
      }
      if (c.quizManualOverride !== undefined && c.quizManualOverride !== null && c.quizManualOverride !== '') {
        var sqmo = truthyBool(c.quizManualOverride, false);
        if (s.quizManualOverride !== sqmo) { s.quizManualOverride = sqmo; sChanged = true; }
      }
      if (sChanged) { saveStore(); state.publishDraft = null; }
      // 3) 문제은행 커스텀(diff) — 시트가 기준
      var hasQbank = c.customQuestions !== undefined || c.editedQuestions !== undefined || c.disabledQuestionIds !== undefined;
      if (hasQbank) {
        var remoteQb = normQbank({ customQuestions: c.customQuestions, editedQuestions: c.editedQuestions, disabledQuestionIds: c.disabledQuestionIds });
        if (JSON.stringify(remoteQb) !== JSON.stringify(state.qbank)) {
          state.qbank = remoteQb;
          saveStore();
        }
      }
      // 화면 갱신
      syncQuizScope();
      ensureStudySelection();
      renderStudy();
      if (state.tab === 'quiz') renderQuiz();
      if (state.tab === 'admin' && state.adminUnlocked) { renderStudyPublish(); renderAdminSettingsValues(); renderQbank(); }
      if (state.tab !== 'quiz' && !state.quiz.started && !state.quiz.submitted) renderQuiz();
    }).catch(function () {});
  }

  function init() {
    initThemeSync();
    if (state.embed) document.documentElement.setAttribute('data-embed', '1');
    loadStore();
    state.adminUnlocked = readAdminSession();
    applySettingsToQuizCfg();
    resetQuizState();
    parseURLParams();
    syncQuizScope();
    state.sampleResults = makeSampleResults();
    if (META.version) $('#footVersion').textContent = 'v' + META.version + ' · ' + (META.built || '');
    bindEvents();
    renderAll();

    if (state.focusDay) {
      setTimeout(function () {
        var el = document.querySelector('.day-card[data-day="' + state.focusDay + '"]');
        if (el) el.scrollIntoView({ block: 'start' });
      }, 150);
    }
    if (state.tab === 'admin' && !state.adminUnlocked) {
      setTimeout(function () { try { $('#pinInput').focus(); } catch (e) {} }, 80);
    }
    if (state.settings.api) {
      pingRemote(true).then(function (ok) {
        if (ok && ((state.tab === 'admin' && state.adminUnlocked) || state.tab === 'quiz')) fetchRemoteResults(true);
      });
      fetchSharedConfig();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // expose for tests/debug
  window.__cotecEdu = {
    state: state, applyTheme: applyTheme, switchTab: switchTab, buildSeatSets: buildSeatSets, resolveSlot: resolveSlot, presentQuestions: presentQuestions, getPool: getPool,
    parseRosterPaste: parseRosterPaste, makeSampleResults: makeSampleResults, renderAll: renderAll,
    sha256Hex: sha256Hex, verifyAdminPin: verifyAdminPin, effectiveQuestions: effectiveQuestions, normDayList: normDayList,
    getPublicStudyDays: getPublicStudyDays, fetchSharedConfig: fetchSharedConfig, cancelQuizRun: cancelQuizRun,
    // v1.4.1 자동 오픈 스케줄 (단위 테스트용)
    kstMonthMondays: kstMonthMondays, weekRole: weekRole, eduOpenMondaysUntil: eduOpenMondaysUntil,
    computeAutoStudyDays: computeAutoStudyDays, nextEduOpen: nextEduOpen, examPeriodOfMonth: examPeriodOfMonth,
    fmtExamPeriod: fmtExamPeriod, getAutoQuizInfo: getAutoQuizInfo, getAutoExamDays: getAutoExamDays,
    getQuizAvailability: getQuizAvailability, syncQuizScope: syncQuizScope, monthScheduleItems: monthScheduleItems,
    kstMs: kstMs, fmtKstDateTime: fmtKstDateTime, isAutoStudyMode: isAutoStudyMode, isAutoQuizMode: isAutoQuizMode
  };
})();
