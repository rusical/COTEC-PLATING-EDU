/**
 * 생산4팀 도금교육 (TEAM 4 EDU) — Google Apps Script 백엔드 (무료) · v1.5
 *
 * 사용 시트 탭(자동 생성)
 *  - 응시결과 : timestamp, month, name, line, days, count, correct, score, set, session, id,
 *               examType(시험 유형), assignedIds(배정 문항 ID, 쉼표 구분), detail(문항별 정오답 JSON)
 *  - 응시배정 : session, name, line, assignedIds, newCount, oldCount, shortfall, examType, timestamp  (v1.5 중복 없는 배정 잠금)
 *  - 응시자명단 : name, line, updatedAt
 *  - 설정 : key, value (days, count, seats, session, preventRetake, studyDays, customQuestions, editedQuestions, disabledQuestionIds,
 *           quizOpen, quizOpenAt, quizCloseAt, autoStudySchedule, autoStudyStart, studyManualOverride,
 *           autoQuizSchedule, quizDurationDays, quizManualOverride, examType, ratioNew, updatedAt)
 *
 * 지원 API
 *  GET  ?action=ping[&callback=fn]                 연결 확인
 *  GET  ?action=list[&callback=fn]                 전체 응시 결과
 *  GET  ?action=roster[&callback=fn]               응시자 명단
 *  GET  ?action=config[&callback=fn]               공유 출제 설정
 *  POST {action:'assign', session, name, line, examType, count, newQuota, oldQuota, newIds:[...], oldIds:[...]}
 *       → LockService 잠금 안에서 같은 회차(session)의 다른 응시자 배정을 제외하고 응시자별 비중복 문항 ID를 배정·기록
 *  POST {action:'submit', record:{...}}            응시 결과 저장 (examType·assignedIds·detail 포함, 같은 회차 중복 검사 결과 overlap 반환)
 *  POST {action:'saveRoster', roster:[{name,line}]} 응시자 명단 저장 (전체 교체)
 *  POST {action:'saveConfig', config:{...}}        출제 설정 저장
 *
 * v1.4 하위 호환: 새 컬럼(examType·assignedIds·detail)이 없는 기존 응시결과 행은 빈 값으로 읽습니다.
 *                 구 v1.4 웹앱은 assign 액션을 호출하지 않고, 새 프런트엔드는 구 v1.4 배포에서 assign 실패 시 로컬 배정으로 폴백합니다.
 *
 * 배포: 배포 → 새 배포 → 웹 앱 / 실행 계정: 나 / 액세스: 모든 사용자 → URL 복사 → 앱 관리자 탭에 붙여넣기
 *       (기존 배포 URL 유지: 배포 → 배포 관리 → 수정(연필) → 버전: 새 버전 → 배포)
 */

var SHEET_RESULTS = '응시결과';
var SHEET_ASSIGN = '응시배정';
var SHEET_ROSTER = '응시자명단';
var SHEET_CONFIG = '설정';
var RESULTS_HEADERS = ['timestamp', 'month', 'name', 'line', 'days', 'count', 'correct', 'score', 'set', 'session', 'id', 'examType', 'assignedIds', 'detail'];
var ASSIGN_HEADERS = ['session', 'name', 'line', 'assignedIds', 'newCount', 'oldCount', 'shortfall', 'examType', 'timestamp'];
var ROSTER_HEADERS = ['name', 'line', 'updatedAt'];
var CODE_VERSION = '1.5';

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet_(name, headers) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e3f3f0');
    sh.setFrozenRows(1);
    try { sh.autoResizeColumns(1, headers.length); } catch (e) {}
  } else if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
  } else {
    // v1.4 → v1.5: 기존 시트에 없던 뒤쪽 컬럼 헤더를 보충합니다 (기존 데이터는 그대로)
    try {
      var cur = sh.getRange(1, 1, 1, headers.length).getValues()[0] || [];
      var need = false;
      for (var i = 0; i < headers.length; i++) if (String(cur[i] || '').trim() === '' && headers[i]) need = true;
      if (need) {
        sh.getRange(1, 1, 1, headers.length).setValues([headers]);
        sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e3f3f0');
      }
    } catch (e2) {}
  }
  return sh;
}

function ensureAll_() {
  ensureSheet_(SHEET_RESULTS, RESULTS_HEADERS);
  ensureSheet_(SHEET_ASSIGN, ASSIGN_HEADERS);
  ensureSheet_(SHEET_ROSTER, ROSTER_HEADERS);
  ensureSheet_(SHEET_CONFIG, ['key', 'value']);
}

/** 시트에 직접 실행해도 되는 초기화 함수 (선택) */
function initSheet() {
  ensureAll_();
  return '초기화 완료: ' + SHEET_RESULTS + ', ' + SHEET_ASSIGN + ', ' + SHEET_ROSTER + ', ' + SHEET_CONFIG;
}

/** 응시자 명단 초기화가 필요할 때만 사용 */
function initRoster() {
  return ensureSheet_(SHEET_ROSTER, ROSTER_HEADERS).getName();
}

function toISO_(v) {
  if (v instanceof Date) return v.toISOString();
  return v == null ? '' : String(v);
}

function respond_(data, callback) {
  var json = JSON.stringify(data);
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json)
    .setMimeType(ContentService.MimeType.JSON);
}

function hashStr_(s) {
  var h = 2166136261 >>> 0;
  s = String(s == null ? '' : s);
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
  return h >>> 0;
}

function parseIdList_(v) {
  if (v == null) return [];
  if (Object.prototype.toString.call(v) === '[object Array]') return v.map(function (x) { return String(x); });
  var s = String(v).trim();
  if (!s) return [];
  return s.split(',').map(function (x) { return String(x).trim(); }).filter(function (x) { return !!x; });
}

function getResults_() {
  var sh = ensureSheet_(SHEET_RESULTS, RESULTS_HEADERS);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, RESULTS_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (!r[2]) continue; // 이름 없는 행 건너뜀
    out.push({
      timestamp: toISO_(r[0]), month: String(r[1] || ''), name: String(r[2] || ''), line: String(r[3] || '기타'),
      days: String(r[4] || ''), count: Number(r[5]) || 0, correct: Number(r[6]) || 0, score: Number(r[7]) || 0,
      set: String(r[8] || ''), session: String(r[9] || ''), id: String(r[10] || ''),
      examType: String(r[11] || ''), assignedIds: String(r[12] || ''), detail: String(r[13] || '')
    });
  }
  return out;
}

function getAssignments_() {
  var sh = ensureSheet_(SHEET_ASSIGN, ASSIGN_HEADERS);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, ASSIGN_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (!r[1] && !r[0]) continue;
    out.push({
      session: String(r[0] || ''), name: String(r[1] || ''), line: String(r[2] || '기타'),
      assignedIds: String(r[3] || ''), newCount: Number(r[4]) || 0, oldCount: Number(r[5]) || 0,
      shortfall: Number(r[6]) || 0, examType: String(r[7] || ''), timestamp: toISO_(r[8])
    });
  }
  return out;
}

function getRoster_() {
  var sh = ensureSheet_(SHEET_ROSTER, ROSTER_HEADERS);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, Math.min(last - 1, 1000), 2).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var name = String(values[i][0] || '').trim();
    if (!name) continue;
    out.push({ name: name, line: String(values[i][1] || '기타').trim() || '기타' });
  }
  return out;
}

function getConfig_() {
  var sh = ensureSheet_(SHEET_CONFIG, ['key', 'value']);
  var last = sh.getLastRow();
  var cfg = {};
  if (last < 2) return cfg;
  var values = sh.getRange(2, 1, last - 1, 2).getValues();
  for (var i = 0; i < values.length; i++) {
    var k = String(values[i][0] || '').trim();
    if (!k) continue;
    cfg[k] = String(values[i][1] == null ? '' : values[i][1]);
  }
  return cfg;
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  var action = String(p.action || 'ping');
  var callback = p.callback || null;
  var out;
  try {
    ensureAll_();
    if (action === 'ping') {
      out = { ok: true, app: 'COTEC_PLATING_EDU', version: CODE_VERSION, rows: getResults_().length, roster: getRoster_().length, time: new Date().toISOString() };
    } else if (action === 'list') {
      out = { ok: true, results: getResults_() };
    } else if (action === 'roster') {
      out = { ok: true, roster: getRoster_() };
    } else if (action === 'assignments') {
      out = { ok: true, assignments: getAssignments_() };
    } else if (action === 'config') {
      var c = getConfig_();
      ['days', 'studyDays', 'customQuestions', 'editedQuestions', 'disabledQuestionIds'].forEach(function (k) {
        if (c[k] != null && c[k] !== '') { try { c[k] = JSON.parse(c[k]); } catch (err) {} }
      });
      ['count', 'seats', 'quizDurationDays', 'ratioNew'].forEach(function (k) { if (c[k] != null && c[k] !== '') c[k] = Number(c[k]) || undefined; });
      ['quizOpen', 'preventRetake', 'autoStudySchedule', 'autoQuizSchedule', 'studyManualOverride', 'quizManualOverride'].forEach(function (k) {
        if (c[k] != null && c[k] !== '') c[k] = (c[k] === true || String(c[k]).toLowerCase() === 'true');
      });
      ['quizOpenAt', 'quizCloseAt', 'autoStudyStart', 'examType'].forEach(function (k) {
        if (c[k] == null) c[k] = '';
        else c[k] = String(c[k]).trim();
      });
      out = { ok: true, config: c };
    } else {
      out = { ok: false, error: 'unknown action: ' + action };
    }
  } catch (err) {
    out = { ok: false, error: String(err) };
  }
  return respond_(out, callback);
}

/**
 * v1.5 응시자별 비중복 배정 (LockService 직렬화)
 *  - 클라이언트가 그 응시자의 라인(역할) 출제 범위로 걸러낸 newIds(신규 범위) / oldIds(기존 누적 범위)를 넘겨준다.
 *  - 같은 session의 응시배정 + 응시결과에 이미 배정된 문항은 절대 다시 쓰지 않는다.
 *  - 같은 session+name+line 이 이미 배정을 받았으면 그 배정을 그대로 돌려준다(멱등).
 *  - 신규/기존 한쪽이 부족하면 다른 쪽에서 충원하고, 그래도 모자라면 shortfall을 그대로 알려 준다(조용한 중복 금지).
 */
function assign_(body) {
  var session = String(body.session || '').trim();
  var name = String(body.name || '').trim();
  var line = String(body.line || '기타').trim() || '기타';
  if (!session || !name) return { ok: false, error: 'session and name are required' };
  var count = Math.max(1, Number(body.count) || 0);
  var wantN = Math.max(0, Number(body.newQuota) || 0);
  var wantO = Math.max(0, Number(body.oldQuota) || 0);
  if (wantN + wantO < count) wantN = count - wantO;
  var newIds = parseIdList_(body.newIds);
  var oldIds = parseIdList_(body.oldIds);

  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    try { lock.waitLock(20000); locked = true; } catch (eLock) { return { ok: false, error: 'busy (lock timeout)' }; }

    var shA = ensureSheet_(SHEET_ASSIGN, ASSIGN_HEADERS);
    var assigns = getAssignments_();
    var results = getResults_();

    // 1) 같은 사람의 기존 배정이 있으면 그대로 반환 (재시작 멱등)
    for (var i = 0; i < assigns.length; i++) {
      var a = assigns[i];
      if (a.session === session && String(a.name).trim() === name && String(a.line) === line) {
        var prevIds = parseIdList_(a.assignedIds);
        if (prevIds.length) {
          return { ok: true, assignedIds: prevIds, newCount: a.newCount, oldCount: a.oldCount, shortfall: a.shortfall, resumed: true, session: session };
        }
      }
    }

    // 2) 같은 회차의 다른 응시자에게 이미 배정된 문항(배정표 + 응시결과) 수집
    var used = {};
    function addUsed(ids) { for (var k = 0; k < ids.length; k++) if (ids[k]) used[ids[k]] = true; }
    for (var j = 0; j < assigns.length; j++) {
      var as = assigns[j];
      if (as.session !== session) continue;
      if (String(as.name).trim() === name && String(as.line) === line) continue; // 본인 것 제외
      addUsed(parseIdList_(as.assignedIds));
    }
    for (var r = 0; r < results.length; r++) {
      var rec = results[r];
      if (rec.session !== session) continue;
      if (String(rec.name).trim() === name && String(rec.line) === line) continue;
      addUsed(parseIdList_(rec.assignedIds));
      // assignedIds가 없던 구버전 행은 id가 d{day}q{n} 형식인 문항 ID를 복원할 수 없으므로 건너뜀
    }

    // 2b) v1.5 공정 배분: 남은 인원이 나눠 쓸 신규 문항이 목표 비율보다 적으면 1인당 공평한 몫으로 상한을 낮추고,
    //     그 부족분은 기존 누적에서 채운다 (신규를 앞사람이 독식하지 않도록)
    var remPeople = Math.max(0, Number(body.remainingPeople) || 0);
    var targetNew = wantN;
    if (remPeople > 0) {
      var unusedNew = 0;
      for (var u = 0; u < newIds.length; u++) if (newIds[u] && !used[newIds[u]]) unusedNew++;
      var fairN = Math.floor(unusedNew / remPeople);
      if (fairN < targetNew) targetNew = fairN;
    }
    var targetOld = Math.max(wantO, count - targetNew);

    // 3) 결정적 선택: 사람마다 시작 위치를 달리해 candidate 배열을 한 바퀴 돌며 미사용 문항을 고른다
    function pick(cands, want) {
      var out = [];
      var n = cands.length;
      if (!n || want <= 0) return out;
      var start = hashStr_(session + '|' + name + '|' + line + '|' + want) % n;
      for (var t = 0; t < n && out.length < want; t++) {
        var id = cands[(start + t) % n];
        if (!id || used[id]) continue;
        out.push(id);
      }
      return out;
    }
    var chosenN = pick(newIds, targetNew);
    var chosenO = pick(oldIds, targetOld);
    var deficit = count - chosenN.length - chosenO.length;
    if (deficit > 0) {
      var remO = oldIds.filter(function (id) { return !used[id] && chosenO.indexOf(id) < 0; });
      var tO = pick(remO, deficit);
      chosenO = chosenO.concat(tO); deficit -= tO.length;
      var remN = newIds.filter(function (id) { return !used[id] && chosenN.indexOf(id) < 0; });
      var tN = pick(remN, deficit);
      chosenN = chosenN.concat(tN); deficit -= tN.length;
    }
    var all = chosenN.concat(chosenO);
    var shortfall = Math.max(0, count - all.length);

    // 4) 배정표에 기록 (기존 빈 줄 재사용 또는 appendRow)
    var row = [session, name, line, all.join(','), chosenN.length, chosenO.length, shortfall, String(body.examType || ''), new Date().toISOString()];
    var last = shA.getLastRow();
    var replaced = false;
    if (last >= 2) {
      var keys = shA.getRange(2, 1, last - 1, 3).getValues();
      for (var q = 0; q < keys.length; q++) {
        if (String(keys[q][0]) === session && String(keys[q][1]).trim() === name && String(keys[q][2]) === line) {
          shA.getRange(2 + q, 1, 1, ASSIGN_HEADERS.length).setValues([row]);
          replaced = true; break;
        }
      }
    }
    if (!replaced) shA.appendRow(row);

    return { ok: true, assignedIds: all, newCount: chosenN.length, oldCount: chosenO.length, shortfall: shortfall, needed: count, session: session };
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (eRel) {} }
  }
}

function doPost(e) {
  var out;
  try {
    ensureAll_();
    var body = {};
    if (e && e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents); } catch (err) { body = {}; }
    }
    var action = String(body.action || 'submit');

    if (action === 'assign') {
      out = assign_(body);
    } else if (action === 'submit') {
      var rec = body.record || body;
      var name = String(rec.name || '').trim();
      if (!name) { out = { ok: false, error: 'name is required' }; return respond_(out, null); }
      var sh = ensureSheet_(SHEET_RESULTS, RESULTS_HEADERS);
      // 같은 id가 이미 있으면 중복 저장 방지
      var id = String(rec.id || '');
      var existing = getResults_();
      if (id && existing.length) {
        for (var i = 0; i < existing.length; i++) {
          if (String(existing[i].id) === id) { out = { ok: true, saved: false, duplicate: true, id: id }; return respond_(out, null); }
        }
      }
      var ts = rec.timestamp ? new Date(rec.timestamp) : new Date();
      if (isNaN(ts.getTime())) ts = new Date();
      var month = String(rec.month || Utilities.formatDate(ts, 'Asia/Seoul', 'yyyy-MM'));
      var session = String(rec.session || '');
      var assignedIds = parseIdList_(rec.assignedIds);
      // 같은 회차 다른 응시자와의 문항 중복 검사(참고용 경고 — 배정 단계에서 이미 차단)
      var overlap = [];
      if (session && assignedIds.length) {
        var mine = {};
        for (var m = 0; m < assignedIds.length; m++) mine[assignedIds[m]] = true;
        var lineNorm = String(rec.line || '기타');
        for (var x = 0; x < existing.length; x++) {
          var ex = existing[x];
          if (ex.session !== session) continue;
          if (String(ex.name).trim() === name && String(ex.line) === lineNorm) continue;
          var exIds = parseIdList_(ex.assignedIds);
          for (var y = 0; y < exIds.length; y++) if (mine[exIds[y]] && overlap.indexOf(exIds[y]) < 0) overlap.push(exIds[y]);
        }
      }
      var detailStr = '';
      if (rec.detail != null && rec.detail !== '') {
        detailStr = (typeof rec.detail === 'string') ? rec.detail : JSON.stringify(rec.detail);
      }
      sh.appendRow([
        Utilities.formatDate(ts, 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ssXXX"),
        month, name, String(rec.line || '기타'), String(rec.days || ''), Number(rec.count) || 0,
        Number(rec.correct) || 0, Number(rec.score) || 0, String(rec.set || ''), session, id,
        String(rec.examType || ''), assignedIds.join(','), detailStr
      ]);
      out = { ok: true, saved: true, id: id, overlap: overlap, time: new Date().toISOString() };
    } else if (action === 'saveRoster') {
      var roster = Array.isArray(body.roster) ? body.roster : [];
      var rsh = ensureSheet_(SHEET_ROSTER, ROSTER_HEADERS);
      var last = rsh.getLastRow();
      if (last >= 2) rsh.getRange(2, 1, last - 1, 3).clearContent();
      var rows = [];
      var now = new Date().toISOString();
      roster.forEach(function (r) {
        var nm = String((r && r.name) || '').trim();
        if (!nm) return;
        rows.push([nm, String((r && r.line) || '기타').trim() || '기타', now]);
      });
      if (rows.length) rsh.getRange(2, 1, rows.length, 3).setValues(rows);
      out = { ok: true, saved: rows.length };
    } else if (action === 'saveConfig') {
      var cfg = body.config || {};
      var csh = ensureSheet_(SHEET_CONFIG, ['key', 'value']);
      var clast = csh.getLastRow();
      if (clast >= 2) csh.getRange(2, 1, clast - 1, 2).clearContent();
      var keys = ['days', 'count', 'seats', 'session', 'preventRetake', 'studyDays', 'customQuestions', 'editedQuestions', 'disabledQuestionIds',
        'quizOpen', 'quizOpenAt', 'quizCloseAt', 'autoStudySchedule', 'autoStudyStart', 'studyManualOverride',
        'autoQuizSchedule', 'quizDurationDays', 'quizManualOverride', 'examType', 'ratioNew', 'updatedAt'];
      var boolKeys = ['quizOpen', 'preventRetake', 'autoStudySchedule', 'autoQuizSchedule', 'studyManualOverride', 'quizManualOverride'];
      var strKeys = ['quizOpenAt', 'quizCloseAt', 'autoStudyStart', 'examType'];
      var crows = [];
      keys.forEach(function (k) {
        if (k === 'updatedAt') { crows.push([k, new Date().toISOString()]); return; }
        if (cfg[k] === undefined || cfg[k] === null) return;
        if (boolKeys.indexOf(k) >= 0) { crows.push([k, (cfg[k] === true || String(cfg[k]).toLowerCase() === 'true') ? 'true' : 'false']); return; }
        if (strKeys.indexOf(k) >= 0) { crows.push([k, String(cfg[k] == null ? '' : cfg[k]).trim()]); return; }
        crows.push([k, typeof cfg[k] === 'object' ? JSON.stringify(cfg[k]) : String(cfg[k])]);
      });
      if (crows.length) csh.getRange(2, 1, crows.length, 2).setValues(crows);
      out = { ok: true, saved: crows.length };
    } else {
      out = { ok: false, error: 'unknown action: ' + action };
    }
  } catch (err) {
    out = { ok: false, error: String(err) };
  }
  return respond_(out, null);
}
