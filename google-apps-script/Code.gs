/**
 * Reflect_Codex: Google Sheets Web App API.
 * Bind this script to a spreadsheet and set ADMIN_PIN in Script Properties.
 * All request and response field names follow the sheet column names.
 */

var RC_VERSION_ = '1.0.0';
var RC_HEADERS_ = {
  Templates: ['template_id', 'title', 'form_type', 'goal', 'prompt_text', 'fields_json'],
  Sessions: ['session_id', 'template_id', 'lesson_name', 'lesson_stage', 'goal', 'is_anonymous', 'timer_minutes', 'status', 'created_at', 'custom_prompt_text', 'custom_fields_json', 'deadline_at', 'paused_remaining_seconds'],
  Participants: ['participant_id', 'session_id', 'display_name', 'status', 'joined_at'],
  Responses: ['response_id', 'session_id', 'participant_id', 'display_name', 'answers_json', 'submitted_at']
};
var RC_FORM_TYPES_ = ['traffic_light', 'sentence_completion', 'multi_field', 'exit_ticket', 'scale_with_reason', 'pmi', 'mini_demo'];
var RC_GOALS_ = ['emotional', 'content', 'process', 'result', 'difficulty'];
var RC_STAGES_ = ['after_explanation', 'after_practice', 'end_of_lesson'];

function initReflect_CodexSheets() {
  var db = ensureDatabase_();
  return { ok: true, spreadsheetName: db.spreadsheet.getName() };
}

function doGet(e) {
  try {
    var db = ensureDatabase_();
    var parameters = e && e.parameter ? e.parameter : {};
    var action = String(parameters.action || 'ping');
    if (action === 'ping') {
      return jsonOutput_({
        ok: true,
        service: 'Reflect_Codex',
        version: RC_VERSION_,
        spreadsheetName: db.spreadsheet.getName(),
        serverTime: nowIso_()
      });
    }
    if (action === 'getSession') {
      return jsonOutput_(getSessionResult_(db, parameters.session_id));
    }
    return jsonOutput_(errorResult_('UNKNOWN_ACTION', 'Неизвестное публичное действие.'));
  } catch (error) {
    return jsonOutput_(caughtError_(error));
  }
}

function doPost(e) {
  try {
    var body = JSON.parse(e && e.postData && e.postData.contents ? e.postData.contents : '{}');
    var action = String(body.action || '');
    var payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
    var db = ensureDatabase_();

    if (action === 'verifyPin') {
      var configuredPin = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
      if (!configuredPin) {
        return jsonOutput_(errorResult_('ADMIN_PIN_NOT_CONFIGURED', 'Установите ADMIN_PIN в Script Properties перед использованием панели преподавателя.'));
      }
      return jsonOutput_({ ok: true, valid: samePin_(body.pin, configuredPin) });
    }

    if (action === 'joinSession') {
      return jsonOutput_(withScriptLock_(function () { return joinSession_(db, payload); }));
    }
    if (action === 'submitResponse') {
      return jsonOutput_(withScriptLock_(function () { return submitResponse_(db, payload); }));
    }

    requireAdminPin_(body.pin);
    if (action === 'getTemplates') {
      return jsonOutput_({ ok: true, templates: readTemplates_(db) });
    }
    if (action === 'getSessionLive') {
      return jsonOutput_(getSessionLive_(db, payload.session_id));
    }
    if (action === 'getSessions') {
      return jsonOutput_(getSessions_(db));
    }

    var writeActions = {
      updatePin: updatePin_,
      createSession: createSession_,
      closeSession: closeSession_,
      reopenSession: reopenSession_,
      pauseSession: pauseSession_,
      extendSession: extendSession_,
      saveTemplate: saveTemplate_,
      deleteTemplate: deleteTemplate_,
      toggleResponseCheck: toggleResponseCheck_
    };
    if (!Object.prototype.hasOwnProperty.call(writeActions, action)) {
      return jsonOutput_(errorResult_('UNKNOWN_ACTION', 'Неизвестное действие.'));
    }
    return jsonOutput_(withScriptLock_(function () { return writeActions[action](db, payload); }));
  } catch (error) {
    return jsonOutput_(caughtError_(error));
  }
}

function jsonOutput_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function errorResult_(code, message) {
  return { ok: false, error: code, message: message };
}

function caughtError_(error) {
  if (error && error.rcCode) {
    return errorResult_(error.rcCode, error.message);
  }
  return errorResult_('SERVER_ERROR', 'Ошибка сервера. Проверьте настройки Google Apps Script и таблицы.');
}

function fail_(code, message) {
  var error = new Error(message);
  error.rcCode = code;
  throw error;
}

function requireAdminPin_(providedPin) {
  var configuredPin = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  if (!configuredPin) {
    fail_('ADMIN_PIN_NOT_CONFIGURED', 'Установите ADMIN_PIN в Script Properties перед использованием панели преподавателя.');
  }
  if (!samePin_(providedPin, configuredPin)) {
    fail_('UNAUTHORIZED', 'Неверный PIN-код преподавателя.');
  }
}

function samePin_(providedPin, configuredPin) {
  var a = String(providedPin === undefined || providedPin === null ? '' : providedPin);
  var b = String(configuredPin);
  var mismatch = a.length ^ b.length;
  var maxLength = Math.max(a.length, b.length);
  for (var i = 0; i < maxLength; i++) {
    mismatch |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return mismatch === 0;
}

function withScriptLock_(callback) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return callback();
  } finally {
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}

function nowIso_() {
  return new Date().toISOString();
}

function asIso_(value) {
  if (value instanceof Date) return value.toISOString();
  return String(value || '');
}

function parseJson_(value, fallback) {
  if (value === '' || value === null || value === undefined) return fallback;
  try { return JSON.parse(String(value)); } catch (error) { return fallback; }
}

function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  var spreadsheet = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) {
    fail_('SPREADSHEET_NOT_CONFIGURED', 'Привяжите скрипт к Google Таблице или задайте SPREADSHEET_ID в Script Properties.');
  }
  return spreadsheet;
}

function databaseNeedsInit_(spreadsheet) {
  for (var name in RC_HEADERS_) {
    if (!RC_HEADERS_.hasOwnProperty(name)) continue;
    var sheet = spreadsheet.getSheetByName(name);
    if (!sheet || sheet.getLastRow() < 1) return true;
    var header = sheet.getRange(1, 1, 1, RC_HEADERS_[name].length).getValues()[0];
    for (var i = 0; i < RC_HEADERS_[name].length; i++) {
      if (String(header[i]) !== RC_HEADERS_[name][i]) return true;
    }
  }
  return spreadsheet.getSheetByName('Templates').getLastRow() === 1;
}

function ensureDatabase_() {
  var spreadsheet = getSpreadsheet_();
  if (databaseNeedsInit_(spreadsheet)) {
    withScriptLock_(function () {
      for (var name in RC_HEADERS_) {
        if (!RC_HEADERS_.hasOwnProperty(name)) continue;
        var sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
        var headers = RC_HEADERS_[name];
        if (sheet.getLastRow() > 1) {
          var existing = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
          for (var i = 0; i < headers.length; i++) {
            if (existing[i] && String(existing[i]) !== headers[i]) {
              fail_('SCHEMA_MISMATCH', 'Неверные заголовки листа ' + name + '. Проверьте схему таблицы.');
            }
          }
        }
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.getRange(1, 1, 1, headers.length).setBackground('#EEF2FF').setFontWeight('bold');
        sheet.setFrozenRows(1);
      }
      var templatesSheet = spreadsheet.getSheetByName('Templates');
      if (templatesSheet.getLastRow() === 1) {
        var defaults = defaultTemplates_();
        var values = [];
        for (var j = 0; j < defaults.length; j++) {
          values.push(templateValues_(defaults[j]));
        }
        templatesSheet.getRange(2, 1, values.length, RC_HEADERS_.Templates.length).setValues(values);
      }
    });
  }
  return {
    spreadsheet: spreadsheet,
    Templates: spreadsheet.getSheetByName('Templates'),
    Sessions: spreadsheet.getSheetByName('Sessions'),
    Participants: spreadsheet.getSheetByName('Participants'),
    Responses: spreadsheet.getSheetByName('Responses')
  };
}

function rows_(sheet, headers) {
  var count = sheet.getLastRow() - 1;
  if (count <= 0) return [];
  var values = sheet.getRange(2, 1, count, headers.length).getValues();
  var result = [];
  for (var i = 0; i < values.length; i++) {
    var item = { _row: i + 2 };
    for (var j = 0; j < headers.length; j++) item[headers[j]] = values[i][j];
    result.push(item);
  }
  return result;
}

function column_(sheetName, fieldName) {
  return RC_HEADERS_[sheetName].indexOf(fieldName) + 1;
}

function findById_(sheet, headers, id) {
  if (!id) return null;
  var all = rows_(sheet, headers);
  for (var i = 0; i < all.length; i++) {
    if (String(all[i][headers[0]]) === String(id)) return all[i];
  }
  return null;
}

function readTemplates_(db) {
  var all = rows_(db.Templates, RC_HEADERS_.Templates);
  var result = [];
  for (var i = 0; i < all.length; i++) result.push(templateObject_(all[i]));
  return result;
}

function templateObject_(row) {
  var fieldsJson = String(row.fields_json || '[]');
  return {
    template_id: String(row.template_id || ''),
    title: String(row.title || ''),
    form_type: String(row.form_type || ''),
    goal: String(row.goal || ''),
    prompt_text: String(row.prompt_text || ''),
    fields_json: fieldsJson,
    fields: parseJson_(fieldsJson, [])
  };
}

function templateValues_(template) {
  return [template.template_id, template.title, template.form_type, template.goal, template.prompt_text, template.fields_json];
}

function sessionObject_(row) {
  var deadline = asIso_(row.deadline_at);
  var paused = row.paused_remaining_seconds === '' || row.paused_remaining_seconds === null || row.paused_remaining_seconds === undefined
    ? null : Number(row.paused_remaining_seconds);
  var status = String(row.status || 'closed');
  var remaining = status === 'closed' ? 0 : paused !== null
    ? Math.max(0, paused)
    : Math.max(0, Math.ceil((new Date(deadline).getTime() - Date.now()) / 1000));
  if (!isFinite(remaining)) remaining = 0;
  return {
    session_id: String(row.session_id || ''),
    template_id: String(row.template_id || ''),
    lesson_name: String(row.lesson_name || ''),
    lesson_stage: String(row.lesson_stage || ''),
    goal: String(row.goal || ''),
    is_anonymous: row.is_anonymous === true || String(row.is_anonymous).toLowerCase() === 'true',
    timer_minutes: Number(row.timer_minutes) || 0,
    status: status,
    created_at: asIso_(row.created_at),
    custom_prompt_text: String(row.custom_prompt_text || ''),
    custom_fields_json: String(row.custom_fields_json || ''),
    deadline_at: deadline,
    paused_remaining_seconds: paused,
    is_paused: paused !== null && status === 'active',
    remaining_seconds: remaining
  };
}

function participantObject_(row) {
  return {
    participant_id: String(row.participant_id || ''),
    session_id: String(row.session_id || ''),
    display_name: String(row.display_name || ''),
    status: String(row.status || 'connected'),
    joined_at: asIso_(row.joined_at)
  };
}

function responseObject_(row) {
  var answersJson = String(row.answers_json || '{}');
  return {
    response_id: String(row.response_id || ''),
    session_id: String(row.session_id || ''),
    participant_id: String(row.participant_id || ''),
    display_name: String(row.display_name || ''),
    answers_json: answersJson,
    answers: parseJson_(answersJson, {}),
    submitted_at: asIso_(row.submitted_at)
  };
}

function appliedTemplate_(db, session) {
  var row = findById_(db.Templates, RC_HEADERS_.Templates, session.template_id);
  if (!row) fail_('TEMPLATE_NOT_FOUND', 'Шаблон этой сессии не найден.');
  var template = templateObject_(row);
  if (session.custom_prompt_text) template.prompt_text = session.custom_prompt_text;
  if (session.custom_fields_json) {
    template.fields_json = session.custom_fields_json;
    template.fields = parseJson_(session.custom_fields_json, []);
  }
  return template;
}

function expireSessionIfDue_(db, sessionId) {
  var row = findById_(db.Sessions, RC_HEADERS_.Sessions, sessionId);
  if (!row) return null;
  var session = sessionObject_(row);
  if (session.status !== 'active' || session.is_paused || session.remaining_seconds > 0) return session;
  return withScriptLock_(function () {
    var latest = findById_(db.Sessions, RC_HEADERS_.Sessions, sessionId);
    if (!latest) return null;
    var current = sessionObject_(latest);
    if (current.status === 'active' && !current.is_paused && current.remaining_seconds <= 0) {
      db.Sessions.getRange(latest._row, column_('Sessions', 'status')).setValue('closed');
      db.Sessions.getRange(latest._row, column_('Sessions', 'paused_remaining_seconds')).clearContent();
      latest.status = 'closed';
      latest.paused_remaining_seconds = '';
      current = sessionObject_(latest);
    }
    return current;
  });
}

function expireSessionUnderLock_(db, sessionId) {
  var row = findById_(db.Sessions, RC_HEADERS_.Sessions, sessionId);
  if (!row) return null;
  var session = sessionObject_(row);
  if (session.status === 'active' && !session.is_paused && session.remaining_seconds <= 0) {
    db.Sessions.getRange(row._row, column_('Sessions', 'status')).setValue('closed');
    db.Sessions.getRange(row._row, column_('Sessions', 'paused_remaining_seconds')).clearContent();
    row.status = 'closed';
    row.paused_remaining_seconds = '';
    session = sessionObject_(row);
  }
  return { row: row, session: session };
}

function getSessionResult_(db, sessionId) {
  if (!sessionId) return { ok: false, notFound: true };
  var session = expireSessionIfDue_(db, sessionId);
  if (!session) return { ok: false, notFound: true };
  return { ok: true, session: session, template: appliedTemplate_(db, session) };
}

function getSessionLive_(db, sessionId) {
  if (!sessionId) fail_('SESSION_ID_REQUIRED', 'Укажите код сессии.');
  var session = expireSessionIfDue_(db, sessionId);
  if (!session) return { ok: false, notFound: true };
  var participantRows = rows_(db.Participants, RC_HEADERS_.Participants);
  var responseRows = rows_(db.Responses, RC_HEADERS_.Responses);
  var participants = [];
  var responses = [];
  for (var i = 0; i < participantRows.length; i++) {
    if (String(participantRows[i].session_id) === String(sessionId)) participants.push(participantObject_(participantRows[i]));
  }
  for (var j = 0; j < responseRows.length; j++) {
    if (String(responseRows[j].session_id) === String(sessionId)) responses.push(responseObject_(responseRows[j]));
  }
  return {
    ok: true,
    session: session,
    template: appliedTemplate_(db, session),
    participants: participants,
    responses: responses,
    serverTime: nowIso_()
  };
}

function getSessions_(db) {
  var sessionRows = rows_(db.Sessions, RC_HEADERS_.Sessions);
  var expiredIds = [];
  for (var i = 0; i < sessionRows.length; i++) {
    var candidate = sessionObject_(sessionRows[i]);
    if (candidate.status === 'active' && !candidate.is_paused && candidate.remaining_seconds <= 0) expiredIds.push(candidate.session_id);
  }
  if (expiredIds.length) {
    withScriptLock_(function () {
      for (var x = 0; x < expiredIds.length; x++) expireSessionUnderLock_(db, expiredIds[x]);
    });
    sessionRows = rows_(db.Sessions, RC_HEADERS_.Sessions);
  }
  var templates = readTemplates_(db);
  var templateById = {};
  for (var t = 0; t < templates.length; t++) templateById[templates[t].template_id] = templates[t];
  var participantRows = rows_(db.Participants, RC_HEADERS_.Participants);
  var responseRows = rows_(db.Responses, RC_HEADERS_.Responses);
  var participantCounts = {};
  var responseCounts = {};
  for (var p = 0; p < participantRows.length; p++) {
    var pid = String(participantRows[p].session_id);
    participantCounts[pid] = (participantCounts[pid] || 0) + 1;
  }
  for (var r = 0; r < responseRows.length; r++) {
    var rid = String(responseRows[r].session_id);
    responseCounts[rid] = (responseCounts[rid] || 0) + 1;
  }
  var sessions = [];
  for (var s = 0; s < sessionRows.length; s++) {
    var session = sessionObject_(sessionRows[s]);
    var template = templateById[session.template_id];
    session.template_title = template ? template.title : 'Удалённый шаблон';
    session.form_type = template ? template.form_type : '';
    session.participants_count = participantCounts[session.session_id] || 0;
    session.responses_count = responseCounts[session.session_id] || 0;
    sessions.push(session);
  }
  sessions.sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
  return { ok: true, sessions: sessions };
}

function updatePin_(db, payload) {
  var newPin = String(payload.newPin === undefined || payload.newPin === null ? '' : payload.newPin).trim();
  if (newPin.length < 4 || newPin.length > 12 || /[\r\n\u0000-\u001f]/.test(newPin)) {
    fail_('INVALID_PIN', 'Новый PIN должен содержать от 4 до 12 символов без переводов строк.');
  }
  PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', newPin);
  return { ok: true };
}

function createSession_(db, payload) {
  var templateId = limitedText_(payload.template_id, 80, true, 'Выберите форму рефлексии.');
  var templateRow = findById_(db.Templates, RC_HEADERS_.Templates, templateId);
  if (!templateRow) fail_('TEMPLATE_NOT_FOUND', 'Выбранная форма не найдена.');
  var template = templateObject_(templateRow);
  var lessonName = safeCellText_(limitedText_(payload.lesson_name, 140, true, 'Укажите группу или тему занятия.'));
  var lessonStage = limitedText_(payload.lesson_stage, 40, true, 'Выберите этап занятия.');
  if (RC_STAGES_.indexOf(lessonStage) < 0) fail_('INVALID_STAGE', 'Неизвестный этап занятия.');
  var goal = limitedText_(payload.goal || template.goal, 40, true, 'Выберите цель рефлексии.');
  if (RC_GOALS_.indexOf(goal) < 0) fail_('INVALID_GOAL', 'Неизвестная цель рефлексии.');
  var timerMinutes = Number(payload.timer_minutes);
  if (!isFinite(timerMinutes) || Math.floor(timerMinutes) !== timerMinutes || timerMinutes < 2 || timerMinutes > 5) {
    fail_('INVALID_TIMER', 'Таймер должен быть от 2 до 5 минут.');
  }
  var isAnonymous = payload.is_anonymous === true || String(payload.is_anonymous).toLowerCase() === 'true';
  var customPrompt = payload.custom_prompt_text === undefined || payload.custom_prompt_text === null
    ? '' : safeCellText_(limitedText_(payload.custom_prompt_text, 500, false, 'Слишком длинный вопрос.'));
  var customFieldsJson = '';
  if (payload.custom_fields_json !== undefined && payload.custom_fields_json !== null && payload.custom_fields_json !== '') {
    customFieldsJson = normalizeFieldsJson_(payload.custom_fields_json);
  }
  var sessionId = newSessionId_(db);
  var createdAt = nowIso_();
  var deadlineAt = new Date(Date.now() + timerMinutes * 60000).toISOString();
  var values = [sessionId, templateId, lessonName, lessonStage, goal, isAnonymous, timerMinutes, 'active', createdAt, customPrompt, customFieldsJson, deadlineAt, ''];
  db.Sessions.appendRow(values);
  var session = sessionObject_(objectFromValues_(RC_HEADERS_.Sessions, values));
  return { ok: true, session: session, template: appliedTemplate_(db, session) };
}

function closeSession_(db, payload) {
  var item = sessionForWrite_(db, payload.session_id, false);
  db.Sessions.getRange(item.row._row, column_('Sessions', 'status')).setValue('closed');
  db.Sessions.getRange(item.row._row, column_('Sessions', 'paused_remaining_seconds')).clearContent();
  item.row.status = 'closed';
  item.row.paused_remaining_seconds = '';
  return { ok: true, session: sessionObject_(item.row) };
}

function reopenSession_(db, payload) {
  var item = sessionForWrite_(db, payload.session_id, false);
  var deadline = new Date(Date.now() + (Number(item.row.timer_minutes) || 2) * 60000).toISOString();
  db.Sessions.getRange(item.row._row, column_('Sessions', 'status')).setValue('active');
  db.Sessions.getRange(item.row._row, column_('Sessions', 'deadline_at')).setValue(deadline);
  db.Sessions.getRange(item.row._row, column_('Sessions', 'paused_remaining_seconds')).clearContent();
  item.row.status = 'active';
  item.row.deadline_at = deadline;
  item.row.paused_remaining_seconds = '';
  return { ok: true, session: sessionObject_(item.row) };
}

function pauseSession_(db, payload) {
  var item = sessionForWrite_(db, payload.session_id, true);
  if (item.session.is_paused) {
    var deadline = new Date(Date.now() + item.session.paused_remaining_seconds * 1000).toISOString();
    db.Sessions.getRange(item.row._row, column_('Sessions', 'deadline_at')).setValue(deadline);
    db.Sessions.getRange(item.row._row, column_('Sessions', 'paused_remaining_seconds')).clearContent();
    item.row.deadline_at = deadline;
    item.row.paused_remaining_seconds = '';
  } else {
    var remaining = item.session.remaining_seconds;
    if (remaining <= 0) fail_('SESSION_CLOSED', 'Время сессии истекло.');
    db.Sessions.getRange(item.row._row, column_('Sessions', 'paused_remaining_seconds')).setValue(remaining);
    item.row.paused_remaining_seconds = remaining;
  }
  return { ok: true, session: sessionObject_(item.row) };
}

function extendSession_(db, payload) {
  var item = sessionForWrite_(db, payload.session_id, true);
  var minutes = payload.minutes === undefined ? 1 : Number(payload.minutes);
  if (!isFinite(minutes) || Math.floor(minutes) !== minutes || minutes < 1 || minutes > 5) {
    fail_('INVALID_EXTENSION', 'Продление должно составлять от 1 до 5 минут.');
  }
  if (item.session.is_paused) {
    var remaining = item.session.paused_remaining_seconds + minutes * 60;
    db.Sessions.getRange(item.row._row, column_('Sessions', 'paused_remaining_seconds')).setValue(remaining);
    item.row.paused_remaining_seconds = remaining;
  } else {
    var deadline = new Date(new Date(item.session.deadline_at).getTime() + minutes * 60000).toISOString();
    db.Sessions.getRange(item.row._row, column_('Sessions', 'deadline_at')).setValue(deadline);
    item.row.deadline_at = deadline;
  }
  return { ok: true, session: sessionObject_(item.row) };
}

function sessionForWrite_(db, sessionId, mustBeActive) {
  var id = limitedText_(sessionId, 40, true, 'Укажите код сессии.');
  var item = expireSessionUnderLock_(db, id);
  if (!item) fail_('SESSION_NOT_FOUND', 'Сессия не найдена.');
  if (mustBeActive && item.session.status !== 'active') fail_('SESSION_CLOSED', 'Сессия завершена.');
  return item;
}

function newSessionId_(db) {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (var attempt = 0; attempt < 40; attempt++) {
    var hex = Utilities.getUuid().replace(/-/g, '');
    var code = '';
    for (var i = 0; i < 6; i++) code += alphabet.charAt(parseInt(hex.substr(i * 2, 2), 16) % alphabet.length);
    if (!findById_(db.Sessions, RC_HEADERS_.Sessions, code)) return code;
  }
  fail_('SESSION_ID_FAILURE', 'Не удалось создать уникальный код сессии. Повторите попытку.');
}

function newOpaqueId_(prefix) {
  // Apps Script's UUID generator provides a high-entropy, unpredictable bearer identifier.
  return prefix + Utilities.getUuid().replace(/-/g, '');
}

function requestedParticipantId_(value) {
  var text = limitedText_(value, 80, false, '').toLowerCase();
  // A client may persist crypto.randomUUID() before its first network request.
  // Accept only UUID v4 so a retry can be recognized after a lost response.
  var uuid = /^([0-9a-f]{8})-([0-9a-f]{4})-(4[0-9a-f]{3})-([89ab][0-9a-f]{3})-([0-9a-f]{12})$/;
  var compact = /^p_([0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15})$/;
  if (uuid.test(text)) return 'p_' + text.replace(/-/g, '');
  if (compact.test(text)) return text;
  return '';
}

function joinSession_(db, payload) {
  var item = sessionForWrite_(db, payload.session_id, true);
  var session = item.session;
  var existingId = payload.participant_id ? requestedParticipantId_(payload.participant_id) : '';
  if (existingId) {
    var existingRow = findById_(db.Participants, RC_HEADERS_.Participants, existingId);
    if (existingRow) {
      if (String(existingRow.session_id) !== session.session_id) {
        fail_('PARTICIPANT_SESSION_MISMATCH', 'Участник не принадлежит этой сессии.');
      }
      return { ok: true, participant: participantObject_(existingRow) };
    }
  }
  var displayName;
  if (session.is_anonymous) {
    var participantRows = rows_(db.Participants, RC_HEADERS_.Participants);
    var count = 0;
    for (var i = 0; i < participantRows.length; i++) {
      if (String(participantRows[i].session_id) === session.session_id) count++;
    }
    displayName = 'Участник #' + (count + 1);
  } else {
    displayName = safeCellText_(limitedText_(payload.display_name, 80, true, 'Введите имя и фамилию.'));
  }
  var participantId = existingId || newOpaqueId_('p_');
  while (findById_(db.Participants, RC_HEADERS_.Participants, participantId)) {
    participantId = newOpaqueId_('p_');
  }
  var joinedAt = nowIso_();
  var values = [participantId, session.session_id, displayName, 'connected', joinedAt];
  db.Participants.appendRow(values);
  return { ok: true, participant: participantObject_(objectFromValues_(RC_HEADERS_.Participants, values)) };
}

function submitResponse_(db, payload) {
  var sessionId = limitedText_(payload.session_id, 40, true, 'Укажите код сессии.');
  var participantId = limitedText_(payload.participant_id, 80, true, 'Сначала подключитесь к сессии.');
  var participantRow = findById_(db.Participants, RC_HEADERS_.Participants, participantId);
  if (!participantRow || String(participantRow.session_id) !== sessionId) {
    fail_('PARTICIPANT_SESSION_MISMATCH', 'Участник не принадлежит этой сессии.');
  }
  var existingResponses = rows_(db.Responses, RC_HEADERS_.Responses);
  for (var i = 0; i < existingResponses.length; i++) {
    if (String(existingResponses[i].session_id) === sessionId && String(existingResponses[i].participant_id) === participantId) {
      return { ok: true, response: responseObject_(existingResponses[i]), duplicate: true };
    }
  }
  var item = sessionForWrite_(db, sessionId, true);
  var template = appliedTemplate_(db, item.session);
  var answers = validateAnswers_(template, payload.answers);
  var responseId = newOpaqueId_('r_');
  var submittedAt = nowIso_();
  var values = [responseId, sessionId, participantId, String(participantRow.display_name), JSON.stringify(answers), submittedAt];
  db.Responses.appendRow(values);
  db.Participants.getRange(participantRow._row, column_('Participants', 'status')).setValue('answered');
  return { ok: true, response: responseObject_(objectFromValues_(RC_HEADERS_.Responses, values)) };
}

function toggleResponseCheck_(db, payload) {
  var responseId = limitedText_(payload.response_id, 80, true, 'Укажите ответ.');
  var row = findById_(db.Responses, RC_HEADERS_.Responses, responseId);
  if (!row) fail_('RESPONSE_NOT_FOUND', 'Ответ не найден.');
  var sessionRow = findById_(db.Sessions, RC_HEADERS_.Sessions, row.session_id);
  if (!sessionRow) fail_('SESSION_NOT_FOUND', 'Сессия ответа не найдена.');
  var templateRow = findById_(db.Templates, RC_HEADERS_.Templates, sessionRow.template_id);
  if (!templateRow || String(templateRow.form_type) !== 'mini_demo') {
    fail_('WRONG_FORM_TYPE', 'Отметка «Проверено» доступна только для мини-демонстрации.');
  }
  if (typeof payload.checked !== 'boolean') fail_('INVALID_CHECKED', 'Укажите checked: true или false.');
  var answers = parseJson_(row.answers_json, {});
  answers.checked = payload.checked;
  row.answers_json = JSON.stringify(answers);
  db.Responses.getRange(row._row, column_('Responses', 'answers_json')).setValue(row.answers_json);
  return { ok: true, response: responseObject_(row) };
}

function saveTemplate_(db, payload) {
  var input = payload.template && typeof payload.template === 'object' ? payload.template : payload;
  var templateId = input.template_id ? limitedText_(input.template_id, 80, false, '') : newOpaqueId_('custom_');
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(templateId)) fail_('INVALID_TEMPLATE_ID', 'Неверный код шаблона.');
  var formType = limitedText_(input.form_type, 40, true, 'Выберите тип формы.');
  if (RC_FORM_TYPES_.indexOf(formType) < 0) fail_('INVALID_FORM_TYPE', 'Неизвестный тип формы.');
  var goal = limitedText_(input.goal, 40, true, 'Выберите цель.');
  if (RC_GOALS_.indexOf(goal) < 0) fail_('INVALID_GOAL', 'Неизвестная цель.');
  var title = safeCellText_(limitedText_(input.title, 100, true, 'Введите название шаблона.'));
  var prompt = safeCellText_(limitedText_(input.prompt_text, 500, true, 'Введите вопрос или начало фразы.'));
  var fieldsJson = normalizeFieldsJson_(input.fields_json === undefined ? input.fields : input.fields_json);
  var values = [templateId, title, formType, goal, prompt, fieldsJson];
  var existing = findById_(db.Templates, RC_HEADERS_.Templates, templateId);
  if (existing) {
    db.Templates.getRange(existing._row, 1, 1, values.length).setValues([values]);
  } else {
    db.Templates.appendRow(values);
  }
  return { ok: true, template: templateObject_(objectFromValues_(RC_HEADERS_.Templates, values)) };
}

function deleteTemplate_(db, payload) {
  var templateId = limitedText_(payload.template_id, 80, true, 'Укажите шаблон.');
  var defaults = defaultTemplates_();
  for (var i = 0; i < defaults.length; i++) {
    if (defaults[i].template_id === templateId) fail_('BUILTIN_TEMPLATE', 'Базовый шаблон нельзя удалить.');
  }
  var row = findById_(db.Templates, RC_HEADERS_.Templates, templateId);
  if (!row) fail_('TEMPLATE_NOT_FOUND', 'Шаблон не найден.');
  var sessions = rows_(db.Sessions, RC_HEADERS_.Sessions);
  for (var j = 0; j < sessions.length; j++) {
    if (String(sessions[j].template_id) === templateId) {
      fail_('TEMPLATE_IN_USE', 'Шаблон используется в архиве сессий и не может быть удалён.');
    }
  }
  db.Templates.deleteRow(row._row);
  return { ok: true };
}

function objectFromValues_(headers, values) {
  var result = {};
  for (var i = 0; i < headers.length; i++) result[headers[i]] = values[i];
  return result;
}

function limitedText_(value, maximum, required, message) {
  var text = String(value === null || value === undefined ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (required && !text) fail_('INVALID_INPUT', message || 'Обязательное поле не заполнено.');
  if (text.length > maximum) fail_('INPUT_TOO_LONG', 'Слишком длинный текст (не более ' + maximum + ' символов).');
  return text;
}

function safeCellText_(value) {
  // Google Sheets treats leading =, +, -, @ as formula-like content.
  return /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
}

function normalizeFieldsJson_(input) {
  var fields = input;
  if (typeof input === 'string') {
    try { fields = JSON.parse(input); } catch (error) { fail_('INVALID_FIELDS', 'Неверный JSON полей формы.'); }
  }
  if (!Array.isArray(fields) || fields.length > 12) fail_('INVALID_FIELDS', 'Форма должна содержать не более 12 полей.');
  var normalized = [];
  var seen = {};
  for (var i = 0; i < fields.length; i++) {
    var source = fields[i];
    if (!source || typeof source !== 'object') fail_('INVALID_FIELDS', 'Неверное поле формы.');
    var key = limitedText_(source.key, 40, true, 'Укажите ключ поля.');
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key) || seen[key]) fail_('INVALID_FIELDS', 'Ключи полей должны быть уникальны.');
    seen[key] = true;
    normalized.push({
      key: key,
      label: limitedText_(source.label, 140, true, 'Укажите подпись поля.'),
      required: source.required === true,
      isDifficulty: source.isDifficulty === true,
      placeholder: limitedText_(source.placeholder, 180, false, ''),
      badge: limitedText_(source.badge, 20, false, ''),
      tone: limitedText_(source.tone, 30, false, '')
    });
  }
  return JSON.stringify(normalized);
}

function validateAnswers_(template, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail_('INVALID_ANSWERS', 'Ответ должен быть объектом.');
  var result = {};
  var type = template.form_type;
  if (type === 'traffic_light') {
    var choice = limitedText_(input.choice, 10, true, 'Выберите цвет светофора.');
    if (['green', 'yellow', 'red'].indexOf(choice) < 0) fail_('INVALID_ANSWERS', 'Неверный цвет светофора.');
    result.choice = choice;
    result.comment = limitedText_(input.comment, 1200, false, '');
  } else if (type === 'sentence_completion') {
    // The prompt belongs to the teacher's session, not the student's request.
    result.prefix = limitedText_(template.prompt_text, 500, true, 'Укажите начало фразы.');
    result.text = limitedText_(input.text, 1200, true, 'Напишите ответ.');
  } else if (type === 'multi_field' || type === 'exit_ticket' || type === 'pmi') {
    var sourceFields = input.fields && typeof input.fields === 'object' && !Array.isArray(input.fields) ? input.fields : {};
    var fieldDefinitions = template.fields || [];
    var values = {};
    var filled = 0;
    for (var i = 0; i < fieldDefinitions.length; i++) {
      var definition = fieldDefinitions[i];
      var value = limitedText_(sourceFields[definition.key], 1200, definition.required === true, 'Заполните поле «' + definition.label + '».');
      values[definition.key] = value;
      if (value) filled++;
    }
    if (!filled) fail_('INVALID_ANSWERS', 'Заполните хотя бы одно поле.');
    result.fields = values;
  } else if (type === 'scale_with_reason') {
    var rating = Number(input.rating);
    if (!isFinite(rating) || Math.floor(rating) !== rating || rating < 1 || rating > 5) {
      fail_('INVALID_ANSWERS', 'Выберите оценку от 1 до 5.');
    }
    result.rating = rating;
    result.reason = limitedText_(input.reason, 1200, false, '');
  } else if (type === 'mini_demo') {
    result.text = limitedText_(input.text, 1200, true, 'Укажите ключевой параметр.');
    result.ready = true;
    result.checked = false;
  } else {
    fail_('INVALID_FORM_TYPE', 'Неизвестная форма рефлексии.');
  }
  if (JSON.stringify(result).length > 6000) fail_('INPUT_TOO_LONG', 'Ответ слишком длинный.');
  return result;
}

function defaultTemplates_() {
  var defaults = [
    {
      template_id: 'tpl_traffic_light', title: 'Светофор', form_type: 'traffic_light', goal: 'result',
      prompt_text: 'Насколько уверенно ты можешь выполнить задание самостоятельно?',
      fields: [
        { key: 'choice', label: 'Выбери подходящий цвет', required: true },
        { key: 'comment', label: 'Комментарий (необязательно)', placeholder: 'Что получилось или где нужна помощь?' }
      ]
    },
    {
      template_id: 'tpl_sentence', title: 'Одно предложение', form_type: 'sentence_completion', goal: 'content',
      prompt_text: 'Сегодня я научился…',
      fields: [
        { key: 'text', label: 'Закончи предложение', required: true, placeholder: 'Напиши свой ответ' }
      ]
    },
    {
      template_id: 'tpl_321', title: '3–2–1', form_type: 'multi_field', goal: 'content',
      prompt_text: 'Подведи итог занятия по схеме 3–2–1',
      fields: [
        { key: 'facts', label: '3 факта, которые запомнил', required: true, badge: '3', tone: 'blue', placeholder: 'Назови три факта' },
        { key: 'questions', label: '2 вопроса', isDifficulty: true, badge: '2', tone: 'amber', placeholder: 'О чём хочешь спросить?' },
        { key: 'skill', label: '1 навык, который хочу потренировать', badge: '1', tone: 'emerald', placeholder: 'Назови один навык' }
      ]
    },
    {
      template_id: 'tpl_exit_ticket', title: 'Билет на выход (Практикум)', form_type: 'exit_ticket', goal: 'result',
      prompt_text: 'Оцени итог практической работы',
      fields: [
        { key: 'can_do', label: 'Что ты теперь можешь сделать?', required: true, badge: 'Могу', tone: 'emerald', placeholder: 'Опиши конкретное действие' },
        { key: 'difficulty', label: 'На каком шаге возникла трудность?', isDifficulty: true, badge: 'Трудности', tone: 'rose', placeholder: 'Если трудностей не было, так и напиши' }
      ]
    },
    {
      template_id: 'tpl_scale', title: 'Шкала уверенности', form_type: 'scale_with_reason', goal: 'result',
      prompt_text: 'Насколько уверенно ты можешь применить изученное? Оцени от 1 до 5',
      fields: [
        { key: 'rating', label: 'Оценка от 1 до 5', required: true },
        { key: 'reason', label: 'Поясни свою оценку', placeholder: 'Почему выбрал эту оценку?' }
      ]
    },
    {
      template_id: 'tpl_pmi', title: 'Плюс — минус — интересно', form_type: 'pmi', goal: 'process',
      prompt_text: 'Что было полезным, трудным и интересным?',
      fields: [
        { key: 'plus', label: 'Что было полезно?', badge: '+', tone: 'emerald', placeholder: 'Плюс' },
        { key: 'minus', label: 'Что вызвало затруднение?', isDifficulty: true, badge: '−', tone: 'rose', placeholder: 'Минус' },
        { key: 'interesting', label: 'О чём хочется узнать больше?', badge: '!', tone: 'blue', placeholder: 'Интересно' }
      ]
    },
    {
      template_id: 'tpl_mini_demo', title: 'Мини-демонстрация', form_type: 'mini_demo', goal: 'result',
      prompt_text: 'Покажи, как создать нового пользователя в Windows, и назови один важный параметр',
      fields: [
        { key: 'text', label: 'Ключевой параметр или краткий ответ', required: true, placeholder: 'Что покажешь и на что обратишь внимание?' }
      ]
    }
  ];
  for (var i = 0; i < defaults.length; i++) {
    defaults[i].fields_json = normalizeFieldsJson_(defaults[i].fields);
    delete defaults[i].fields;
  }
  return defaults;
}
