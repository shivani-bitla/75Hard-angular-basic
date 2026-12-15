/**
 * AllayDay problem reports → Google Drive.
 *
 * Runs inside a Google Sheet (Extensions → Apps Script). Every 15 minutes it reads new
 * reports from Firestore's `feedback` collection, adds one row per report to the sheet and
 * saves any screenshot as an image in a Drive folder. Nothing is changed in Firestore.
 *
 * Setup: see README.md next to this file. In short: paste this file, add the Script
 * properties below, then run `setup` once.
 *
 * Script properties (Project Settings → Script properties):
 *   SERVICE_ACCOUNT_JSON  the whole JSON key of a read-only service account
 *   PROJECT_ID            hard-75-socials  (optional; read from the key if missing)
 */

const SHEET_NAME = 'Reports';
const FOLDER_NAME = 'AllayDay problem report screenshots';
const HEADERS = ['Received', 'Message', 'Page', 'Name', 'User id', 'Device', 'Online', 'Installed app',
  'Planner loaded', 'Timer running', 'Last error shown', 'Errors (newest last)', 'Steps (newest last)', 'Screenshot', 'Report id'];
const BATCH = 100;

/** Run once: creates the sheet header, the screenshot folder and the 15-minute trigger. */
function setup() {
  const sheet = getSheet_();
  getFolder_();
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'pullReports')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('pullReports').timeBased().everyMinutes(15).create();
  pullReports();
  SpreadsheetApp.getActive().toast('Set up. New reports arrive every 15 minutes.', 'AllayDay');
  return sheet.getName();
}

/** Adds a menu to the sheet for pulling reports straight away. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('AllayDay').addItem('Pull new reports now', 'pullReports').addToUi();
}

/** Fetches reports newer than the last one seen and appends them. Safe to run any time. */
function pullReports() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30 * 1000)) return; // Another run is busy.
  try {
    const props = PropertiesService.getScriptProperties();
    const since = props.getProperty('LAST_CREATED_AT') || '1970-01-01T00:00:00Z';
    const seen = new Set(JSON.parse(props.getProperty('LAST_IDS') || '[]'));
    const docs = query_(since);
    const sheet = getSheet_();
    const folder = getFolder_();
    let last = since;
    let lastIds = Array.from(seen);
    const rows = [];

    for (const d of docs) {
      const id = d.name.split('/').pop();
      const f = fromFields_(d.fields || {});
      const created = d.fields && d.fields.createdAt && d.fields.createdAt.timestampValue;
      if (!created) continue; // Still being written; the next run picks it up.
      if (created === since && seen.has(id)) continue; // Already added in an earlier run.
      rows.push(toRow_(id, created, f, folder));
      if (created !== last) { last = created; lastIds = []; }
      lastIds.push(id);
    }

    if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HEADERS.length).setValues(rows);
    props.setProperty('LAST_CREATED_AT', last);
    props.setProperty('LAST_IDS', JSON.stringify(lastIds.slice(-50)));
    return rows.length;
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------

function toRow_(id, created, f, folder) {
  const device = f.device || {};
  const ctx = f.context || {};
  const logs = (f.logs || []).slice(-15).map((l) => `${time_(l.at)} ${l.level}: ${l.text}`).join('\n');
  const steps = (f.steps || []).slice(-20).map((s) => `${time_(s.at)} ${s.what}`).join('\n');
  let shot = '';
  if (typeof f.screenshot === 'string' && f.screenshot.startsWith('data:image/')) {
    const [meta, b64] = f.screenshot.split(',');
    const type = meta.slice(5, meta.indexOf(';'));
    const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(b64), type, `report-${id}.jpg`));
    shot = file.getUrl();
  }
  return [
    new Date(created), clip_(f.message), f.page || '', f.name || '', f.uid || '',
    [device.userAgent, device.viewport, device.language, device.timeZone].filter(Boolean).join(' · '),
    yesNo_(device.online), yesNo_(device.installed), yesNo_(ctx.plannerReady), yesNo_(ctx.timerRunning),
    ctx.lastToast || '', clip_(logs), clip_(steps), shot, id,
  ];
}

/** Reports created at or after `since`, oldest first. */
function query_(since) {
  const project = projectId_();
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents:runQuery`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'feedback' }],
      where: { fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: since } } },
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'ASCENDING' }],
      limit: BATCH,
    },
  };
  const res = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(body),
    headers: { Authorization: `Bearer ${token_()}` }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error(`Firestore said ${res.getResponseCode()}: ${res.getContentText().slice(0, 300)}`);
  return JSON.parse(res.getContentText()).filter((r) => r.document).map((r) => r.document);
}

/** An OAuth token for the service account, signed here (no extra library needed). Cached ~55 min. */
function token_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('token');
  if (cached) return cached;
  const key = serviceAccount_();
  const now = Math.floor(Date.now() / 1000);
  const enc = (o) => Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, '');
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`;
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(unsigned, key.private_key)).replace(/=+$/, '');
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` },
  });
  if (res.getResponseCode() !== 200) throw new Error(`Sign-in for the service account failed: ${res.getContentText().slice(0, 300)}`);
  const tokenValue = JSON.parse(res.getContentText()).access_token;
  cache.put('token', tokenValue, 55 * 60);
  return tokenValue;
}

function serviceAccount_() {
  const raw = PropertiesService.getScriptProperties().getProperty('SERVICE_ACCOUNT_JSON');
  if (!raw) throw new Error('Add the SERVICE_ACCOUNT_JSON script property first (see README.md).');
  return JSON.parse(raw);
}

function projectId_() {
  return PropertiesService.getScriptProperties().getProperty('PROJECT_ID') || serviceAccount_().project_id;
}

function getSheet_() {
  const ss = SpreadsheetApp.getActive();
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setColumnWidth(2, 360);
    sheet.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange('B:M').setWrap(true).setVerticalAlignment('top');
  }
  return sheet;
}

function getFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* deleted: make a new one */ } }
  const folder = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('FOLDER_ID', folder.getId());
  return folder;
}

/** Firestore REST values → plain values. */
function fromValue_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return fromFields_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue_);
  return null;
}

function fromFields_(fields) {
  const out = {};
  Object.keys(fields).forEach((k) => { out[k] = fromValue_(fields[k]); });
  return out;
}

function time_(ms) {
  return typeof ms === 'number' ? Utilities.formatDate(new Date(ms), Session.getScriptTimeZone(), 'HH:mm:ss') : '';
}

function yesNo_(b) {
  return b === true ? 'yes' : b === false ? 'no' : '';
}

/** Sheets cells hold at most 50,000 characters. */
function clip_(s) {
  s = String(s || '');
  return s.length > 45000 ? s.slice(0, 45000) + '…' : s;
}
