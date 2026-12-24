/**
 * 생산4팀 도금교육 — Google Apps Script 백엔드 (무료) · v1.4
 *
 * 사용 시트 탭(자동 생성)
 *  - 응시결과 : timestamp, month, name, line, days, count, correct, score, set, session, id
 *  - 응시자명단 : name, line, updatedAt
 *  - 설정 : key, value (days, count, seats, session, preventRetake, studyDays, customQuestions, editedQuestions, disabledQuestionIds, quizOpen, quizOpenAt, quizCloseAt, autoStudySchedule, autoStudyStart, studyManualOverride, autoQuizSchedule, quizDurationDays, quizManualOverride, updatedAt)
 *
 * 지원 API
 *  GET  ?action=ping[&callback=fn]                 연결 확인
 *  GET  ?action=list[&callback=fn]                 전체 응시 결과
 *  GET  ?action=roster[&callback=fn]               응시자 명단
 *  GET  ?action=config[&callback=fn]               공유 출제 설정
 *  POST {action:'submit', record:{...}}            응시 결과 저장
 *  POST {action:'saveRoster', roster:[{name,line}]} 응시자 명단 저장 (전체 교체)
 *  POST {action:'saveConfig', config:{...}}        출제 설정 저장
 *
 * 배포: 배포 → 새 배포 → 웹 앱 / 실행 계정: 나 / 액세스: 모든 사용자 → URL 복사 → 앱 관리자 탭에 붙여넣기
 */

var SHEET_RESULTS = '응시결과';
var SHEET_ROSTER = '응시자명단';
var SHEET_CONFIG = '설정';
var RESULTS_HEADERS = ['timestamp', 'month', 'name', 'line', 'days', 'count', 'correct', 'score', 'set', 'session', 'id'];
var ROSTER_HEADERS = ['name', 'line', 'updatedAt'];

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
  }
  return sh;
}

function ensureAll_() {
  ensureSheet_(SHEET_RESULTS, RESULTS_HEADERS);
  ensureSheet_(SHEET_ROSTER, ROSTER_HEADERS);
  ensureSheet_(SHEET_CONFIG, ['key', 'value']);
}

/** 시트에 직접 실행해도 되는 초기화 함수 (선택) */
function initSheet() {
  ensureAll_();
  return '초기화 완료: ' + SHEET_RESULTS + ', ' + SHEET_ROSTER + ', ' + SHEET_CONFIG;
}

/** 응시자 명단 초기화가 필요할 때만 사용 (시트 '응시자명단'에 1행만 있을 때 아무것도 안 함) */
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
      set: String(r[8] || ''), session: String(r[9] || ''), id: String(r[10] || '')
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
      out = { ok: true, app: 'COTEC_PLATING_EDU', version: '1.4', rows: getResults_().length, roster: getRoster_().length, time: new Date().toISOString() };
    } else if (action === 'list') {
      out = { ok: true, results: getResults_() };
    } else if (action === 'roster') {
      out = { ok: true, roster: getRoster_() };
    } else if (action === 'config') {
      var c = getConfig_();
      // 배열/객체로 저장된 설정값은 JSON으로 되돌려 응답합니다.
      ['days', 'studyDays', 'customQuestions', 'editedQuestions', 'disabledQuestionIds'].forEach(function (k) {
        if (c[k] != null && c[k] !== '') { try { c[k] = JSON.parse(c[k]); } catch (err) {} }
      });
      ['count', 'seats', 'quizDurationDays'].forEach(function (k) { if (c[k] != null && c[k] !== '') c[k] = Number(c[k]) || undefined; });
      ['quizOpen', 'preventRetake', 'autoStudySchedule', 'autoQuizSchedule', 'studyManualOverride', 'quizManualOverride'].forEach(function (k) {
        if (c[k] != null && c[k] !== '') c[k] = (c[k] === true || String(c[k]).toLowerCase() === 'true');
      });
      ['quizOpenAt', 'quizCloseAt', 'autoStudyStart'].forEach(function (k) {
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

function doPost(e) {
  var out;
  try {
    ensureAll_();
    var body = {};
    if (e && e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents); } catch (err) { body = {}; }
    }
    var action = String(body.action || 'submit');

    if (action === 'submit') {
      var rec = body.record || body;
      var name = String(rec.name || '').trim();
      if (!name) { out = { ok: false, error: 'name is required' }; return respond_(out, null); }
      var sh = ensureSheet_(SHEET_RESULTS, RESULTS_HEADERS);
      // 같은 id가 이미 있으면 중복 저장 방지
      var id = String(rec.id || '');
      if (id && sh.getLastRow() >= 2) {
        var ids = sh.getRange(2, 11, sh.getLastRow() - 1, 1).getValues();
        for (var i = 0; i < ids.length; i++) {
          if (String(ids[i][0]) === id) { out = { ok: true, saved: false, duplicate: true, id: id }; return respond_(out, null); }
        }
      }
      var ts = rec.timestamp ? new Date(rec.timestamp) : new Date();
      if (isNaN(ts.getTime())) ts = new Date();
      var month = String(rec.month || Utilities.formatDate(ts, 'Asia/Seoul', 'yyyy-MM'));
      sh.appendRow([
        Utilities.formatDate(ts, 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ssXXX"),
        month, name, String(rec.line || '기타'), String(rec.days || ''), Number(rec.count) || 0,
        Number(rec.correct) || 0, Number(rec.score) || 0, String(rec.set || ''), String(rec.session || ''), id
      ]);
      out = { ok: true, saved: true, id: id, time: new Date().toISOString() };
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
      var keys = ['days', 'count', 'seats', 'session', 'preventRetake', 'studyDays', 'customQuestions', 'editedQuestions', 'disabledQuestionIds', 'quizOpen', 'quizOpenAt', 'quizCloseAt', 'autoStudySchedule', 'autoStudyStart', 'studyManualOverride', 'autoQuizSchedule', 'quizDurationDays', 'quizManualOverride', 'updatedAt'];
      var crows = [];
      keys.forEach(function (k) {
        if (k === 'updatedAt') { crows.push([k, new Date().toISOString()]); return; }
        if (cfg[k] === undefined || cfg[k] === null) return;
        if (k === 'quizOpen' || k === 'preventRetake' || k === 'autoStudySchedule' || k === 'autoQuizSchedule' || k === 'studyManualOverride' || k === 'quizManualOverride') { crows.push([k, (cfg[k] === true || String(cfg[k]).toLowerCase() === 'true') ? 'true' : 'false']); return; }
        if (k === 'quizOpenAt' || k === 'quizCloseAt' || k === 'autoStudyStart') { crows.push([k, String(cfg[k] == null ? '' : cfg[k]).trim()]); return; }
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
