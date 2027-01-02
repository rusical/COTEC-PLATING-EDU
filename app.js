/* 생산4팀 도금교육 — app.js (v1.6.1)
 * v1.6.1: 디자인 레이어만 — TEAM 4 오로라 글래스 OS 테마 통일(aurora-edu.css: 오로라 메쉬·프로스티드 유리 카드·유리 칩·
 *         둥근 사각(풀라운드 알약 0)·macOS 입력칸·Noto Sans KR 굵게 · 라이트 #EEF3FF / 다크 #0D111C).
 *         문항·시험·출제·시트 API·관리자 인증 로직 100% 보존(Code.gs 변경 없음).
 * v1.6.0: 문제은행 1,040문항(13회차 × 80) · 난이도 3단계 배정(쉬움 30% · 보통 50% · 어려움 20%) —
 *         월간 정기 10문항 = 쉬움 3 · 보통 5 · 어려움 2 / 6월·12월 통합 30문항 = 쉬움 9 · 보통 15 · 어려움 6
 *         (라인별 출제 범위 · 신규 70% / 기존 30% 규칙 위에 겹쳐 배정). 시험 중에는 난이도를 숨기고
 *         관리자 미리보기·문제은행·결과 해설에서만 배지로 표시. 회차 내 0중복 우선, 10명 초과 시에만
 *         가장 적게 쓴 문항을 최소 재사용(한 사람 안 중복은 절대 금지, 오류·문항 부족 없음).
 *         기본 시험 기간 2일 유지. Code.gs v1.5 변경 없음(assign은 확정 문항 ID를 잠금·기록만 함).
 * v1.5.2: TEAM 4 완전 통합 — EDU 자체 관리자 PIN 잠금을 완전히 제거. 관리자 인증은 TEAM 4 옵션 한 곳에서만 하며,
 *         TEAM 4 부모 창이 검증된 origin(https://team4.rusicalis.workers.dev)의 postMessage {type:'team4-admin', admin}로 상태를 알려주면
 *         그때만 관리자 탭·관리자 기능이 열린다(기본 false / 부모 없이 직접 열면 관리자 숨김 · 잠금 아이콘·PIN 화면 없음)
 * v1.5.1: (이력) 관리자 PIN 잠금 유지 localStorage 전환
 * v1.5.0: 누적 시험 엔진(월간 10문항 [신규 70% / 기존 30%], 6월 상반기·12월 연간 통합 30문항, 해가 바뀌어도 누적 유지),
 *         응시자별 문제 완전 비중복 배정(서버 assign + LockService / 로컬 폴백, 부족 시 명확 경고),
 *         개인별 점수 변동(▲▼)·약한 부분 분석(단원/주제별 정답률 TOP 3), 2년 48회차 로드맵, 문제은행 375문항·13회차
 * v1.4.7: COTEC S.F(코텍 스마트팩토리) 그린 팔레트로 테마 통일 — 라이트 강조 #0f9d50·다크 #35d07a, 다크 배경 #0b1117/#121b24/#18232e, 차트·해설 PNG 색상 동기화
 * v1.4.5: TEAM 4 iframe 임베드 모드(?embed=1 또는 iframe 안 — 기존 헤더·하단 탭 숨김, 최상단 알약 세그먼트 "학습 자료 | 시험 응시 | 관리자") · ?theme=dark|light / postMessage 테마 동기화 · 하단 메뉴 알약 스타일
 * v1.4.6: 상단 알약 세그먼트 컴팩트 통일(높이 30px·폰트 12px·라운드 10px·트랙 12px)
 * 오프라인 단독 실행 + Google Apps Script(시트) 연동 지원. 외부 라이브러리 없음.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ constants
  var LESSONS = window.PLATING_LESSONS || [];
  var META = window.PLATING_META || {};
  var ROADMAP = window.PLATING_ROADMAP || [];
  var MAX_DAY = LESSONS.reduce(function (m, l) { return Math.max(m, l.day || 1); }, 1);
  var TOPIC_BY_DAY = {};
  LESSONS.forEach(function (l) { TOPIC_BY_DAY[l.day] = l.topic || (l.roundLabel || (l.day + '회차')); });
  var EXAM_TYPE_OPTIONS = [
    { value: 'auto', label: '자동 (월간 10 · 통합 30)' },
    { value: 'monthly', label: '월간 정기 (10문항)' },
    { value: 'midyear', label: '상반기 통합 (30문항)' },
    { value: 'annual', label: '연간 통합 (30문항)' },
    { value: 'custom', label: '직접 설정 (문항·범위)' }
  ];
  // v1.5.0: 문항 공정(역할) 태그 — 라인장·기타=전체 / 은도금=공통+은도금(무전해·크롬산실링 제외) / 무전해=공통+무전해(은도금·변색방지·동산세 제외)
  var SCOPES = ['common', 'both', 'silver', 'en', 'anti_tarnish', 'cu_pickle', 'chromate'];
  var SCOPE_LABELS = { common: '공통(기초)', both: '공통(은·무전해)', silver: '은도금', en: '무전해 니켈', anti_tarnish: '변색방지(은)', cu_pickle: '동산세(은)', chromate: '크롬산실링(무전해)' };
  var SCOPE_SHORT = { common: '공통', both: '공통(은·무)', silver: '은도금', en: '무전해', anti_tarnish: '변색방지', cu_pickle: '동산세', chromate: '크롬산실링' };
  function normScope(v) { v = String(v == null ? '' : v).toLowerCase(); return SCOPES.indexOf(v) >= 0 ? v : 'common'; }
  function scopeLabel(v) { return SCOPE_LABELS[normScope(v)] || SCOPE_LABELS.common; }
  function scopeShort(v) { return SCOPE_SHORT[normScope(v)] || SCOPE_SHORT.common; }
  function isScopeEligibleForLine(scope, line) {
    var ln = normalizeLine(line);
    if (ln === '라인장' || ln === '기타') return true;
    scope = normScope(scope);
    if (scope === 'common' || scope === 'both') return true;
    if (ln === '은도금') return scope === 'silver' || scope === 'anti_tarnish' || scope === 'cu_pickle';
    if (ln === '무전해') return scope === 'en' || scope === 'chromate';
    return true;
  }
  function lineScopeSummary(line) {
    var ln = normalizeLine(line);
    if (ln === '은도금') return '은도금 범위 (기초·공통 + 은도금 / 무전해니켈 전용·크롬산실링 제외)';
    if (ln === '무전해') return '무전해 범위 (기초·공통 + 무전해 / 은도금·변색방지·동산세 제외)';
    return '전 공정 (공정 구분 없이 전체)';
  }
  function lineScopeShort(line) {
    var ln = normalizeLine(line);
    if (ln === '은도금') return '은도금 (무전해·크롬산실링 제외)';
    if (ln === '무전해') return '무전해 (은·변색·동산세 제외)';
    return '전 공정';
  }
  // v1.6.0: 난이도 3단계 — 쉬움 30%(회차당 24) · 보통 50%(40) · 어려움 20%(16)
  var DIFFS = ['easy', 'normal', 'hard'];
  var DIFF_LABELS = { easy: '쉬움', normal: '보통', hard: '어려움' };
  function normDifficulty(v) { v = String(v == null ? '' : v).toLowerCase(); return DIFFS.indexOf(v) >= 0 ? v : 'normal'; }
  function difficultyLabel(v) { return DIFF_LABELS[normDifficulty(v)] || '보통'; }
  // 문항 수에 맞춘 난이도 배정 — 10문항=쉬움3·보통5·어려움2, 30문항=쉬움9·보통15·어려움6
  function difficultyForCount(count) {
    var c = Math.max(1, count | 0);
    var easy = Math.round(c * 0.3);
    var hard = Math.round(c * 0.2);
    if (easy + hard > c) hard = c - easy;
    return { easy: easy, normal: c - easy - hard, hard: hard };
  }
  var ALL_Q = LESSONS.reduce(function (acc, l) {
    l.quiz.forEach(function (q) {
      acc.push({ id: q.id, day: l.day, scope: normScope(q.scope), difficulty: normDifficulty(q.difficulty), topic: q.topic || TOPIC_BY_DAY[l.day] || '', question: q.question, options: q.options, answerIndex: q.answerIndex, explanation: q.explanation });
    });
    return acc;
  }, []);
  var STORE_KEY = 'cotecPlatingEdu_v1';
  // v1.5.2: 관리자 인증은 TEAM 4 옵션에서만 — 부모 창 postMessage 중 이 origin만 신뢰한다 (자체 PIN·해시·저장값 없음)
  var TEAM4_ORIGIN = 'https://team4.rusicalis.workers.dev';
  var LINES = ['라인장', '은도금', '무전해', '기타'];
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var MONTH_COLORS = ['#0f9d50', '#1f6fd0', '#f59e0b', '#8b5cf6', '#c62828', '#22b366', '#64748b', '#d946ef'];
  var CHART_FONT = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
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
    studyAdminAll: false,     // 관리자 전체 회차(1~MAX_DAY) 보기
    adminUnlocked: false,
    adminRequested: false,   // v1.5.2: ?mode=admin으로 열렸으면 TEAM 4 관리자 인증이 도착하는 즉시 관리자 화면으로
    publishDraft: null,
    qbank: null,
    qbankFilter: '전체',
    qbankScopeFilter: '전체',
    qbankEditing: null,
    quiz: null,
    sessionReservations: {}, // v1.5.0: 세션별 서버 배정 캐시 { session: { 'name|line': [qid...] } }
    planPreview: null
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
      if (n >= 1 && n <= MAX_DAY && out.indexOf(n) < 0) out.push(n);
    });
    out.sort(function (a, b) { return a - b; });
    return out.length ? out : [1, 2, 3, 4, 5];
  }
  // 공개 회차처럼 '없음'을 허용하는 목록 정리 (빈 배열 허용)
  function normDayList(arr) {
    var out = [];
    (Array.isArray(arr) ? arr : String(arr == null ? '' : arr).split(',')).forEach(function (x) {
      var n = parseInt(x, 10);
      if (n >= 1 && n <= MAX_DAY && out.indexOf(n) < 0) out.push(n);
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
  //  · 매월 1·2번째 월요일 06:00 → 교육 자료 1회차씩 누적 오픈 (2년 48회차 로드맵)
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
  // ---- v1.5.0: 2년 48회차 로드맵 (매월 2회차 × 24개월, 2027~2028) ----
  function roadmapByRound(r) {
    for (var i = 0; i < ROADMAP.length; i++) if (+ROADMAP[i].round === +r) return ROADMAP[i];
    return null;
  }
  function roadmapOpenMs(rm) { return rm ? kstMs(rm.year, rm.month, +String(rm.date).slice(8, 10), AUTO_OPEN_HOUR, 0, 0) : 0; }
  function roadmapOpenedRounds(nowMs) {
    var now = nowMs == null ? Date.now() : nowMs;
    var out = [];
    ROADMAP.forEach(function (rm) { if (roadmapOpenMs(rm) <= now) out.push(+rm.round); });
    return out;
  }
  function roadmapSummary() {
    var phases = [];
    ROADMAP.forEach(function (rm) {
      var last = phases[phases.length - 1];
      if (!last || last.phase !== rm.phase) phases.push({ phase: rm.phase, phaseKey: rm.phaseKey, from: rm.phaseFrom, to: rm.phaseTo, rounds: [] });
      phases[phases.length - 1].rounds.push(rm);
    });
    return phases;
  }
  // 자동 누적 공개 회차 (1회차부터 — 2년 로드맵의 '콘텐츠 준비 완료(ready)' 회차만, 해가 바뀌어도 누적 유지)
  function computeAutoStudyDays(nowMs, startDate) {
    var now = (nowMs == null ? Date.now() : nowMs);
    var all = lessonDayList();
    var maxRound = Math.max(ROADMAP.length || 0, all.length);
    var n = Math.min(eduOpenMondaysUntil(now, startDate).length, maxRound);
    return all.filter(function (day) {
      if (day > n) return false;
      var rm = roadmapByRound(day);
      return rm ? rm.ready !== false : true;
    });
  }
  // 다음 교육 오픈일 (06:00 KST) — { date, nth, openMs, nextLesson, nextRound, nextRoundTitle, nextReady, openedCount }
  function nextEduOpen(nowMs, startDate) {
    var now = (nowMs == null ? Date.now() : nowMs);
    var start = resolveStudyStart(startDate);
    var opened = eduOpenMondaysUntil(now, start).length;
    var all = lessonDayList();
    var nk = new Date(now + KST_OFFSET_MS);
    var y = nk.getUTCFullYear(), m = nk.getUTCMonth() + 1;
    for (var i = 0; i < 30; i++) {
      var mons = kstMonthMondays(y, m);
      for (var j = 0; j < mons.length; j++) {
        var mo = mons[j];
        if (weekRole(mo.nth) !== 'edu') continue;
        if (mo.date < start) continue;
        var openMs = kstMs(mo.y, mo.m, mo.d, AUTO_OPEN_HOUR, 0, 0);
        if (openMs > now) {
          var round = opened + 1;
          var rm = roadmapByRound(round);
          var ready = rm ? rm.ready !== false : (round <= all.length);
          return {
            date: mo.date, nth: mo.nth, openMs: openMs,
            nextLesson: (ready && round <= MAX_DAY && all.indexOf(round) >= 0) ? round : null,
            nextRound: round, nextRoundTitle: rm ? rm.title : '', nextReady: ready, openedCount: opened
          };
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
  // ------------------------------------------------------------------ v1.5.0 누적 시험 유형·출제 엔진
  //  · 월간 정기(10문항): 신규 범위 70%(7) + 기존 누적 범위 30%(3) · 기존이 부족한 초기 회차는 신규에서 충원
  //  · 6월 상반기 통합(30문항) / 12월 연간 통합(30문항): 그 시점까지 누적된 전체 범위
  //  · 해가 바뀌어도 누적 범위·이력은 초기화되지 않음
  function normExamType(v) {
    v = String(v == null ? '' : v).toLowerCase();
    return ['auto', 'monthly', 'midyear', 'annual', 'custom'].indexOf(v) >= 0 ? v : 'auto';
  }
  function examTypeForMonth(y, m, setting) {
    setting = normExamType(setting);
    if (setting === 'custom' || setting === 'monthly' || setting === 'midyear' || setting === 'annual') return setting;
    return m === 6 ? 'midyear' : (m === 12 ? 'annual' : 'monthly');
  }
  function examTypeLabel(type) {
    if (type === 'midyear') return '6월 상반기 통합 30문항';
    if (type === 'annual') return '12월 연간 통합 30문항';
    if (type === 'monthly') return '월간 정기 10문항 [신규 70% / 기존 30%]';
    return '직접 설정';
  }
  function examTypeShort(type) {
    if (type === 'midyear') return '6월 상반기 통합 30문항';
    if (type === 'annual') return '12월 연간 통합 30문항';
    if (type === 'monthly') return '월간 정기 10문항';
    return '직접 설정';
  }
  // 시험 기준 월(YYYY-MM): 자동 시험 모드면 진행 중/다음 자동 시험의 월, 아니면 세션(YYYY-MM) 또는 현재 월
  function getExamMonthKey(nowMs) {
    var now = nowMs == null ? Date.now() : nowMs;
    if (isAutoQuizMode()) {
      var info = getAutoQuizInfo(now);
      var p = info.active || info.next;
      if (p) return p.monthKey;
    }
    var s = String((state.quizCfg && state.quizCfg.session) || (state.settings && state.settings.session) || '');
    if (/^\d{4}-\d{2}$/.test(s)) return s;
    var nk = new Date(now + KST_OFFSET_MS);
    return nk.getUTCFullYear() + '-' + pad2(nk.getUTCMonth() + 1);
  }
  // 시점(now)까지 누적된 시험 범위(회차) — 자동 모드: 누적 공개 회차, 수동 모드: 공개 회차(없으면 설정 범위)
  function getCumulativeExamDays(nowMs) {
    var now = nowMs == null ? Date.now() : nowMs;
    var s = state.settings || {};
    if (isAutoStudyMode()) {
      var d = computeAutoStudyDays(now, s.autoStudyStart);
      if (d.length) return d;
    } else {
      var sd = normDayList(s.studyDays);
      if (sd.length) return sd;
    }
    return normDays(s.days && s.days.length ? s.days : lessonDayList());
  }
  // 시험 월에 새로 공개된 회차(신규 범위). 그 달에 새 회차가 없으면(전 회차 공개 완료 후) 가장 최근 공개 회차(끝 2개)를 신규 범위로 사용
  function getNewDaysForExamMonth(monthKey, atMs, startDate, scopeDays) {
    var scope = normDayList(scopeDays);
    var y = +String(monthKey).slice(0, 4), m = +String(monthKey).slice(5, 7);
    var all = lessonDayList();
    var opens = eduOpenMondaysUntil(atMs, startDate);
    var days = [];
    opens.forEach(function (o, idx) {
      if (o.y === y && o.m === m) {
        var day = all[idx];
        if (day && scope.indexOf(day) >= 0 && days.indexOf(day) < 0) days.push(day);
      }
    });
    if (days.length) return days.sort(function (a, b) { return a - b; });
    return scope.slice(-2);
  }
  // 현재(또는 지정 시각) 기준 시험 계획 — 관리자 미리보기·응시 화면·채점 저장이 모두 이 함수를 사용
  function resolveExamPlan(nowMs) {
    var now = nowMs == null ? Date.now() : nowMs;
    var s = state.settings || {};
    var setting = normExamType(s.examType);
    var monthKey = getExamMonthKey(now);
    var y = +monthKey.slice(0, 4), m = +monthKey.slice(5, 7);
    var type = examTypeForMonth(y, m, setting);
    var atMs = now;
    if (isAutoQuizMode()) {
      var info = getAutoQuizInfo(now);
      var p = info.active || null;
      if (!p && info.next && info.next.monthKey === monthKey) p = info.next;
      if (p) atMs = p.openMs;
    }
    var scopeDays, count, newQuota, oldQuota, newDays = [], oldDays = [], ratioNew = 100;
    if (type === 'custom') {
      var useCfg = !isAutoQuizMode();
      scopeDays = normDays(useCfg && state.quizCfg ? state.quizCfg.days : s.days);
      count = clampInt(useCfg && state.quizCfg ? state.quizCfg.count : s.count, 1, 50, 10);
      newDays = scopeDays.slice(); oldDays = [];
      newQuota = count; oldQuota = 0;
    } else {
      scopeDays = getCumulativeExamDays(atMs);
      if (type === 'monthly') {
        count = 10;
        ratioNew = clampInt(s.ratioNew, 0, 100, 70);
        newDays = getNewDaysForExamMonth(monthKey, atMs, resolveStudyStart(s.autoStudyStart), scopeDays);
        oldDays = scopeDays.filter(function (d) { return newDays.indexOf(d) < 0; });
        newQuota = Math.max(0, Math.min(10, Math.round(ratioNew / 10)));
        oldQuota = count - newQuota;
      } else {
        count = 30;
        newDays = scopeDays.slice(); oldDays = [];
        newQuota = count; oldQuota = 0;
      }
    }
    return {
      type: type, setting: setting, label: examTypeLabel(type), shortLabel: examTypeShort(type),
      monthKey: monthKey, year: y, month: m, atMs: atMs,
      count: count, scopeDays: scopeDays, newDays: newDays, oldDays: oldDays,
      newQuota: newQuota, oldQuota: oldQuota, ratioNew: ratioNew,
      diffQuota: difficultyForCount(count)
    };
  }
  // 계획별 문제은행 풀(출제 가능 문항만) — line을 주면 그 라인(역할)의 출제 범위 태그만 통과시킨다
  function countPoolByPlan(plan, questions, line) {
    var qb = questions || effectiveQuestions();
    var scope = plan.scopeDays || [];
    var nd = plan.newDays || [], od = plan.oldDays || [];
    var useLine = line != null && line !== '';
    var pool = qb.filter(function (q) {
      if (!q.active || scope.indexOf(q.day) < 0) return false;
      if (useLine && !isScopeEligibleForLine(q.scope, line)) return false;
      return true;
    });
    return {
      pool: pool,
      newPool: pool.filter(function (q) { return nd.indexOf(q.day) >= 0; }),
      oldPool: pool.filter(function (q) { return od.indexOf(q.day) >= 0; })
    };
  }
  // 계획 전체를 정원(seats)으로 채울 때 모자라는 문항 수 — 라인별 출제 범위를 따로 계산해 관리자/응시 화면에 사전 경고
  function getPlanShortfall(plan, seats, roster) {
    var groups = [];
    var list = Array.isArray(roster) ? roster.filter(function (r) { return r && r.name; }) : [];
    if (list.length) {
      var cnt = {};
      list.forEach(function (r) { var ln = normalizeLine(r.line); cnt[ln] = (cnt[ln] || 0) + 1; });
      Object.keys(cnt).forEach(function (ln) { groups.push({ line: ln, people: cnt[ln] }); });
    } else {
      groups.push({ line: '기타', people: Math.max(1, seats | 0) });
    }
    var order = ['라인장', '은도금', '무전해', '기타'];
    groups.sort(function (a, b) { return order.indexOf(a.line) - order.indexOf(b.line); });
    var totNeed = 0, totAvail = 0, totShort = 0;
    var roleRows = groups.map(function (g) {
      var gp = countPoolByPlan(plan, null, g.line);
      var need = plan.count * g.people;
      var avail = gp.pool.length;
      var shortn = Math.max(0, need - avail);
      totNeed += need; totAvail += avail; totShort += shortn;
      return {
        line: g.line, people: g.people, need: need, available: avail, shortfall: shortn,
        newTarget: plan.newQuota * g.people, newAvailable: gp.newPool.length,
        oldTarget: plan.oldQuota * g.people, oldAvailable: gp.oldPool.length,
        poolCount: gp.pool.length
      };
    });
    var allG = countPoolByPlan(plan, null, null);
    return {
      seats: list.length || Math.max(1, seats | 0), count: plan.count, roles: roleRows,
      need: totNeed, available: allG.pool.length, shortfall: totShort,
      newTarget: plan.newQuota * (list.length || Math.max(1, seats | 0)), newAvailable: allG.newPool.length,
      oldTarget: plan.oldQuota * (list.length || Math.max(1, seats | 0)), oldAvailable: allG.oldPool.length,
      poolCount: allG.pool.length, newPoolCount: allG.newPool.length, oldPoolCount: allG.oldPool.length
    };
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
    if (d.length === MAX_DAY && d[0] === 1 && d[d.length - 1] === MAX_DAY) return '1~' + MAX_DAY + '회차';
    var contiguous = d.every(function (x, i) { return i === 0 || x === d[i - 1] + 1; });
    if (contiguous && d.length >= 2) return d[0] + '~' + d[d.length - 1] + '회차';
    return d.join(', ') + '회차';
  }
  function weekLabel(days) {
    if (sameArr(days, [1, 2, 3, 4, 5])) return '1주차';
    if (sameArr(days, [6, 7, 8, 9, 10])) return '2주차';
    if (days.length && days.every(function (d) { return d >= 11; })) return '현장 실무';
    if (days.length === MAX_DAY) return '전체 과정';
    return '선택 범위';
  }
  function topicNameOf(day) { return TOPIC_BY_DAY[day] || (day + '회차'); }
  function roundTopicLabel(day) { return day + '회차 · ' + topicNameOf(day); }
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
      autoQuizSchedule: true, quizDurationDays: 2, quizManualOverride: false,
      examType: 'auto', ratioNew: 70 };
  }
  function defaultQbank() {
    return { customQuestions: [], editedQuestions: {}, disabledQuestionIds: [] };
  }
  function normBankQuestion(q, opts) {
    if (!q || typeof q !== 'object') return null;
    var id = String(q.id || '').trim();
    if (!id && !(opts && opts.allowNewId)) return null;
    if (!id) id = 'cq' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var day = clampInt(q.day, 1, MAX_DAY, 1);
    var question = String(q.question == null ? '' : q.question).trim();
    if (!question) return null;
    var opts4 = (Array.isArray(q.options) ? q.options : []).slice(0, 4).map(function (o) { return String(o == null ? '' : o).trim(); });
    while (opts4.length < 4) opts4.push('');
    if (opts4.some(function (o) { return !o; })) return null;
    var answerIndex = clampInt(q.answerIndex, 0, 3, 0);
    var explanation = String(q.explanation == null ? '' : q.explanation).trim();
    return { id: id, day: day, scope: normScope(q.scope), question: question, options: opts4, answerIndex: answerIndex, explanation: explanation };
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
      if (e.day !== undefined) diff.day = clampInt(e.day, 1, MAX_DAY, 1);
      if (e.question !== undefined) { var qq = String(e.question || '').trim(); if (qq) diff.question = qq; }
      if (Array.isArray(e.options) && e.options.length === 4) {
        var oo = e.options.map(function (o) { return String(o == null ? '' : o).trim(); });
        if (oo.every(function (o) { return !!o; })) diff.options = oo;
      }
      if (e.answerIndex !== undefined) diff.answerIndex = clampInt(e.answerIndex, 0, 3, 0);
      if (e.explanation !== undefined) diff.explanation = String(e.explanation == null ? '' : e.explanation).trim();
      if (e.scope !== undefined) diff.scope = normScope(e.scope);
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
    state.settings.examType = normExamType(state.settings.examType);
    state.settings.ratioNew = clampInt(state.settings.ratioNew, 0, 100, 70);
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

  // ------------------------------------------------------------------ v1.5.2 관리자 상태 = TEAM 4 부모 전용 (자체 PIN 잠금 없음)
  function applyTeam4Admin(on) {
    var next = on === true;
    var changed = state.adminUnlocked !== next;
    state.adminUnlocked = next;
    if (!next) {
      state.studyAdminAll = false;
      state.publishDraft = null;
      try { closeQbankEditor(); } catch (e) {}
      if (state.tab === 'admin') state.tab = 'study';
    } else if (state.adminRequested) {
      state.adminRequested = false;
      state.tab = 'admin';
    }
    if (changed) { renderTabs(); renderHeader(); renderStudy(); renderQuiz(); renderAdmin(); }
    else renderTabs();
  }
  function initTeam4AdminSync() {
    state.adminUnlocked = false;
    window.addEventListener('message', function (e) {
      if (!e || e.origin !== TEAM4_ORIGIN) return;
      var d = e.data;
      if (d && d.type === 'team4-admin') applyTeam4Admin(d.admin === true);
    });
    var askParent = function () {
      try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'team4-admin-ready' }, TEAM4_ORIGIN); } catch (e) {}
    };
    askParent();
    try { window.addEventListener('load', askParent); } catch (e) {}
  }
  function resetQuizState() {
    state.quiz = {
      started: false, submitted: false, pick: null, manual: false, manualName: '', manualLine: '기타',
      linePick: '전체', name: '', line: '', rosterId: null, slot: 0, set: '',
      questions: [], answers: [], idx: 0, result: null, saveStatus: '', overrideRetake: false,
      assigning: false, plan: null, assignedIds: [], assignSource: '', lastAssignWarn: null
    };
  }

  // ------------------------------------------------------------------ URL params
  // ------------------------------------------------------------------ v1.4.5 테마 동기화 (TEAM 4 ?theme= / postMessage {type:'team4-theme'})
  function applyTheme(theme) {
    theme = theme === 'dark' ? 'dark' : 'light';
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0D111C' : '#EEF3FF');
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
    if (mode === 'admin') state.adminRequested = true;
    if (p.get('days')) {
      var d = normDays(p.get('days'));
      if (state.tab === 'study') { state.urlStudyDays = d; state.studyDays = d.slice(); }
      else { state.quizCfg.days = d; state.urlOverrides.days = true; state.urlQuizOverride = true; }
    }
    if (p.get('count')) { state.quizCfg.count = clampInt(p.get('count'), 1, 50, state.quizCfg.count); state.urlOverrides.count = true; state.urlQuizOverride = true; }
    if (p.get('seats')) { state.quizCfg.seats = clampInt(p.get('seats'), 1, 500, state.quizCfg.seats); state.urlOverrides.seats = true; state.urlQuizOverride = true; }
    if (p.get('session')) { state.quizCfg.session = p.get('session').trim().slice(0, 40) || state.quizCfg.session; state.urlOverrides.session = true; state.urlQuizOverride = true; }
    if (p.get('focus')) { state.studyOpenDay = clampInt(p.get('focus'), 1, MAX_DAY, null); state.focusDay = state.studyOpenDay; }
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
    if (state.studyAdminAll && state.adminUnlocked) return lessonDayList();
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
      correct: rec.correct, score: rec.score, set: rec.set || '', session: rec.session || '',
      examType: rec.examType || '',
      assignedIds: (rec.assignedIds || []).join(','),
      detail: rec.detail && rec.detail.length ? JSON.stringify(rec.detail) : ''
    };
  }
  function parseDetailField(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') {
      try { var j = JSON.parse(v); return Array.isArray(j) ? j : []; } catch (e) { return []; }
    }
    return [];
  }
  function parseAssignedField(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v.map(String);
    if (typeof v === 'string') return v.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    return [];
  }
  function fromSheetRecord(r) {
    var daysStr = Array.isArray(r.days) ? r.days.join(',') : String(r.days || '');
    var days = normDays(daysStr);
    var ts = toISO(r.timestamp);
    var d = parseTs(ts);
    var detailRaw = parseDetailField(r.detail);
    var detail = detailRaw.map(function (x) {
      if (Array.isArray(x)) return { qid: String(x[0] || ''), day: parseInt(x[1], 10) || 0, chosen: x[2] == null ? -1 : x[2], correct: !!x[3] };
      if (!x || typeof x !== 'object') return null;
      return { qid: String(x.qid || ''), day: parseInt(x.day, 10) || 0, chosen: x.chosen == null ? -1 : x.chosen, correct: !!x.correct };
    }).filter(function (x) { return x && x.day >= 1; });
    return {
      id: r.id || '', timestamp: ts, month: r.month || (d ? localMonth(d) : String(ts).slice(0, 7)),
      name: String(r.name || '').trim(), line: normalizeLine(r.line || rosterLineOf(String(r.name || '').trim())),
      days: days, count: +r.count || 0, correct: +r.correct || 0, score: +r.score || 0,
      set: r.set || '', session: r.session || '', examType: String(r.examType || ''),
      assignedIds: parseAssignedField(r.assignedIds), detail: detail, source: 'sheet'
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
  // 기본 문제은행 + 직접 추가/수정(diff)/비활성 설정을 합친 실제 출제 문제은행
  function effectiveQuestions() {
    var qb = state.qbank || defaultQbank();
    var out = [];
    ALL_Q.forEach(function (q) {
      var diff = qb.editedQuestions && qb.editedQuestions[q.id];
      var m = {
        id: q.id, day: q.day, scope: normScope(q.scope), difficulty: normDifficulty(q.difficulty), question: q.question, options: q.options.slice(), answerIndex: q.answerIndex, explanation: q.explanation,
        custom: false, edited: !!diff, active: qb.disabledQuestionIds.indexOf(q.id) < 0
      };
      if (diff) {
        if (diff.day !== undefined) m.day = diff.day;
        if (diff.question !== undefined) m.question = diff.question;
        if (diff.options !== undefined) m.options = diff.options.slice();
        if (diff.answerIndex !== undefined) m.answerIndex = diff.answerIndex;
        if (diff.explanation !== undefined) m.explanation = diff.explanation;
        if (diff.scope !== undefined) m.scope = normScope(diff.scope);
        if (diff.difficulty !== undefined) m.difficulty = normDifficulty(diff.difficulty);
      }
      out.push(m);
    });
    (qb.customQuestions || []).forEach(function (q) {
      out.push({
        id: q.id, day: q.day, scope: normScope(q.scope), difficulty: normDifficulty(q.difficulty), question: q.question, options: q.options.slice(), answerIndex: q.answerIndex, explanation: q.explanation,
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
        qid: q.id, day: q.day, difficulty: normDifficulty(q.difficulty), question: q.question,
        options: q.options.map(function (_, j) { return q.options[(j + shift) % 4]; }),
        answerIndex: (q.answerIndex - shift + 4) % 4,
        explanation: q.explanation
      };
    });
  }

  // ------------------------------------------------------------------ v1.5.0 비중복 배정 엔진
  //  같은 세션(회차)의 다른 응시자에게 이미 배정된 문항(usedIds)은 절대 다시 쓰지 않는다.
  //  라인(역할)별 출제 범위 태그로 풀을 먼저 거르고, 그 안에서 신규 70% / 기존 30%를 배분한다.
  //  한쪽 풀이 부족하면 다른 쪽에서 충원하고, 그래도 모자라면 shortfall을 그대로 돌려준다(조용한 중복 금지).
  function interleaveByDay(pool, seedStr, specificFirst) {
    function one(list) {
      var groups = {};
      list.forEach(function (q) { (groups[q.day] = groups[q.day] || []).push(q); });
      var days = Object.keys(groups).map(function (x) { return +x; }).sort(function (a, b) { return a - b; });
      days.forEach(function (d) { groups[d] = seededShuffle(groups[d], hashStr(seedStr + '|d' + d)); });
      var out = [], i = 0;
      while (out.length < list.length) {
        var added = false;
        for (var k = 0; k < days.length; k++) {
          var arr = groups[days[k]];
          if (i < arr.length) { out.push(arr[i]); added = true; }
        }
        if (!added) break;
        i++;
      }
      return out;
    }
    if (!specificFirst) return one(pool);
    // 역할 전용(은도금/무전해 등) 문항을 먼저 — 공통 문항은 다른 라인과 나눠 써야 하므로 최대한 아껴 둔다
    var specific = pool.filter(function (q) { var sc = normScope(q.scope); return sc !== 'common' && sc !== 'both'; });
    var general = pool.filter(function (q) { var sc = normScope(q.scope); return sc === 'common' || sc === 'both'; });
    return one(specific).concat(one(general));
  }
  // 이번 세션에서 아직 배정(응시/예약)받지 않은 인원 수 — 신규 문항을 균등 배분하기 위한 공정 상한에 사용
  function remainingExamineesForSession(session, excludeName, excludeLine) {
    var sess = String(session || '');
    var assigned = {};
    var lists = [state.results || []];
    if (Array.isArray(state.remoteResults) && state.remoteResults.length) lists.push(state.remoteResults);
    lists.forEach(function (list) {
      (list || []).forEach(function (r) {
        if (!r || String(r.session || '') !== sess) return;
        assigned[String(r.name || '').trim() + '|' + normalizeLine(r.line || '기타')] = true;
      });
    });
    var res = state.sessionReservations && state.sessionReservations[sess];
    if (res && typeof res === 'object') Object.keys(res).forEach(function (k) { assigned[k] = true; });
    if (state.roster && state.roster.length) {
      var rem = 0;
      state.roster.forEach(function (r) {
        var k = String(r.name || '').trim() + '|' + normalizeLine(r.line || '기타');
        if (!assigned[k]) rem++;
      });
      return Math.max(1, rem);
    }
    var total = Math.max(1, (state.quizCfg && state.quizCfg.seats) || 1);
    return Math.max(1, total - Object.keys(assigned).length);
  }
  // v1.6.0: 세션 사용횟수 맵(다른 응시자에게 몇 번 나갔는지) — 최소 재사용(>10명) 판단용
  function buildUsageMap(session, questionsOverride) {
    var usage = {};
    var sess = String(session || '');
    function add(ids) { (ids || []).forEach(function (id) { if (id) usage[id] = (usage[id] || 0) + 1; }); }
    var lists = [state.results || []];
    if (Array.isArray(state.remoteResults) && state.remoteResults.length) lists.push(state.remoteResults);
    lists.forEach(function (list) {
      (list || []).forEach(function (r) { if (!r || String(r.session || '') !== sess) return; add(recordAssignedIds(r)); });
    });
    var res = state.sessionReservations && state.sessionReservations[sess];
    if (res && typeof res === 'object') Object.keys(res).forEach(function (k) { add(res[k]); });
    return usage;
  }
  // v1.6.0: 이 응시자(이름+라인)가 이전 회차에서 이미 푼 문항 — 배정 시 뒤로 미룬다
  function priorAnsweredIds(name, line) {
    var out = {};
    var nm = String(name || '').trim(), ln = normalizeLine(line || '기타');
    var lists = [state.results || []];
    if (Array.isArray(state.remoteResults) && state.remoteResults.length) lists.push(state.remoteResults);
    lists.forEach(function (list) {
      (list || []).forEach(function (r) {
        if (!r || String(r.name || '').trim() !== nm || normalizeLine(r.line || '기타') !== ln) return;
        recordDetail(r).forEach(function (d) { if (d && d.qid) out[d.qid] = true; });
      });
    });
    return out;
  }
  // v1.6.0 난이도 배정 엔진
  //  · 순서: 라인(역할)별 출제 범위 통과 → 신규 70% / 기존 30% → 난이도 쉬움·보통·어려움(3/5/2 · 9/15/6)
  //  · 회차 내 다른 응시자에게 이미 배정된 문항(used)은 0중복 우선(미사용 먼저).
  //  · 정원이 넘어(>10명 등) 미사용 문항이 부족하면, 가장 적게 쓴 문항부터 최소 재사용한다.
  //    10명까지는 미사용 풀로 충분하므로 0중복이 유지되고, 한 사람 안 중복은 절대 없다.
  //  · 풀이 아예 모자라지 않는 한 목표 문항 수를 줄이지 않는다(shortfall은 진짜 풀<정원일 때만).
  function assignFromPool(plan, usedIds, name, line, session, questionsOverride, opts) {
    var qb = questionsOverride || effectiveQuestions();
    var used = usedIds || {};
    var g = countPoolByPlan(plan, qb, line);
    var count = Math.max(1, plan.count | 0);
    var dq = plan.diffQuota || difficultyForCount(count);
    var tiers = ['easy', 'normal', 'hard'];
    var wantN = Math.max(0, Math.min(count, plan.newQuota == null ? count : (plan.newQuota | 0)));
    var specific = normalizeLine(line || '기타') === '은도금' || normalizeLine(line || '기타') === '무전해';
    var seed = String(session || '') + '|' + String(name || '') + '|' + normalizeLine(line || '기타');
    var usage = (opts && opts.usage) ? opts.usage : buildUsageMap(session);
    var prior = (opts && opts.priorAnswered) ? opts.priorAnswered : priorAnsweredIds(name, line);

    function classify(pool, isNew) {
      var by = { easy: [], normal: [], hard: [] };
      pool.forEach(function (q) {
        var d = normDifficulty(q.difficulty);
        var sc = normScope(q.scope);
        by[d].push({ q: q, isNew: isNew, used: !!used[q.id], u: usage[q.id] || 0, prior: !!prior[q.id], spec: (sc !== 'common' && sc !== 'both') });
      });
      tiers.forEach(function (d) {
        var order = seededShuffle(by[d], hashStr(seed + '|' + (isNew ? 'N' : 'O') + '|' + d));
        // 안정 정렬: ① 미사용(0중복) 먼저 ② 역할 전용 문항 먼저 ③ 개인 기출 뒤로 ④ 적게 쓴 문항 먼저
        order.sort(function (a, b) {
          if (a.used !== b.used) return a.used ? 1 : -1;
          if (specific && a.spec !== b.spec) return a.spec ? -1 : 1;
          if (a.prior !== b.prior) return a.prior ? 1 : -1;
          if (a.u !== b.u) return a.u - b.u;
          return 0;
        });
        by[d] = order;
      });
      return by;
    }
    var newBy = classify(g.newPool, true);
    var oldBy = classify(g.oldPool, false);
    var chosen = {};
    function take(list, k) {
      var out = [];
      for (var i = 0; i < list.length && out.length < k; i++) {
        var it = list[i];
        if (chosen[it.q.id]) continue;
        chosen[it.q.id] = it; out.push(it);
      }
      return out;
    }
    // 신규/기존 목표를 난이도 티어에 비례 배분(최대잔여법) — 월간 10문항: 쉬움 2신규·1기존 / 보통 4·1 / 어려움 1·1
    var newTarget = { easy: 0, normal: 0, hard: 0 };
    (function () {
      var baseSum = 0, fracs = [];
      tiers.forEach(function (d) {
        var exact = dq[d] * wantN / Math.max(1, count);
        var b = Math.floor(exact);
        newTarget[d] = b; baseSum += b; fracs.push({ d: d, f: exact - b });
      });
      fracs.sort(function (a, b) { return b.f - a.f; });
      var left = wantN - baseSum;
      for (var i = 0; i < fracs.length && left > 0; i++) {
        if (newTarget[fracs[i].d] < dq[fracs[i].d]) { newTarget[fracs[i].d]++; left--; }
      }
    })();
    var pickedNew = [], pickedOld = [];
    tiers.forEach(function (d) {
      pickedNew = pickedNew.concat(take(newBy[d], newTarget[d]));
      pickedOld = pickedOld.concat(take(oldBy[d], dq[d] - newTarget[d]));
    });
    var total = pickedNew.length + pickedOld.length;
    var deficit = count - total;
    // 1차 충원: 티어별 목표(dq[d])를 지키며 같은 티어 안의 남은 후보(미사용 → 최소 사용 재사용)로 채운다
    if (deficit > 0) {
      tiers.forEach(function (d) {
        if (deficit <= 0) return;
        var have = 0;
        pickedNew.concat(pickedOld).forEach(function (it) { if (normDifficulty(it.q.difficulty) === d) have++; });
        var need = Math.min(deficit, dq[d] - have);
        if (need <= 0) return;
        var rem = newBy[d].concat(oldBy[d]);
        var more = take(rem, need);
        more.forEach(function (it) { if (it.isNew) pickedNew.push(it); else pickedOld.push(it); });
        deficit -= more.length;
      });
    }
    // 2차 충원: 티어까지 모자라면 남은 전체에서 채운다 (미사용 → 적게 쓴 순 → 신규 우선) — 목표 문항 수 절대 유지
    if (deficit > 0) {
      var rest = [];
      tiers.forEach(function (d) { rest = rest.concat(newBy[d], oldBy[d]); });
      rest.sort(function (a, b) {
        if (a.used !== b.used) return a.used ? 1 : -1;
        if (a.u !== b.u) return a.u - b.u;
        if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
        return 0;
      });
      var more2 = take(rest, deficit);
      more2.forEach(function (it) { if (it.isNew) pickedNew.push(it); else pickedOld.push(it); });
      deficit -= more2.length;
    }
    var all = pickedNew.concat(pickedOld);
    var diffCount = { easy: 0, normal: 0, hard: 0 };
    var reuseCount = 0;
    all.forEach(function (it) { diffCount[normDifficulty(it.q.difficulty)]++; if (it.used) reuseCount++; });
    var ordered = seededShuffle(all, hashStr('ord|' + seed));
    return {
      assignedIds: ordered.map(function (it) { return it.q.id; }),
      newIds: pickedNew.map(function (it) { return it.q.id; }),
      oldIds: pickedOld.map(function (it) { return it.q.id; }),
      newCount: pickedNew.length, oldCount: pickedOld.length,
      diffCount: diffCount, reuseCount: reuseCount,
      shortfall: Math.max(0, count - all.length), needed: count,
      available: g.newPool.filter(function (q) { return !used[q.id]; }).length + g.oldPool.filter(function (q) { return !used[q.id]; }).length,
      poolTotal: g.pool.length
    };
  }
  function questionsByIds(ids, questionsOverride) {
    var eff = questionsOverride || effectiveQuestions();
    var map = {};
    eff.forEach(function (q) { map[q.id] = q; });
    return (ids || []).map(function (id) { return map[id]; }).filter(Boolean);
  }
  function presentQuestionsForIds(ids, name, session, questionsOverride) {
    return questionsByIds(ids, questionsOverride).map(function (q) {
      var shift = hashStr(session + '|' + name + '|' + q.id) % 4;
      return {
        qid: q.id, day: q.day, topic: TOPIC_BY_DAY[q.day] || (q.day + '회차'), scope: normScope(q.scope), difficulty: normDifficulty(q.difficulty), question: q.question,
        options: q.options.map(function (_, j) { return q.options[(j + shift) % 4]; }),
        answerIndex: (q.answerIndex - shift + 4) % 4,
        explanation: q.explanation
      };
    });
  }
  // 결과 기록에서 문항별 정오답(detail) 꺼내기 — [{qid, day, chosen, correct}]
  function recordDetail(r) {
    if (!r) return [];
    var src = null;
    if (Array.isArray(r.detail)) src = r.detail;
    else if (Array.isArray(r.answers)) src = r.answers;
    if (!src) return [];
    var out = [];
    src.forEach(function (d) {
      if (!d) return;
      var qid, day, chosen, correct;
      if (Array.isArray(d)) {
        qid = String(d[0] || ''); day = parseInt(d[1], 10); chosen = (d[2] == null ? -1 : d[2]); correct = !!d[3];
      } else {
        qid = String(d.qid || d.q || '');
        day = parseInt(d.day != null ? d.day : (d.d != null ? d.d : NaN), 10);
        chosen = d.chosen != null ? d.chosen : (d.c != null ? d.c : -1);
        correct = d.correct != null ? !!d.correct : !!d.ok;
      }
      if (isNaN(day) || day < 1) {
        // qid 'd{day}q{n}' 형식이면 보완 (custom 문항은 detail에 day가 있으므로 해당 없음)
        var mm = /^d(\d+)q/.exec(qid); if (mm) day = +mm[1];
      }
      if (isNaN(day) || day < 1) return;
      out.push({ qid: qid, day: day, chosen: chosen, correct: correct });
    });
    return out;
  }
  // 결과 기록에 저장된 배정 문항 ID 목록 (assignedIds → answers → detail 순으로 보완)
  function recordAssignedIds(r) {
    if (!r) return [];
    if (Array.isArray(r.assignedIds) && r.assignedIds.length) return r.assignedIds.map(String);
    if (typeof r.assignedIds === 'string' && r.assignedIds) {
      return r.assignedIds.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    }
    var out = [];
    if (Array.isArray(r.answers)) r.answers.forEach(function (a) { if (a && a.qid) out.push(String(a.qid)); });
    else if (Array.isArray(r.detail)) r.detail.forEach(function (d) { if (d && d[0]) out.push(String(d[0])); });
    return out;
  }
  // 같은 세션에서 다른 응시자에게 이미 배정(응시 결과 + reserve 캐시)된 문항 ID 집합
  function collectSessionAssignments(session, excludeName, excludeLine) {
    var ids = {};
    var sess = String(session || '');
    var exName = excludeName == null ? null : String(excludeName).trim();
    var exLine = excludeLine == null ? null : normalizeLine(excludeLine);
    var lists = [state.results || []];
    if (Array.isArray(state.remoteResults) && state.remoteResults.length) lists.push(state.remoteResults);
    lists.forEach(function (list) {
      (list || []).forEach(function (r) {
        if (!r || String(r.session || '') !== sess) return;
        if (exName != null && String(r.name || '').trim() === exName && (exLine == null || normalizeLine(r.line || '기타') === exLine)) return;
        recordAssignedIds(r).forEach(function (id) { ids[id] = true; });
      });
    });
    var res = state.sessionReservations && state.sessionReservations[sess];
    if (res && typeof res === 'object') {
      Object.keys(res).forEach(function (k) {
        if (exName != null && k === exName + '|' + exLine) return;
        (res[k] || []).forEach(function (id) { ids[id] = true; });
      });
    }
    return ids;
  }
  function rememberReservation(session, name, line, ids) {
    var sess = String(session || '');
    if (!state.sessionReservations) state.sessionReservations = {};
    if (!state.sessionReservations[sess]) state.sessionReservations[sess] = {};
    state.sessionReservations[sess][String(name || '').trim() + '|' + normalizeLine(line || '기타')] = (ids || []).slice();
  }
  // v1.6.0 서버 배정 — 클라이언트가 난이도까지 계산해 확정한 문항 ID(newIds/oldIds)를 그대로 보내
  //  Code.gs v1.5 assign(변경 없음)이 LockService로 잠그고, 다른 기기가 먼저 쓴 문항이 없으면 그대로 기록한다.
  //  재사용(reuseCount>0) 배정은 서버 '미사용' 규칙과 충돌하므로 서버 호출 없이 로컬 배정으로 처리한다.
  //  서버가 부분 응답(동시 접속 경합)이나 오류를 주면 로컬 배정으로 완주한다 (assignedIds/detail 형식 그대로).
  function assignExamRemote(plan, p, local) {
    if (!state.settings.api) return Promise.resolve({ ok: false, fallback: true });
    if (!local || !local.assignedIds || local.assignedIds.length < plan.count) return Promise.resolve({ ok: false, fallback: true });
    if (local.reuseCount > 0) return Promise.resolve({ ok: false, fallback: true, reused: true });
    var payload = {
      action: 'assign',
      session: String(state.quizCfg.session || ''),
      name: p.name, line: p.line || '기타',
      examType: plan.type, count: plan.count,
      newQuota: local.newCount, oldQuota: local.oldCount, remainingPeople: 0,
      scopeDays: plan.scopeDays, newDays: plan.newDays, oldDays: plan.oldDays,
      newIds: local.newIds.map(String), oldIds: local.oldIds.map(String),
      difficulty: local.diffCount
    };
    return postJson(state.settings.api, payload).then(function (j) {
      if (j && j.ok === true && Array.isArray(j.assignedIds) && j.assignedIds.length >= plan.count) {
        return { ok: true, assignedIds: j.assignedIds.slice(0, plan.count).map(String), shortfall: +j.shortfall || 0, newCount: +j.newCount || 0, oldCount: +j.oldCount || 0, source: 'server' };
      }
      return { ok: false, fallback: true, error: (j && j.error) || 'assign unavailable' };
    }).catch(function (e) { return { ok: false, fallback: true, error: String(e) }; });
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
  // v1.5.3: 상단 알약 메뉴·하단 탭바 슬라이드 알약 인디케이터 (transform/width transition)
  // v1.5.4: 온백 화이트 온 화이트 핫픽스 — 인라인 opacity 0 을 쓰지 않고, 배치 불가 시 클래스만 걷어 활성 버튼 자체 배경(초록)으로 폴백. 인디케이터 배치가 검증된 뒤에만(ind-ready+has-indicator) 활성 버튼을 투명으로.
  var _pillReady = false;
  function resetPillIndicator(nav) {
    if (nav) nav.classList.remove('ind-ready', 'has-indicator', 'ind-noanim');
  }
  function positionPillIndicator(nav, animate) {
    if (!nav) return false;
    var ind = nav.querySelector('.pill-indicator');
    if (!ind) return false;
    var nr = nav.getBoundingClientRect();
    var active = nav.querySelector('.seg-btn.active, .tabbtn.active');
    var ar = active ? active.getBoundingClientRect() : null;
    if (!active || active.classList.contains('hidden') || !(nr.width > 1) || !ar || !(ar.width > 1) || !(ar.height > 1)) {
      resetPillIndicator(nav);
      return false;
    }
    var x = ar.left - nr.left - nav.clientLeft;
    var y = ar.top - nr.top - nav.clientTop;
    if (x < -1 || x + ar.width > nav.clientWidth + 2) { resetPillIndicator(nav); return false; }
    if (!animate) nav.classList.add('ind-noanim');
    ind.style.width = Math.round(ar.width * 100) / 100 + 'px';
    ind.style.height = Math.round(ar.height * 100) / 100 + 'px';
    ind.style.top = Math.round(y * 100) / 100 + 'px';
    ind.style.bottom = 'auto';
    // v1.5.5: translate3d — GPU 컴포지터에서 이동해 메인 스레드가 화면을 그리는 동안에도 알약이 끊기지 않는다
    var xt = Math.round(x * 100) / 100;
    ind.style.transform = 'translate3d(' + xt + 'px,0,0)';
    ind.style.webkitTransform = 'translate3d(' + xt + 'px,0,0)';
    var cs = getComputedStyle(ind);
    if (!(parseFloat(cs.width) > 1)) { resetPillIndicator(nav); return false; }
    nav.classList.add('has-indicator');
    nav.classList.add('ind-ready');
    if (!animate) {
      void nav.offsetWidth;
      var done = function () { nav.classList.remove('ind-noanim'); };
      if (window.requestAnimationFrame) requestAnimationFrame(done);
      setTimeout(done, 80);
    }
    return true;
  }
  function positionPillIndicators(animate) {
    var ok1 = positionPillIndicator($('#embedNav'), animate);
    var ok2 = positionPillIndicator($('#tabs .tabbar-track'), animate);
    _pillReady = ok1 || ok2;
    return _pillReady;
  }
  function bindPillIndicatorSync() {
    // v1.5.5: resize·폰트·트랙 크기 변화에서도 이미 배치된 상태(_pillReady)면 transition을 유지 — 화면 높이 변화(스크롤바)로 트랙이 재측정될 때 알약이 스냅하던 문제 방지
    window.addEventListener('resize', function () { positionPillIndicators(_pillReady); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { positionPillIndicators(false); }, 120); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { positionPillIndicators(_pillReady); }).catch(function () {});
    if (window.ResizeObserver) {
      try {
        var en = $('#embedNav'), tb = $('#tabs .tabbar-track');
        if (en) new ResizeObserver(function () { positionPillIndicators(_pillReady); }).observe(en);
        if (tb) new ResizeObserver(function () { positionPillIndicators(_pillReady); }).observe(tb);
      } catch (e) {}
    }
  }
  function renderTabs() {
    var showAdmin = !!state.adminUnlocked;
    if (!showAdmin && state.tab === 'admin') state.tab = 'study';
    $$('#tabs .tabbtn').forEach(function (b) {
      var isAdmin = b.dataset.tab === 'admin';
      if (isAdmin) b.classList.toggle('hidden', !showAdmin);
      var on = b.dataset.tab === state.tab;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // v1.5.2: 임베드 최상단 알약 메뉴 — 관리자 알약은 TEAM 4 옵션에서 인증됐을 때만 표시 (잠금 화면 없음)
    var embedNav = $('#embedNav');
    if (embedNav) {
      embedNav.classList.toggle('hidden', !state.embed);
      $$('.seg-btn', embedNav).forEach(function (b) {
        var isAdmin = b.dataset.tab === 'admin';
        b.classList.toggle('hidden', isAdmin && !showAdmin);
        var on = b.dataset.tab === state.tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
    }
    ['study', 'quiz', 'admin'].forEach(function (t) {
      var el = $('#view-' + t);
      if (el) el.classList.toggle('hidden', state.tab !== t || (t === 'admin' && !showAdmin));
    });
    positionPillIndicators(_pillReady);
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
  // v1.5.5: 탭 전환 — 알약은 그 프레임에 바로 출발(translate3d), 화면은 진행 방향 슬라이드+페이드, 무거운 재렌더는 다음 프레임에
  var _lastTabPos = null;
  var _viewRaf1 = 0, _viewRaf2 = 0;
  function eduVisibleTabs() {
    var nav = state.embed ? document.getElementById('embedNav') : document.getElementById('tabs');
    if (!nav) return [];
    var bs = nav.querySelectorAll('.seg-btn, .tabbtn');
    var out = [];
    for (var i = 0; i < bs.length; i++) { if (!bs[i].classList.contains('hidden')) out.push(bs[i].dataset.tab); }
    return out;
  }
  function eduTabMoveDir(tab) {
    var order = eduVisibleTabs();
    var pos = order.indexOf(tab);
    if (pos < 0) pos = 0;
    var prev = _lastTabPos;
    _lastTabPos = pos;
    if (prev === null || prev === pos) return 0;
    return pos > prev ? 1 : -1;
  }
  function playViewEnter(tab, dir) {
    if (!dir) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var el = document.getElementById('view-' + tab);
    if (!el) return;
    var dx = dir > 0 ? 18 : -18;
    try {
      if (el._tabAnim) { try { el._tabAnim.cancel(); } catch (e) {} el._tabAnim = null; }
      if (typeof el.animate === 'function') {
        var a = el.animate(
          [{ opacity: 0.25, transform: 'translate3d(' + dx + 'px,0,0)' }, { opacity: 1, transform: 'translate3d(0,0,0)' }],
          { duration: 375, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        el._tabAnim = a;
        var done = function () { if (el._tabAnim === a) el._tabAnim = null; };
        if (a.finished && a.finished.then) a.finished.then(done, function () {});
        else a.onfinish = done;
      }
    } catch (e) {}
  }
  function switchTab(tab) {
    if (['study', 'quiz', 'admin'].indexOf(tab) < 0) return;
    if (tab === 'admin' && !state.adminUnlocked) return;   // v1.5.2: 관리자 탭은 TEAM 4 옵션 인증 시에만 열림
    var dir = eduTabMoveDir(tab);
    state.tab = tab;
    try {
      var u = new URL(location.href);
      var keep = new URLSearchParams(location.search);
      u.search = '';
      u.searchParams.set('mode', tab);
      ['embed', 'theme', 'v'].forEach(function (k) { if (keep.get(k)) u.searchParams.set(k, keep.get(k)); });
      history.replaceState(null, '', u.toString());
    } catch (e) {}
    renderTabs();   // 활성 버튼 + 슬라이딩 알약(먼저 출발) + 보여줄 view 전환
    try { window.scrollTo(0, 0); } catch (e) {}   // 슬라이드와 겹치지 않게 즉시 맨 위로
    playViewEnter(tab, dir);   // 새 화면은 방향성 슬라이드+페이드로 바로 등장
    if (_viewRaf1) { cancelAnimationFrame(_viewRaf1); _viewRaf1 = 0; }
    if (_viewRaf2) { cancelAnimationFrame(_viewRaf2); _viewRaf2 = 0; }
    var run = function () {
      _viewRaf2 = 0;
      if (tab === 'study') renderStudy();
      if (tab === 'quiz') {
        if (state.settings.api && !state.remoteLoaded) fetchRemoteResults(true); // v1.4.4: 다른 기기 응시 기록 확인
        renderQuiz();
      }
      if (tab === 'admin') renderAdmin();
    };
    if (!window.requestAnimationFrame) { run(); return; }
    // 알약·화면 전환이 출발한 첫 프레임을 먼저 그린 뒤, 무거운 내용 재렌더는 다음 프레임에
    _viewRaf1 = requestAnimationFrame(function () {
      _viewRaf1 = 0;
      _viewRaf2 = requestAnimationFrame(run);
    });
  }
  function renderAll() {
    renderTabs();
    renderHeader();
    renderStudy();
    renderQuiz();
    renderAdmin();
  }

  // ================================================================== STUDY
  function renderRoadmap() {
    var el = $('#roadmapBody'); if (!el) return;
    var now = Date.now();
    var phases = roadmapSummary();
    el.innerHTML = phases.map(function (ph) {
      var openCount = ph.rounds.filter(function (r) { return r.ready && roadmapOpenMs(r) <= now; }).length;
      var roundsHtml = ph.rounds.map(function (r) {
        var isOpen = r.ready && roadmapOpenMs(r) <= now;
        var cls = isOpen ? 'rm-open' : (r.ready ? 'rm-ready' : 'rm-plan');
        return '<span class="rm-chip ' + cls + '" title="' + esc(r.round + '회차 · ' + r.date + ' · ' + r.title + (r.ready ? '' : ' (콘텐츠 준비 중)')) + '">' + r.round + (isOpen ? ' ✓' : '') + '</span>';
      }).join('');
      return '<div class="rm-phase">' +
        '<div class="rm-head"><b>' + esc(ph.phase) + '</b><span class="muted small">' + ph.from + '~' + ph.to + '회차 · 공개 ' + openCount + '/' + ph.rounds.length + '</span></div>' +
        '<div class="rm-rounds">' + roundsHtml + '</div>' +
        '</div>';
    }).join('');
    var nextEl = $('#roadmapNext');
    if (nextEl) {
      var sorted = ROADMAP.slice().sort(function (a, b) { return a.round - b.round; });
      var next = null;
      for (var i = 0; i < sorted.length; i++) if (roadmapOpenMs(sorted[i]) > now) { next = sorted[i]; break; }
      if (next) nextEl.textContent = '다음 예정: ' + next.round + '회차 · ' + next.date + ' · ' + next.title + (next.ready ? '' : ' (콘텐츠 준비 중)');
      else nextEl.textContent = '2년 48회차 로드맵 전체 일정이 공개되었습니다.';
    }
  }
  function renderStudy() {
    renderRoadmap();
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

    // v1.4.2: '공개 N회차' · '문제 N개' 배지 삭제 · v1.5.0: 무리 없는 진도 안내 칩
    if (metaChips) {
      var autoChip = '<span class="chip chip-badge study-auto-chip">🐢 한 달 2회차 이내 · 천천히 복습 중심</span>' +
        (isAutoStudyMode() ? '<span class="chip chip-badge study-auto-chip">🤖 매월 1·2주 월요일 06:00 자동 누적 · 3주 시험</span>' : '');
      metaChips.innerHTML = autoChip;
      metaChips.classList.toggle('hidden', !autoChip);
    }

    // 주차 프리셋: 허용된(공개된) 회차만 표시하고, 버튼 범위도 공개 회차로 한정
    var w1 = allowed.filter(function (d) { return d <= 5; });
    var w2 = allowed.filter(function (d) { return d >= 6 && d <= 10; });
    var w3 = allowed.filter(function (d) { return d >= 11; });
    var presetHtml = '';
    if (w1.length) presetHtml += '<button type="button" class="chip' + (sameArr(w1, days) ? ' active' : '') + '" data-week="1">1주차 · ' + rangeLabel(w1) + '</button>';
    if (w2.length) presetHtml += '<button type="button" class="chip' + (sameArr(w2, days) ? ' active' : '') + '" data-week="2">2주차 · ' + rangeLabel(w2) + '</button>';
    if (w3.length) presetHtml += '<button type="button" class="chip' + (sameArr(w3, days) ? ' active' : '') + '" data-week="3">현장 실무 · ' + rangeLabel(w3) + '</button>';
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
      : w === '2' ? allowed.filter(function (d) { return d >= 6 && d <= 10; })
      : w === '3' ? allowed.filter(function (d) { return d >= 11; }) : allowed.slice();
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
    var info = getAutoQuizInfo(now);
    var p = info.active || info.next;
    if (p) { state.quizCfg.session = p.monthKey; state.urlOverrides.session = false; }
    if (normExamType(state.settings && state.settings.examType) !== 'custom') {
      var plan = resolveExamPlan(now);
      state.quizCfg.days = plan.scopeDays.slice();
      state.quizCfg.count = plan.count;
      state.urlOverrides.days = false;
    }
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
      var nextType = np ? examTypeForMonth(+np.monthKey.slice(0, 4), +np.monthKey.slice(5, 7), s.examType) : 'monthly';
      return Object.assign(baseAuto, {
        state: 'before',
        title: '현재 진행 중인 시험이 없습니다.',
        desc: np ? ('다음 자동 시험: ' + fmtExamPeriod(np) + ' · ' + examTypeShort(nextType) + (scopeText ? ' · ' + scopeText : '')) : ''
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
  function buildPlanNoteHtml(plan) {
    var parts = [];
    if (plan.type === 'monthly') {
      parts.push('🧩 <b>' + esc(plan.label) + '</b> · 기준 월 ' + esc(plan.monthKey));
      parts.push('신규 범위 <b>' + esc(rangeLabel(plan.newDays)) + '</b> (' + plan.ratioNew + '% → ' + plan.newQuota + '문항) + 기존 누적 <b>' + (plan.oldDays.length ? esc(rangeLabel(plan.oldDays)) : '없음') + '</b> (' + (100 - plan.ratioNew) + '% → ' + plan.oldQuota + '문항) · 누적 범위 ' + esc(rangeLabel(plan.scopeDays)));
      parts.push('신규 풀이 정원보다 적으면 신규 문항을 공평하게 나누고, 부족한 만큼은 기존 누적에서 충원합니다.');
    } else if (plan.type === 'midyear' || plan.type === 'annual') {
      parts.push('🧩 <b>' + esc(plan.label) + '</b> · 기준 월 ' + esc(plan.monthKey));
      parts.push('그때까지 누적된 전체 범위 <b>' + esc(rangeLabel(plan.scopeDays)) + '</b> (' + plan.scopeDays.length + '회차)에서 ' + plan.count + '문항 출제');
    } else {
      parts.push('🧩 <b>직접 설정</b> · 선택 범위 <b>' + esc(rangeLabel(plan.scopeDays)) + '</b>에서 ' + plan.count + '문항 출제');
    }
    var dqNote = plan.diffQuota || difficultyForCount(plan.count);
    parts.push('난이도 배정: <b>쉬움 ' + dqNote.easy + ' · 보통 ' + dqNote.normal + ' · 어려움 ' + dqNote.hard + '</b> (쉬움 30% · 보통 50% · 어려움 20%)');
    parts.push('라인별 범위: 라인장=전 공정 / 은도금=은도금(무전해·크롬산실링 제외) / 무전해=무전해(은도금·변색방지·동산세 제외)');
    return parts.join('<br>');
  }
  function buildShortfallLines(sf) {
    return (sf.roles || []).map(function (r) {
      return esc(r.line) + ' ' + r.people + '명 × ' + sf.count + '문항 = ' + r.need + '문항 필요 / 가능 ' + r.available + '문항' +
        (r.shortfall > 0 ? ' → <b>부족 ' + r.shortfall + '문항</b>' : ' (여유 ' + (r.available - r.need) + ')');
    }).join('<br>');
  }
  function renderQuizIntro() {
    syncQuizScope();
    var cfg = state.quizCfg;
    var plan = resolveExamPlan();
    var effCount = Math.max(1, plan.count);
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
      '<span class="chip chip-badge">📘 ' + rangeLabel(plan.scopeDays) + '</span>' +
      '<span class="chip chip-badge">🧩 ' + esc(plan.shortLabel) + '</span>' +
      '<span class="chip chip-badge">✏️ ' + effCount + '문항</span>' +
      '<span class="chip chip-badge">👥 정원 ' + cfg.seats + '명</span>' +
      '<span class="chip chip-badge">🗓️ ' + esc(cfg.session) + '</span>' +
      (avail.open && avail.closeAt ? '<span class="chip chip-badge">🕒 마감 ' + esc(avail.closeAtText) + '</span>' : '') +
      (!avail.open ? '<span class="chip chip-badge">👀 관리자 미리보기 (팀원 차단됨)</span>' : '');
    var pn = $('#quizPlanNote');
    if (pn) { pn.classList.remove('hidden'); pn.innerHTML = buildPlanNoteHtml(plan); }
    var ww = $('#quizShortfallWarn');
    if (ww) {
      var sf = getPlanShortfall(plan, cfg.seats, state.roster);
      if (sf.shortfall > 0) {
        ww.classList.remove('hidden');
        ww.innerHTML = '⚠️ <b>중복 없는 배정에 ' + sf.shortfall + '문항 부족 (문제은행 추가 필요)</b><br>' + buildShortfallLines(sf) +
          '<br><span class="muted small">부족한 라인의 응시자는 시험을 시작할 수 없습니다. 문제은행을 늘리거나 문항 수를 줄이세요.</span>';
      } else { ww.classList.add('hidden'); ww.innerHTML = ''; }
    }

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
    var roleNote = $('#quizRoleNote');
    var allowedNow = getQuizAvailability().open || !!state.adminUnlocked;
    if (!allowedNow) {
      warn.classList.add('hidden'); warn.innerHTML = '';
      if (roleNote) { roleNote.classList.add('hidden'); roleNote.innerHTML = ''; }
      startBtn.disabled = true;
      return;
    }
    var admin = !!state.adminUnlocked;
    var roleShort = false;
    if (roleNote) {
      if (p) {
        var plan = resolveExamPlan();
        var used = collectSessionAssignments(cfg.session, p.name, p.line);
        var gp = countPoolByPlan(plan, null, p.line || '기타');
        var rem = gp.pool.filter(function (x) { return !used[x.id]; }).length;
        var canN = Math.floor(rem / Math.max(1, plan.count));
        roleShort = gp.pool.length < plan.count;   // v1.6.0: 풀 자체가 모자랄 때만 차단(넘치면 최소 재사용으로 채움)
        roleNote.classList.remove('hidden');
        roleNote.innerHTML = '👤 <b>' + esc(p.name) + '</b> · ' + esc(p.line || '기타') + ' — 출제 범위: ' + esc(lineScopeSummary(p.line)) +
          '<br>이 회차 남은 미중복 문항: <b>' + rem + '문항</b> (약 ' + canN + '명 추가 배정 가능 · ' + plan.count + '문항/명' +
          (rem < plan.count && !roleShort ? ' · 초과 인원은 가장 적게 쓴 문항을 최소 재사용' : '') + ')' +
          (roleShort ? '<br><b>⚠️ 배정 가능한 문항이 ' + (plan.count - gp.pool.length) + '문항 부족 (문제은행 추가 필요)</b>' : '');
      } else {
        roleNote.classList.add('hidden'); roleNote.innerHTML = '';
      }
    }
    if (p && prev && !(admin && q.overrideRetake)) {
      warn.classList.remove('hidden');
      warn.innerHTML = '🚫 <b>' + esc(p.name) + '</b> (' + esc(p.line || '기타') + ') 님은 이미 응시했습니다 (' + prev.score + '점 · ' + esc(fmtDateTime(prev.timestamp)) + ')<br>' +
        '<b>이미 이번 시험을 응시했습니다 (재응시 불가)</b>' +
        (admin ? '<br><button type="button" class="btn ghost small" data-action="retake-override">관리자: 다시 응시 허용</button>' : '');
      startBtn.disabled = true;
    } else {
      warn.classList.add('hidden'); warn.innerHTML = '';
      startBtn.disabled = !p || roleShort || !!q.assigning;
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
    if (state.quiz.assigning) return;
    var plan = resolveExamPlan();
    var session = String(cfg.session || '');
    var startBtn = $('#btnQuizStart');
    state.quiz.assigning = true;
    if (startBtn) { startBtn.dataset.label = startBtn.textContent; startBtn.textContent = '중복 없는 문제 배정 중…'; startBtn.disabled = true; }
    var finishAssign = function (res, local) {
      state.quiz.assigning = false;
      if (startBtn) { startBtn.textContent = startBtn.dataset.label || '시험 시작'; }
      var ids = null, src = 'local';
      if (res && res.ok && Array.isArray(res.assignedIds) && res.assignedIds.length >= plan.count) { ids = res.assignedIds.slice(0, plan.count); src = 'server'; }
      else {
        // 서버 폴백(오프라인·구버전·동시접속 경합·재사용 배정) → v1.6 로컬 난이도 배정
        if (!local) {
          var used2 = collectSessionAssignments(session, p.name, p.line);
          local = assignFromPool(plan, used2, p.name, p.line, session, null, {});
        }
        ids = local.assignedIds;
        if (local.reuseCount > 0) src = 'local-reuse';
      }
      var qs = presentQuestionsForIds(ids, p.name, session);
      if (qs.length < plan.count) {
        var lack = plan.count - qs.length;
        var msg = '⚠️ 배정 가능한 문항이 ' + lack + '문항 부족합니다 (문제은행 추가 필요) — 시험을 시작할 수 없습니다.';
        showToast(msg, 4200);
        var ww = $('#quizShortfallWarn');
        if (ww) { ww.classList.remove('hidden'); ww.innerHTML = '<b>' + esc(msg) + '</b>'; }
        state.quiz.lastAssignWarn = { shortfall: lack, needed: plan.count, got: qs.length };
        renderQuizIntro();
        updateQuizSelectionUI();
        return;
      }
      rememberReservation(session, p.name, p.line, qs.map(function (x) { return x.qid; }));
      state.quiz = Object.assign(state.quiz, {
        started: true, submitted: false, name: p.name, line: p.line || '기타', rosterId: p.rosterId || null,
        manual: false, slot: 0, set: 'S' + pad2((hashStr(p.name + '|' + session) % 99) + 1), questions: qs, answers: new Array(qs.length).fill(null),
        idx: 0, result: null, saveStatus: '', overrideRetake: false,
        plan: plan, assignedIds: qs.map(function (x) { return x.qid; }), assignSource: src, lastAssignWarn: null
      });
      saveStore();
      renderQuiz();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    // v1.6.0: 배정 직전에 시트에서 최신 결과(list)·배정(assignments)을 받아 다른 기기 예약까지 겹치지 않게 한다
    var pre = state.settings.api ? Promise.all([fetchRemoteResults(true), fetchRemoteAssignments(true)]) : Promise.resolve();
    pre.then(function () {
      var used = collectSessionAssignments(session, p.name, p.line);
      var local = assignFromPool(plan, used, p.name, p.line, session, null, {});
      return assignExamRemote(plan, p, local).then(function (res) { finishAssign(res, local); });
    }).catch(function () {
      var local = null;
      try { local = assignFromPool(plan, collectSessionAssignments(session, p.name, p.line), p.name, p.line, session, null, {}); } catch (e2) {}
      finishAssign({ ok: false, fallback: true }, local);
    });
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
      (rec.examType ? '<span class="chip chip-badge">🧩 ' + esc(examTypeShort(rec.examType)) + '</span>' : '') +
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
        '<p class="review-q"><span class="rq-badge ' + (d.correct ? 'rq-ok' : 'rq-ng') + '">' + (d.correct ? '정답' : '오답') + '</span>' + (i + 1) + '. ' + '<span class="diff-pill diff-' + normDifficulty(d.difficulty) + '">' + esc(difficultyLabel(d.difficulty)) + '</span> ' + esc(d.question) + '</p>' +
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
      return { qid: qq.qid, day: qq.day, difficulty: normDifficulty(qq.difficulty), scope: normScope(qq.scope), question: qq.question, options: qq.options, answerIndex: qq.answerIndex, explanation: qq.explanation, chosen: chosen, correct: ok };
    });
    var score = Math.round(correct / n * 100);
    var now = new Date();
    var cfg = state.quizCfg;
    var plan = q.plan || resolveExamPlan();
    var rec = {
      id: 'r' + now.getTime().toString(36) + Math.random().toString(36).slice(2, 6),
      timestamp: now.toISOString(), month: localMonth(now),
      name: q.name, line: q.line || '기타', days: normDays(plan.scopeDays || cfg.days), count: n, correct: correct, score: score,
      set: q.set, session: cfg.session,
      examType: plan.type || '',
      assignedIds: (q.assignedIds && q.assignedIds.length ? q.assignedIds : q.questions.map(function (qq) { return qq.qid; })).slice(),
      detail: q.questions.map(function (qq, i) {
        return { qid: qq.qid, day: qq.day, chosen: q.answers[i], correct: q.answers[i] === qq.answerIndex };
      }),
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
    var contentEl = $('#adminContent');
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
      examType: normExamType(s.examType), ratioNew: clampInt(s.ratioNew, 0, 100, 70),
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
          ? '수동 공개 범위 우선 적용 중 — 자동 누적 일시 중지'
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
        nx.textContent = '수동 공개 범위 모드 — 자동 누적 오픈 꺼짐';
      }
    }
    var startInput = $('#setAutoStudyStart');
    if (startInput && document.activeElement !== startInput) startInput.value = s.autoStudyStart || AUTO_STUDY_START_DEFAULT;
    var ov = $('#studyOverrideInfo');
    if (ov) ov.classList.toggle('hidden', !(autoOn && override));
    var ot = $('#studyOverrideText');
    if (ot) {
      var sd = normDayList(s.studyDays);
      ot.textContent = '수동 공개 범위 적용 중: ' + (sd.length ? rangeLabel(sd) : '공개 없음');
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

    $('#studyPublishSummary').textContent = (autoMode ? '자동 · ' : '') + (cur.length
      ? ('현재 공개: ' + rangeLabel(cur) + ' (' + cur.length + '회차)')
      : '현재 공개 없음');

    var presets = [
      { key: '1', label: '1주차 · 1~5회차', days: [1, 2, 3, 4, 5] },
      { key: '2', label: '2주차 · 6~10회차', days: [6, 7, 8, 9, 10] },
      { key: '3', label: '현장 실무 · 11~' + MAX_DAY + '회차', days: lessonDayList().filter(function (d) { return d >= 11; }) },
      { key: 'all', label: '전체 · 1~' + MAX_DAY + '회차', days: lessonDayList() },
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
    var all = lessonDayList();
    state.publishDraft = k === '1' ? [1, 2, 3, 4, 5] : k === '2' ? [6, 7, 8, 9, 10] : k === '3' ? all.filter(function (d) { return d >= 11; }) : k === 'all' ? all : [];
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
    state.studyDays = lessonDayList();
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
    $('#qbankSummary').textContent = '출제 ' + c.active + '문항 · 끔 ' + c.off + ' · 추가 ' + c.custom + ' · 수정 ' + c.edited;

    var filter = state.qbankFilter;
    if (filter !== '전체' && !LESSONS.some(function (l) { return l.day === filter; })) filter = '전체';
    state.qbankFilter = filter;
    var sfilter = state.qbankScopeFilter;
    if (sfilter !== '전체' && SCOPES.indexOf(sfilter) < 0) sfilter = '전체';
    state.qbankScopeFilter = sfilter;

    var countsByDay = {};
    eff.forEach(function (q) { var k = 'd' + q.day; var v = countsByDay[k] || { total: 0, active: 0 }; v.total++; if (q.active) v.active++; countsByDay[k] = v; });

    $('#qbankDayFilter').innerHTML = '<button type="button" class="chip small-chip' + (filter === '전체' ? ' active' : '') + '" data-qbf="all">전체 ' + eff.length + '</button>' +
      LESSONS.map(function (l) {
        var v = countsByDay['d' + l.day] || { total: 0, active: 0 };
        return '<button type="button" class="chip small-chip' + (filter === l.day ? ' active' : '') + '" data-qbf="' + l.day + '">' + l.day + '회차 ' + v.active + '/' + v.total + '</button>';
      }).join('');

    var scopefEl = $('#qbankScopeFilter');
    if (scopefEl) {
      var scnt = {};
      eff.forEach(function (q) { scnt[normScope(q.scope)] = (scnt[normScope(q.scope)] || 0) + 1; });
      scopefEl.innerHTML = '<button type="button" class="chip small-chip' + (sfilter === '전체' ? ' active' : '') + '" data-qbsf="all">공정 전체</button>' +
        SCOPES.filter(function (sc) { return scnt[sc]; }).map(function (sc) {
          return '<button type="button" class="chip small-chip' + (sfilter === sc ? ' active' : '') + '" data-qbsf="' + sc + '">' + esc(scopeShort(sc)) + ' ' + scnt[sc] + '</button>';
        }).join('');
    }

    var list = eff.filter(function (q) {
      if (filter !== '전체' && q.day !== filter) return false;
      if (sfilter !== '전체' && normScope(q.scope) !== sfilter) return false;
      return true;
    });
    var qlistSum = $('#qbankListSummary');
    if (qlistSum) qlistSum.textContent = '문제 목록 보기 (' + list.length + '문항)';
    $('#qbankList').innerHTML = list.map(function (q) {
      var flags = '';
      if (q.custom) flags += '<span class="qb-flag qb-flag-custom">직접 추가</span>';
      if (q.edited) flags += '<span class="qb-flag qb-flag-edited">수정됨</span>';
      if (!q.active) flags += '<span class="qb-flag qb-flag-off">비활성</span>';
      flags += '<span class="qb-flag qb-flag-scope scope-' + esc(normScope(q.scope)) + '" title="출제 범위 태그">' + esc(scopeShort(q.scope)) + '</span>';
      flags += '<span class="qb-flag qb-flag-diff diff-' + normDifficulty(q.difficulty) + '" title="난이도">' + esc(difficultyLabel(q.difficulty)) + '</span>';
      var opts = q.options.map(function (o, i) {
        return '<span class="qb-opt' + (i === q.answerIndex ? ' correct' : '') + '">' + OPT_MARKS[i] + '. ' + esc(o) + (i === q.answerIndex ? ' ✓' : '') + '</span>';
      }).join('');
      return '<div class="qbank-item' + (q.active ? '' : ' off') + '" data-qid="' + esc(q.id) + '">' +
        '<div class="qb-head">' +
        '<span class="qb-day">' + q.day + '회차</span>' + flags +
        '<label class="qb-toggle"><input type="checkbox" data-qb-toggle="' + esc(q.id) + '"' + (q.active ? ' checked' : '') + '> 출제 포함</label>' +
        '<button type="button" class="qb-btn" data-qb-edit="' + esc(q.id) + '">수정</button>' +
        '<button type="button" class="qb-btn danger" data-qb-del="' + esc(q.id) + '">' + (q.custom ? '삭제' : '비활성') + '</button>' +
        '</div>' +
        '<p class="qb-q">' + esc(q.question) + '</p>' +
        '<div class="qb-opts">' + opts + '</div>' +
        (q.explanation ? '<p class="qb-exp"><b>해설</b> ' + esc(q.explanation) + '</p>' : '') +
        '</div>';
    }).join('') || '<div class="hint-box">조건에 맞는 문제가 없습니다.</div>';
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
    var qbScopeSel = $('#qbScope');
    if (qbScopeSel) {
      if (!qbScopeSel.options.length) {
        qbScopeSel.innerHTML = SCOPES.map(function (sc) { return '<option value="' + sc + '">' + esc(scopeLabel(sc)) + '</option>'; }).join('');
      }
      qbScopeSel.value = normScope(editing ? editing.scope : 'common');
    }
    var qbDiffSel = $('#qbDifficulty');
    if (qbDiffSel) {
      if (!qbDiffSel.options.length) {
        qbDiffSel.innerHTML = DIFFS.map(function (d) { return '<option value="' + d + '">' + esc(difficultyLabel(d)) + '</option>'; }).join('');
      }
      qbDiffSel.value = normDifficulty(editing ? editing.difficulty : 'normal');
    }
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
    var day = clampInt($('#qbDay').value, 1, MAX_DAY, 1);
    var question = String($('#qbQuestion').value || '').trim();
    var opts = [0, 1, 2, 3].map(function (i) { return String($('#qbOpt' + i).value || '').trim(); });
    var answerIndex = clampInt($('#qbAnswer').value, 0, 3, 0);
    var explanation = String($('#qbExplanation').value || '').trim();
    var scope = normScope($('#qbScope') ? $('#qbScope').value : 'common');
    var difficulty = normDifficulty($('#qbDifficulty') ? $('#qbDifficulty').value : 'normal');
    if (!question) { $('#qbError').textContent = '질문을 입력하세요.'; return; }
    if (opts.some(function (o) { return !o; })) { $('#qbError').textContent = '보기 A~D 4개를 모두 입력하세요.'; return; }
    var id = state.qbankEditing;
    if (!id) return;
    if (id === '__new__') {
      var nid = 'cq' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      state.qbank.customQuestions.push({ id: nid, day: day, scope: scope, difficulty: difficulty, question: question, options: opts, answerIndex: answerIndex, explanation: explanation });
      closeQbankEditor();
      persistQbank('새 문제를 추가했습니다');
      return;
    }
    var custom = null;
    for (var i = 0; i < state.qbank.customQuestions.length; i++) if (state.qbank.customQuestions[i].id === id) custom = state.qbank.customQuestions[i];
    if (custom) {
      custom.day = day; custom.scope = scope; custom.difficulty = difficulty; custom.question = question; custom.options = opts; custom.answerIndex = answerIndex; custom.explanation = explanation;
      closeQbankEditor();
      persistQbank('문제를 수정했습니다');
      return;
    }
    var base = baseQById(id);
    if (!base) { closeQbankEditor(); return; }
    var diff = {};
    if (day !== base.day) diff.day = day;
    if (scope !== normScope(base.scope)) diff.scope = scope;
    if (difficulty !== normDifficulty(base.difficulty)) diff.difficulty = difficulty;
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
    if (!window.confirm('직접 추가한 문제와 수정·비활성 설정을 모두 지우고 기본 ' + ALL_Q.length + '문항으로 되돌릴까요?')) return;
    state.qbank = defaultQbank();
    state.qbankFilter = '전체';
    state.qbankScopeFilter = '전체';
    persistQbank('기본 문제은행으로 복원했습니다');
  }

  function renderAdminSettingsValues() {
    var s = state.settings;
    syncQuizScope();
    var plan = resolveExamPlan();
    var customMode = plan.type === 'custom';
    var scopeDays = plan.scopeDays;
    var chipsEl = $('#adminDayChips');
    if (chipsEl) {
      chipsEl.classList.toggle('auto-locked', !customMode);
      var scopeBlock = $('#adminScopeBlock');
      if (scopeBlock) scopeBlock.classList.toggle('is-auto', !customMode);
      var customEls = document.querySelectorAll('#view-admin .custom-only');
      for (var cIdx = 0; cIdx < customEls.length; cIdx++) customEls[cIdx].classList.toggle('hidden', !customMode);
      chipsEl.innerHTML = LESSONS.map(function (l) {
        var on = scopeDays.indexOf(l.day) >= 0;
        return '<button type="button" class="day-chip' + (on ? ' active' : '') + '" data-sday="' + l.day + '" aria-pressed="' + on + '">' +
          '<span>' + l.day + '회차</span><span class="dc-sub">' + monthShort(l.date ? l.date.slice(0, 7) : '') + '</span></button>';
      }).join('');
    }
    var note = $('#quizScopeAutoNote');
    if (note) {
      note.classList.toggle('hidden', customMode);
      if (!customMode) note.textContent = '시험 유형(' + plan.shortLabel + ')이 출제 범위·문항 수를 자동으로 정합니다.';
    }
    var etSel = $('#setExamType');
    if (etSel) {
      if (!etSel.options.length) {
        etSel.innerHTML = EXAM_TYPE_OPTIONS.map(function (o) { return '<option value="' + o.value + '">' + esc(o.label) + '</option>'; }).join('');
      }
      if (document.activeElement !== etSel) etSel.value = normExamType(s.examType);
    }
    var rn = $('#setRatioNew');
    if (rn) {
      if (document.activeElement !== rn) rn.value = clampInt(s.ratioNew, 0, 100, 70);
      rn.disabled = plan.type !== 'monthly';
      var ratioField = rn.closest ? rn.closest('.field') : null;
      if (ratioField) ratioField.classList.toggle('hidden', plan.type !== 'monthly');
    }
    $('#setCount').value = s.count;
    $('#setSeats').value = s.seats;
    $('#setSession').value = s.session;
    $('#setPreventRetake').checked = true; // v1.4.4: 재응시 항상 차단
    renderCountPresets();
    renderExamPlanUI(plan);
    renderQuizPeriodUI();
    updateAdminSettingsSummary();
  }
  // v1.5.0: 관리자 — 시험 유형·비율·누적 범위·라인별 중복 여유/부족 미리보기
  function renderExamPlanUI(plan) {
    plan = plan || resolveExamPlan();
    var s = state.settings || {};
    var box = $('#examPlanPreview');
    var warn = $('#examPlanWarn');
    var badge = $('#examPlanBadge');
    if (badge) {
      badge.textContent = plan.type === 'monthly' ? '월간 정기' : plan.type === 'midyear' ? '6월 상반기 통합' : plan.type === 'annual' ? '12월 연간 통합' : '직접 설정';
      badge.className = 'badge ' + (plan.type === 'custom' ? 'badge-local' : 'badge-ok');
    }
    var sf = getPlanShortfall(plan, s.seats, state.roster);
    var used = collectSessionAssignments(state.quizCfg.session, null, null);
    var usedCount = Object.keys(used).length;
    var lines = [];
    lines.push('<b>' + esc(plan.label) + '</b> · ' + esc(plan.monthKey) + (plan.type !== 'custom' ? ' · 누적 유지' : ''));
    lines.push('출제 범위: <b>' + esc(rangeLabel(plan.scopeDays)) + '</b> (' + plan.scopeDays.length + '회차 · ' + sf.poolCount + '문항)');
    if (plan.type === 'monthly') {
      lines.push('신규 비중 ' + plan.ratioNew + '% → <b>' + plan.newQuota + '문항</b> (' + esc(rangeLabel(plan.newDays)) + ' · ' + sf.newPoolCount + '문항) · 기존 <b>' + plan.oldQuota + '문항</b> (' + (plan.oldDays.length ? esc(rangeLabel(plan.oldDays)) : '없음') + ' · ' + sf.oldPoolCount + '문항)');
      var peopleN = (state.roster && state.roster.length) ? state.roster.length : Math.max(1, s.seats | 0);
      var fairNew = Math.min(plan.newQuota, Math.floor(sf.newPoolCount / peopleN));
      lines.push('정원 ' + peopleN + '명 · 신규 1인당 최대 <b>' + fairNew + '문항</b> (부족분은 기존 누적에서 충원)');
    } else if (plan.type === 'midyear' || plan.type === 'annual') {
      lines.push('통합 시험: 누적 전체에서 <b>' + plan.count + '문항</b> 출제 (회차별 균등 배분)');
    } else {
      lines.push('직접 설정: 선택 회차에서 <b>' + plan.count + '문항</b> 출제 (비율 없음)');
    }
    lines.push('라인별 배정: ' + (sf.roles || []).map(function (r) {
      return esc(r.line) + ' ' + r.people + '명 · ' + r.need + '/' + r.available + '문항 ' +
        (r.shortfall > 0 ? '<b class="warn-ink">부족 ' + r.shortfall + '</b>' : '여유 ' + (r.available - r.need) + ' ✓');
    }).join(' · '));
    var allPool = countPoolByPlan(plan, null, null).pool;
    var dPool = { easy: 0, normal: 0, hard: 0 };
    allPool.forEach(function (q) { dPool[normDifficulty(q.difficulty)]++; });
    var dq = plan.diffQuota || difficultyForCount(plan.count);
    lines.push('난이도 배정: <b>쉬움 ' + dq.easy + ' · 보통 ' + dq.normal + ' · 어려움 ' + dq.hard + '</b> (출제 범위 풀: 쉬움 ' + dPool.easy + ' · 보통 ' + dPool.normal + ' · 어려움 ' + dPool.hard + '문항)');
    lines.push('이번 세션(' + esc(state.quizCfg.session) + ') 배정 <b>' + usedCount + '문항</b>');
    if (box) box.innerHTML = lines.join('<br>');
    if (warn) {
      if (sf.shortfall > 0) {
        warn.classList.remove('hidden');
        warn.innerHTML = '⚠️ <b>중복 없는 배정에 ' + sf.shortfall + '문항 부족 (문제은행 추가 필요)</b><br>' + buildShortfallLines(sf);
      } else warn.classList.add('hidden');
    }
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
        nx.innerHTML = '자동 시험 진행 중: <b class="auto-next-badge exam">' + esc(fmtExamPeriod(info.active)) + '</b>';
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
      sc.innerHTML = '자동 출제 범위: <b>' + esc(rangeLabel(scopeDays)) + '</b> (' + scopeDays.length + '회차 누적)';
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
        if (avail.state === 'open') { badge.textContent = '진행 중 (자동)'; badge.className = 'badge badge-ok'; }
        else if (avail.nextPeriod) { badge.textContent = '대기 중'; badge.className = 'badge badge-local'; }
        else { badge.textContent = '대기 중'; badge.className = 'badge badge-local'; }
      } else if (avail.state === 'open') { badge.textContent = '진행 중'; badge.className = 'badge badge-ok'; }
      else if (avail.state === 'before') { badge.textContent = '시작 전'; badge.className = 'badge badge-pending'; }
      else if (avail.state === 'expired') { badge.textContent = '마감됨'; badge.className = 'badge badge-err'; }
      else { badge.textContent = '대기 중 (닫힘)'; badge.className = 'badge badge-local'; }
    }

    // --- 수동 제어 ---
    var toggle = $('#btnQuizOpenToggle');
    if (toggle) {
      var on = s.quizOpen === true;
      toggle.textContent = on ? '시험 진행 중 (열림)' : '시험 대기 중 (닫힘)';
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
    var plan = resolveExamPlan();
    var autoMode = isAutoQuizMode();
    var effDays = plan.scopeDays;
    var eff = plan.count;
    var el = $('#adminSettingsSummary');
    if (!el) return;
    el.innerHTML = '현재 설정: <b>' + rangeLabel(effDays) + '</b> · <b>' + eff + '문항</b> · 정원 <b>' + s.seats + '명</b> · <b>' + esc(state.quizCfg.session) + '</b>' + (autoMode ? ' · 자동 스케줄' : ' · 수동');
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
    if (resolveExamPlan().type !== 'custom') { showToast('출제 범위를 직접 바꾸려면 시험 유형을 “직접 설정”으로 고르세요'); return; }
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
    var lineCounts = {};
    roster.forEach(function (r) { var ln = normalizeLine(r.line); lineCounts[ln] = (lineCounts[ln] || 0) + 1; });
    var lineSummary = ['라인장', '은도금', '무전해', '기타'].filter(function (ln) { return lineCounts[ln]; }).map(function (ln) { return ln + ' ' + lineCounts[ln]; }).join(' · ');
    $('#rosterSummary').textContent = roster.length ? ('등록 ' + roster.length + '명 · 완료 ' + doneCount + ' · 미응시 ' + (roster.length - doneCount)) : '등록된 응시자가 없습니다';

    var filterLines = ['전체'].concat(LINES.filter(function (ln) { return roster.some(function (r) { return r.line === ln; }); }));
    if (filterLines.indexOf(state.rosterFilter) < 0) state.rosterFilter = '전체';
    $('#rosterFilterChips').innerHTML = filterLines.map(function (ln) {
      return '<button type="button" class="chip small-chip' + (state.rosterFilter === ln ? ' active' : '') + '" data-rfilter="' + esc(ln) + '">' + esc(ln) + '</button>';
    }).join('');

    var list = roster.filter(function (r) { return state.rosterFilter === '전체' || r.line === state.rosterFilter; });
    $('#rosterList').innerHTML = list.length ? list.map(function (r) {
      var done = !!doneNames[r.name];
      var scopeTag = r.line === '은도금' ? '은도금 (무전해·크롬산실링 제외)' : r.line === '무전해' ? '무전해 (은·변색·동산세 제외)' : '전 공정';
      return '<div class="roster-row" data-id="' + esc(r.id) + '">' +
        '<input type="text" class="rr-name" value="' + esc(r.name) + '" maxlength="30" aria-label="이름">' +
        '<select class="rr-line" aria-label="라인">' + LINES.map(function (ln) {
          return '<option value="' + ln + '"' + (r.line === ln ? ' selected' : '') + '>' + ln + '</option>';
        }).join('') + '</select>' +
        '<span class="scope-badge scope-' + esc(normalizeLine(r.line)) + '" title="' + esc(lineScopeSummary(r.line)) + '">' + esc(scopeTag) + '</span>' +
        '<span class="status-badge ' + (done ? 'status-done' : 'status-wait') + '">' + (done ? '응시 완료' : '미응시') + '</span>' +
        '<button type="button" class="roster-del" data-action="del-roster" title="삭제" aria-label="삭제">×</button>' +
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
  // v1.6.0: 같은 회차의 다른 기기 배정(예약) 현황 — Code.gs v1.5 GET assignments(변경 없음)
  function fetchRemoteAssignments(silent) {
    if (!state.settings.api) return Promise.resolve(false);
    return jsonpGet(state.settings.api, { action: 'assignments' }, 15000).then(function (j) {
      if (j && j.ok && Array.isArray(j.assignments)) {
        var next = {};
        j.assignments.forEach(function (a) {
          if (!a || !a.session) return;
          var sess = String(a.session);
          var key = String(a.name || '').trim() + '|' + normalizeLine(a.line || '기타');
          var ids = parseAssignedField(a.assignedIds);
          if (!ids.length) return;
          if (!next[sess]) next[sess] = {};
          next[sess][key] = ids;
        });
        var local = state.sessionReservations || {};
        Object.keys(local).forEach(function (sess) {
          if (!next[sess]) next[sess] = {};
          Object.keys(local[sess]).forEach(function (k) { if (!next[sess][k]) next[sess][k] = local[sess][k]; });
        });
        state.sessionReservations = next;
        if (!silent) showToast('배정 현황 ' + j.assignments.length + '건을 불러왔습니다');
        return true;
      }
      return false;
    }).catch(function () { return false; });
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
    var src = state.demo ? '샘플 데모' : (state.settings.api && state.remoteLoaded ? ('Google 시트 ' + state.remoteResults.length + '건') : ('이 기기 ' + state.results.length + '건'));
    $('#resultSourceLabel').textContent = src;
    var banner = $('#demoBanner');
    if (state.demo) {
      banner.classList.remove('hidden');
      banner.innerHTML = '샘플 데모 데이터 표시 중';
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
    renderScoreChange(filtered);
    renderWeakness(filtered);
  }
  // ---------- v1.5.0: 개인별 점수 변동 · 약한 부분 분석 ----------
  function buildScoreTrend(results) {
    var byPerson = {};
    (results || []).forEach(function (r) {
      if (!r || !r.name) return;
      var key = String(r.name).trim();
      if (!byPerson[key]) byPerson[key] = { name: key, line: r.line || '기타', list: [] };
      byPerson[key].list.push(r);
    });
    var out = [];
    Object.keys(byPerson).forEach(function (k) {
      var p = byPerson[k];
      p.list.sort(function (a, b) { return String(a.timestamp || '').localeCompare(String(b.timestamp || '')); });
      // 같은 세션(회차)은 마지막 기록만 남긴다
      var seq = [];
      p.list.forEach(function (r) {
        var s = String(r.session || r.month || '');
        var ex = null;
        for (var i = 0; i < seq.length; i++) if (String(seq[i].session || seq[i].month || '') === s) { ex = i; break; }
        if (ex != null) { if (String(r.timestamp || '') >= String(seq[ex].timestamp || '')) seq.push(r); } else seq.push(r);
      });
      // 같은 세션 중복 제거(마지막 유지)
      var seen = {};
      var uniq = [];
      seq.slice().reverse().forEach(function (r) { var s = String(r.session || r.month || ''); if (!seen[s]) { seen[s] = true; uniq.push(r); } });
      uniq.reverse();
      p.list = uniq;
      var last = uniq[uniq.length - 1] || null;
      var prev = uniq[uniq.length - 2] || null;
      p.last = last; p.prev = prev; p.delta = (last && prev) ? ((+last.score) - (+prev.score)) : null;
      out.push(p);
    });
    out.sort(function (a, b) {
      var la = LINES.indexOf(a.line), lb = LINES.indexOf(b.line);
      if (la !== lb) return la - lb;
      return a.name.localeCompare(b.name, 'ko');
    });
    return out;
  }
  function renderScoreChange(filtered) {
    var tbody = $('#scoreChangeTbody'); if (!tbody) return;
    var rows = buildScoreTrend(filtered);
    if (!rows.length) {
      tbody.innerHTML = '<tr class="empty-row"><td colspan="7">표시할 응시 결과가 없습니다.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(function (p) {
      var last = p.last, prev = p.prev;
      var dHtml = '<span class="delta delta-flat">—</span>';
      if (p.delta != null) {
        if (p.delta > 0) dHtml = '<span class="delta delta-up">▲ +' + p.delta + '</span>';
        else if (p.delta < 0) dHtml = '<span class="delta delta-down">▼ ' + p.delta + '</span>';
        else dHtml = '<span class="delta delta-flat">—</span>';
      }
      var recent = p.list.slice(-5);
      var spark = recent.map(function (r) {
        var sc = Math.max(0, Math.min(100, +r.score || 0));
        return '<span class="spark-item" title="' + esc(String(r.session || r.month || '') + ' · ' + r.score + '점') + '">' +
          '<i style="height:' + Math.max(4, Math.round(sc * 0.24)) + 'px"></i><em>' + (+r.score) + '</em></span>';
      }).join('<span class="spark-sep">→</span>');
      return '<tr>' +
        '<td><b>' + esc(p.name) + '</b></td>' +
        '<td><span class="line-tag line-' + esc(p.line || '기타') + '">' + esc(p.line || '기타') + '</span></td>' +
        '<td>' + esc((last && (last.session || last.month)) || '-') + '</td>' +
        '<td><span class="score-pill">' + (last ? (+last.score) + '점' : '-') + '</span></td>' +
        '<td>' + (prev ? (+prev.score) + '점' : '—') + '</td>' +
        '<td>' + dHtml + '</td>' +
        '<td>' + (spark || '—') + '</td>' +
        '</tr>';
    }).join('');
  }
  function buildWeakness(results) {
    var teamMap = {}, persons = {};
    (results || []).forEach(function (r) {
      var det = recordDetail(r);
      if (!det.length) return;
      var key = String(r.name || '').trim(); if (!key) return;
      if (!persons[key]) persons[key] = { name: key, line: r.line || '기타', dayStats: {}, attempted: 0, correct: 0 };
      det.forEach(function (d) {
        var ok = d.correct ? 1 : 0;
        var ln = normalizeLine(r.line || '기타');
        persons[key].attempted++; persons[key].correct += ok;
        var tKey = ln + '|' + d.day;
        var s2 = teamMap[tKey] || (teamMap[tKey] = { line: ln, day: d.day, attempted: 0, correct: 0 });
        s2.attempted++; s2.correct += ok;
        var s1 = persons[key].dayStats[d.day] || (persons[key].dayStats[d.day] = { day: d.day, attempted: 0, correct: 0 });
        s1.attempted++; s1.correct += ok;
      });
    });
    function toTopicRow(s) {
      return { day: s.day, topic: topicNameOf(s.day), label: roundTopicLabel(s.day), attempted: s.attempted, correct: s.correct, rate: s.attempted ? Math.round(s.correct / s.attempted * 100) : 0 };
    }
    function sortWeak(list) {
      return list.slice().sort(function (a, b) {
        if (a.rate !== b.rate) return a.rate - b.rate;
        if (b.attempted !== a.attempted) return b.attempted - a.attempted;
        return a.day - b.day;
      });
    }
    var teamByLine = {};
    Object.keys(teamMap).forEach(function (k) {
      var s = teamMap[k];
      if (!teamByLine[s.line]) teamByLine[s.line] = [];
      teamByLine[s.line].push(toTopicRow(s));
    });
    var teamAll = Object.keys(teamMap).map(function (k) { return teamMap[k]; }).reduce(function (acc, s) {
      acc[s.day] = acc[s.day] || { day: s.day, attempted: 0, correct: 0 };
      acc[s.day].attempted += s.attempted; acc[s.day].correct += s.correct;
      return acc;
    }, {});
    var teamTopics = sortWeak(Object.keys(teamAll).map(function (d) { return toTopicRow(teamAll[d]); }));
    var personRows = Object.keys(persons).map(function (k) {
      var p = persons[k];
      var tops = sortWeak(Object.keys(p.dayStats).map(function (d) { return toTopicRow(p.dayStats[d]); }));
      return { name: p.name, line: p.line, attempted: p.attempted, correct: p.correct, rate: p.attempted ? Math.round(p.correct / p.attempted * 100) : 0, weak: tops.slice(0, 3), all: tops };
    });
    personRows.sort(function (a, b) {
      var la = LINES.indexOf(a.line), lb = LINES.indexOf(b.line);
      if (la !== lb) return la - lb;
      return a.name.localeCompare(b.name, 'ko');
    });
    var teamByLineOut = {};
    Object.keys(teamByLine).forEach(function (ln) { teamByLineOut[ln] = sortWeak(teamByLine[ln]); });
    // v1.6.0: 난이도별 정답률 (쉬움/보통/어려움) — 결과 분석 화면용
    var dMap = {};
    effectiveQuestions().forEach(function (q) { dMap[q.id] = normDifficulty(q.difficulty); });
    var diffStats = { easy: { attempted: 0, correct: 0 }, normal: { attempted: 0, correct: 0 }, hard: { attempted: 0, correct: 0 } };
    (results || []).forEach(function (r) {
      recordDetail(r).forEach(function (d) {
        var df = dMap[d.qid] || 'normal';
        diffStats[df].attempted++; if (d.correct) diffStats[df].correct++;
      });
    });
    return { persons: personRows, teamTopics: teamTopics, teamByLine: teamByLineOut, difficultyStats: diffStats, hasDetail: personRows.length > 0 };
  }
  function renderWeakness(filtered) {
    var w = buildWeakness(filtered);
    var note = $('#weaknessNote');
    var teamEl = $('#teamWeakness');
    var tbody = $('#weaknessTbody');
    if (!tbody) return;
    if (note) note.textContent = w.hasDetail ? ('문항별 정오답이 기록된 ' + w.persons.length + '명 분석') : '문항별 정오답 기록(v1.5.0~)이 있는 응시부터 분석됩니다';
    if (teamEl) {
      if (!w.hasDetail) {
        teamEl.innerHTML = '<div class="hint-box">문항별 정오답이 기록된 응시 결과가 아직 없습니다. v1.5.0부터 응시 결과에 문항별 정오답이 저장됩니다.</div>';
      } else {
        // 라인 필터가 특정 라인이면 그 라인 + 전 라인(전체) 주제를 보여 준다
        var teamList = (state.lineFilter !== '전체' && w.teamByLine[state.lineFilter]) ? w.teamByLine[state.lineFilter] : w.teamTopics;
        var top = teamList.slice(0, 3);
        teamEl.innerHTML = '<div class="weak-team-title">' + esc(state.lineFilter === '전체' ? '팀 전체' : state.lineFilter + ' 라인') + ' 취약 주제 TOP ' + top.length + '</div>' +
          top.map(function (t, i) {
            return '<div class="weak-bar-row">' +
              '<span class="weak-rank">' + (i + 1) + '</span>' +
              '<span class="weak-name">' + esc(t.label) + '</span>' +
              '<span class="weak-bar"><i class="weak-fill' + (t.rate < 60 ? ' low' : (t.rate < 80 ? ' mid' : '')) + '" style="width:' + t.rate + '%"></i></span>' +
              '<span class="weak-rate">' + t.rate + '% <em>(' + t.correct + '/' + t.attempted + ')</em></span>' +
              '</div>';
          }).join('');
      }
    }
    var dsEl = $('#difficultyStats');
    if (dsEl) {
      if (!w.hasDetail) dsEl.innerHTML = '';
      else dsEl.innerHTML = '<div class="weak-team-title">난이도별 정답률 <span class="muted small">쉬움 30% · 보통 50% · 어려움 20%</span></div><div class="diff-stat-row">' +
        DIFFS.map(function (d) {
          var st = w.difficultyStats[d] || { attempted: 0, correct: 0 };
          var rate = st.attempted ? Math.round(st.correct / st.attempted * 100) : 0;
          return '<span class="diff-stat diff-' + d + '"><b>' + esc(difficultyLabel(d)) + '</b> ' + rate + '% <em>(' + st.correct + '/' + st.attempted + ')</em></span>';
        }).join('') + '</div>';
    }
    if (!tbody) return;
    if (!w.hasDetail) {
      tbody.innerHTML = '<tr class="empty-row"><td colspan="5">약한 부분 분석 데이터가 없습니다.</td></tr>';
      return;
    }
    tbody.innerHTML = w.persons.map(function (p) {
      var weakHtml = p.weak.map(function (t) {
        return '<span class="weak-tag' + (t.rate < 60 ? ' low' : (t.rate < 80 ? ' mid' : '')) + '">' + esc(t.label) + ' · ' + t.rate + '% (' + t.correct + '/' + t.attempted + ')</span>';
      }).join(' ');
      return '<tr>' +
        '<td><b>' + esc(p.name) + '</b></td>' +
        '<td><span class="line-tag line-' + esc(p.line || '기타') + '">' + esc(p.line || '기타') + '</span></td>' +
        '<td class="weak-cell">' + weakHtml + '</td>' +
        '<td>' + p.rate + '% <span class="muted small">(' + p.correct + '/' + p.attempted + ')</span></td>' +
        '<td>' + p.attempted + '문항</td>' +
        '</tr>';
    }).join('');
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
    var header = ['날짜', '월', '이름', '라인', '출제범위', '문항수', '정답수', '점수', '배정세트', '세션', '시험유형'];
    var lines = [header.map(csvEscape).join(',')];
    rows.forEach(function (r) {
      lines.push([fmtDateTimeFull(r.timestamp), r.month || '', r.name, r.line || '기타', rangeLabel(r.days), r.count, r.correct, r.score, r.set || '', r.session || '', r.examType ? examTypeShort(r.examType) : ''].map(csvEscape).join(','));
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
    // 회차별 점수 변화(▲ 상승 · ▼ 하락 · — 유지)를 골고루 보여 주는 데모용 증감 패턴(10점 단위)
    var deltas = [
      [10, -10],
      [10, 10],
      [20, 0],
      [-10, 10],
      [0, 20],
      [10, -20],
      [10, 10],
      [-10, 10],
      [20, -10],
      [10, 0]
    ];
    var months = [
      { m: '2027-01', base: 60, days: [1, 2, 3, 4, 5], session: '2027-01', examType: 'monthly' },
      { m: '2027-02', base: 72, days: [1, 2, 3, 4, 5, 6], session: '2027-02', examType: 'monthly' },
      { m: '2027-03', base: 82, days: [1, 2, 3, 4, 5, 6, 7], session: '2027-03', examType: 'monthly' }
    ];
    var bank = effectiveQuestions();
    var out = [];
    var prevScoreByPerson = {};
    months.forEach(function (mo, mi) {
      people.forEach(function (p, pi) {
        var jitter = ((pi * 7 + mi * 5) % 5 - 2) * 4;
        var raw;
        if (mi === 0) raw = mo.base + offsets[pi] + jitter;
        else raw = (prevScoreByPerson[pi] != null ? prevScoreByPerson[pi] : mo.base) + (deltas[pi] ? deltas[pi][mi - 1] : 10);
        var correctTarget = Math.max(2, Math.min(10, Math.round(raw / 10)));
        var score = correctTarget * 10;
        prevScoreByPerson[pi] = score;
        var day = 10 + ((pi * 3 + mi * 5) % 14);
        var hh = 8 + (pi % 8);
        var mm = (pi * 7 + mi * 11) % 60;
        var ts = mo.m + '-' + pad2(day) + 'T' + pad2(hh) + ':' + pad2(mm) + ':00+09:00';
        var pool = bank.filter(function (q) { return q.active && mo.days.indexOf(q.day) >= 0 && isScopeEligibleForLine(q.scope, p.line); });
        var picked = seededShuffle(pool, hashStr('demo|' + mi + '|' + pi)).slice(0, 10);
        var weakDay = (pi % 6) + 1;
        picked.sort(function (a, b) { return (a.day === weakDay ? -1 : 0) - (b.day === weakDay ? -1 : 0); });
        var wrong = 10 - correctTarget;
        var detail = picked.map(function (q, qi) {
          var ok = qi >= wrong;
          return { qid: q.id, day: q.day, chosen: ok ? q.answerIndex : ((q.answerIndex + 1 + (qi % 3)) % 4), correct: ok };
        });
        out.push({
          id: 'demo-' + mi + '-' + pi, timestamp: new Date(ts).toISOString(), month: mo.m,
          name: p.name, line: p.line, days: mo.days.slice(), count: 10, correct: correctTarget, score: score,
          set: 'S' + pad2((pi % 10) + 1), session: mo.session, examType: mo.examType,
          assignedIds: detail.map(function (d) { return d.qid; }), detail: detail, source: 'demo'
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
    var examTypeSel = $('#setExamType');
    if (examTypeSel) examTypeSel.addEventListener('change', function () {
      state.settings.examType = normExamType(examTypeSel.value);
      applySettingsToQuizCfg();
      syncQuizScope();
      saveStore();
      renderAdminSettingsValues();
      renderQuiz();
      pushConfigToast('시험 유형: ' + examTypeLabel(resolveExamPlan().type));
    });
    var ratioInput = $('#setRatioNew');
    if (ratioInput) ratioInput.addEventListener('change', function () {
      state.settings.ratioNew = clampInt(ratioInput.value, 0, 100, 70);
      ratioInput.value = state.settings.ratioNew;
      saveStore();
      renderAdminSettingsValues();
      renderQuiz();
      pushConfigToast('신규 범위 비중을 ' + state.settings.ratioNew + '%로 저장했습니다');
    });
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
    var qbsfEl = $('#qbankScopeFilter');
    if (qbsfEl) qbsfEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-qbsf]'); if (!b) return;
      state.qbankScopeFilter = b.dataset.qbsf === 'all' ? '전체' : b.dataset.qbsf;
      renderQbank();
    });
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
      if (c.examType !== undefined && c.examType !== null && c.examType !== '') {
        var setp = normExamType(c.examType);
        if (s.examType !== setp) { s.examType = setp; sChanged = true; }
      }
      if (c.ratioNew !== undefined && c.ratioNew !== null && c.ratioNew !== '') {
        var srnew = clampInt(c.ratioNew, 0, 100, 70);
        if (s.ratioNew !== srnew) { s.ratioNew = srnew; sChanged = true; }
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
    bindPillIndicatorSync();
    loadStore();
    initTeam4AdminSync();     // v1.5.2: 관리자 상태는 TEAM 4 옵션(postMessage) 전용 · 기본 false
    applySettingsToQuizCfg();
    resetQuizState();
    parseURLParams();
    if (state.tab === 'admin' && !state.adminUnlocked) { state.adminRequested = true; state.tab = 'study'; }
    syncQuizScope();
    state.sampleResults = makeSampleResults();
    if (META.version) $('#footVersion').textContent = 'v' + META.version + ' · ' + (META.built || '');
    bindEvents();
    renderAll();
    try { var _o = eduVisibleTabs(); var _i = _o.indexOf(state.tab); _lastTabPos = _i >= 0 ? _i : 0; } catch (e) { _lastTabPos = 0; }

    if (state.focusDay) {
      setTimeout(function () {
        var el = document.querySelector('.day-card[data-day="' + state.focusDay + '"]');
        if (el) el.scrollIntoView({ block: 'start' });
      }, 150);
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
    applyTeam4Admin: applyTeam4Admin, TEAM4_ORIGIN: TEAM4_ORIGIN, effectiveQuestions: effectiveQuestions, normDayList: normDayList,
    getPublicStudyDays: getPublicStudyDays, fetchSharedConfig: fetchSharedConfig, cancelQuizRun: cancelQuizRun,
    // v1.4.1 자동 오픈 스케줄 (단위 테스트용)
    kstMonthMondays: kstMonthMondays, weekRole: weekRole, eduOpenMondaysUntil: eduOpenMondaysUntil,
    computeAutoStudyDays: computeAutoStudyDays, nextEduOpen: nextEduOpen, examPeriodOfMonth: examPeriodOfMonth,
    fmtExamPeriod: fmtExamPeriod, getAutoQuizInfo: getAutoQuizInfo, getAutoExamDays: getAutoExamDays,
    getQuizAvailability: getQuizAvailability, syncQuizScope: syncQuizScope, monthScheduleItems: monthScheduleItems,
    kstMs: kstMs, fmtKstDateTime: fmtKstDateTime, isAutoStudyMode: isAutoStudyMode, isAutoQuizMode: isAutoQuizMode,
    // v1.5.0 시험 유형·누적 출제·비중복 배정·역할 범위·약점 분석 (단위/시뮬레이션 테스트용)
    MAX_DAY: MAX_DAY, ROADMAP: ROADMAP, SCOPES: SCOPES, TOPIC_BY_DAY: TOPIC_BY_DAY,
    normExamType: normExamType, examTypeForMonth: examTypeForMonth, examTypeLabel: examTypeLabel, examTypeShort: examTypeShort,
    getExamMonthKey: getExamMonthKey, getCumulativeExamDays: getCumulativeExamDays, getNewDaysForExamMonth: getNewDaysForExamMonth,
    resolveExamPlan: resolveExamPlan, countPoolByPlan: countPoolByPlan, getPlanShortfall: getPlanShortfall,
    // v1.6.0 난이도 배정 (단위/시뮬레이션 테스트용)
    normDifficulty: normDifficulty, difficultyLabel: difficultyLabel, difficultyForCount: difficultyForCount,
    assignExamRemote: assignExamRemote, fetchRemoteAssignments: fetchRemoteAssignments, buildUsageMap: buildUsageMap, priorAnsweredIds: priorAnsweredIds,
    interleaveByDay: interleaveByDay, assignFromPool: assignFromPool, questionsByIds: questionsByIds, presentQuestionsForIds: presentQuestionsForIds,
    recordDetail: recordDetail, recordAssignedIds: recordAssignedIds, collectSessionAssignments: collectSessionAssignments,
    toSheetRecord: toSheetRecord, fromSheetRecord: fromSheetRecord,
    normScope: normScope, scopeLabel: scopeLabel, scopeShort: scopeShort, isScopeEligibleForLine: isScopeEligibleForLine, lineScopeSummary: lineScopeSummary, remainingExamineesForSession: remainingExamineesForSession,
    roadmapByRound: roadmapByRound, roadmapOpenMs: roadmapOpenMs, roadmapOpenedRounds: roadmapOpenedRounds, roadmapSummary: roadmapSummary, renderRoadmap: renderRoadmap,
    buildScoreTrend: buildScoreTrend, buildWeakness: buildWeakness, renderResults: renderResults,
    startQuiz: startQuiz, submitQuiz: submitQuiz, renderQuizIntro: renderQuizIntro
  };
})();
