#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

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
const config = getOperatorReviewConfig(facilityId);
if (!config) {
  console.error(`Unknown facility: ${facilityId}`);
  process.exit(1);
}

function readJsonIfExists(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function readJsonlIfExists(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function appendJsonlLine(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(value)}\n`, 'utf8');
}

const occurredAt = new Date().toISOString();
const snapshots = [
  ['admin_triage.snapshot.seeded', 'triage_state', facilityId, readJsonIfExists(config.adminTriageJsonPath)],
  ['operator_review.answers.snapshot.seeded', 'answers', facilityId, readJsonIfExists(config.answersJsonPath)],
  ['operator_review.batch.snapshot.seeded', 'batch_state', facilityId, readJsonIfExists(config.batchStateJsonPath)],
  ['operator_review.evaluation.snapshot.seeded', 'evaluation', facilityId, readJsonIfExists(config.evaluationJsonPath)],
  ['operator_review.notification.snapshot.seeded', 'notification', facilityId, readJsonIfExists(config.notificationStateJsonPath)],
  ['operator_review.approval.snapshot.seeded', 'approval', facilityId, readJsonIfExists(config.approvalStateJsonPath)],
  ['operator_review.execution.snapshot.seeded', 'execution', facilityId, readJsonIfExists(config.executionStateJsonPath)],
  ['kb_review.snapshot.seeded', 'kb_review_state', facilityId, readJsonIfExists(config.kbReviewStateJsonPath)],
];

let count = 0;
for (const [eventType, entityType, entityId, payload] of snapshots) {
  if (!payload) continue;
  appendJsonlLine(config.eventsJsonlPath, {
    occurredAt,
    facilityId,
    eventType,
    entityType,
    entityId,
    actor: 'migration_seed',
    source: 'snapshot_seed',
    payload,
  });
  count += 1;
}

const followupEntries = readJsonlIfExists(config.backofficeFollowupsJsonlPath);
for (const entry of followupEntries) {
  appendJsonlLine(config.eventsJsonlPath, {
    occurredAt,
    facilityId,
    eventType: 'kb_apply.followup.snapshot.seeded',
    entityType: 'followup',
    entityId: String(entry && entry.id || '').trim(),
    actor: 'migration_seed',
    source: 'snapshot_seed',
    payload: entry && typeof entry === 'object' ? entry : {},
  });
  count += 1;
}

console.log(JSON.stringify({
  facilityId,
  namespace: namespace || '',
  seededEvents: count,
  eventsJsonlPath: config.eventsJsonlPath,
}, null, 2));
