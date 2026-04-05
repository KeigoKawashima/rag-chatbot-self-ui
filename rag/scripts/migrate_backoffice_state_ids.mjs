#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
function readArg(name, fallback = '') {
  const idx = args.indexOf(`--${name}`);
  if (idx === -1) return fallback;
  return String(args[idx + 1] || '').trim();
}

const facilityId = readArg('facility');
const namespace = readArg('namespace');
if (!facilityId) {
  console.error('Missing --facility');
  process.exit(1);
}
if (namespace) process.env.OPERATOR_REVIEW_STATE_NAMESPACE = namespace;

const { getOperatorReviewConfig } = await import('../config/operatorReviewConfig.js');

function parseTsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return [];
  const headers = lines[0].split('\t').map((value) => value.trim());
  return lines.slice(1).map((line) => {
    const cols = line.split('\t');
    const row = {};
    for (let i = 0; i < headers.length; i += 1) row[headers[i]] = String(cols[i] || '').trim();
    return row;
  });
}

function readJsonIfExists(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function sha12(text) {
  return crypto.createHash('sha1').update(text, 'utf8').digest('hex').slice(0, 12);
}

function buildCurrentId(facilityId, row) {
  return sha12(
    `${String(facilityId || '').trim()}:${String(row?.topic || '').trim()}:${String(row?.verificationNeeded || '').trim()}:${String(row?.chunks || '').trim()}`
  );
}

function buildAdminCompatibleId(facilityId, row) {
  return sha12(
    [
      String(facilityId || '').trim(),
      String(row?.topic || '').trim(),
      String(row?.chunks || '').trim(),
      String(row?.verificationNeeded || '').trim(),
    ].join('::')
  );
}

function buildLegacyId(facilityId, row, index) {
  return sha12(
    `${String(facilityId || '').trim()}:${String(row?.topic || '').trim()}:${String(row?.verificationNeeded || '').trim()}:${String(row?.chunks || '').trim()}:${String(index || '')}`
  );
}

const config = getOperatorReviewConfig(facilityId);
if (!config) {
  console.error(`Unknown facility: ${facilityId}`);
  process.exit(1);
}

const rows = parseTsv(fs.readFileSync(config.questionsTsvPath, 'utf8'));
const idMap = new Map();
rows.forEach((row, index) => {
  const currentId = buildCurrentId(facilityId, row);
  idMap.set(currentId, currentId);
  idMap.set(buildAdminCompatibleId(facilityId, row), currentId);
  idMap.set(buildLegacyId(facilityId, row, index + 1), currentId);
});

function remapObjectKeys(source) {
  const input = source && typeof source === 'object' ? source : {};
  const out = {};
  for (const [key, value] of Object.entries(input)) {
    const nextKey = idMap.get(String(key || '').trim()) || String(key || '').trim();
    out[nextKey] = value;
  }
  return out;
}

const triage = readJsonIfExists(config.adminTriageJsonPath);
if (triage && triage.decisionsById && typeof triage.decisionsById === 'object') {
  triage.decisionsById = remapObjectKeys(triage.decisionsById);
  writeJsonAtomic(config.adminTriageJsonPath, triage);
}

const answers = readJsonIfExists(config.answersJsonPath);
if (answers && answers.answersById && typeof answers.answersById === 'object') {
  answers.answersById = remapObjectKeys(answers.answersById);
  writeJsonAtomic(config.answersJsonPath, answers);
}

const approval = readJsonIfExists(config.approvalStateJsonPath);
if (approval && approval.chunks && typeof approval.chunks === 'object') {
  approval.chunks = remapObjectKeys(approval.chunks);
  writeJsonAtomic(config.approvalStateJsonPath, approval);
}

const execution = readJsonIfExists(config.executionStateJsonPath);
if (execution && execution.chunks && typeof execution.chunks === 'object') {
  execution.chunks = remapObjectKeys(execution.chunks);
  writeJsonAtomic(config.executionStateJsonPath, execution);
}

const kbReview = readJsonIfExists(config.kbReviewStateJsonPath);
if (kbReview && kbReview.items && typeof kbReview.items === 'object') {
  kbReview.items = remapObjectKeys(kbReview.items);
  for (const [chunkId, record] of Object.entries(kbReview.items)) {
    if (record && typeof record === 'object') {
      record.chunkId = chunkId;
    }
  }
  writeJsonAtomic(config.kbReviewStateJsonPath, kbReview);
}

console.log(JSON.stringify({
  facilityId,
  namespace: namespace || '',
  mapped: idMap.size,
  files: {
    adminTriage: config.adminTriageJsonPath,
    answers: config.answersJsonPath,
    approval: config.approvalStateJsonPath,
    execution: config.executionStateJsonPath,
    kbReview: config.kbReviewStateJsonPath,
  },
}, null, 2));
