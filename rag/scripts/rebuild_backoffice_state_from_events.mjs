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

function writeJsonAtomic(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

const raw = fs.readFileSync(config.eventsJsonlPath, 'utf8');
const events = raw.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));

const triage = { facilityId, updatedAt: '', decisionsById: {} };
const answers = { facilityId, updatedAt: '', answersById: {} };
let batchState = null;
let evaluation = null;
let notification = null;
let approval = null;
let execution = null;
let kbReviewState = null;
let followups = null;
let applyFollowupEntries = [];

for (const event of events) {
  const payload = event && typeof event.payload === 'object' ? event.payload : {};
  const entityId = String(event.entityId || '').trim();
  const occurredAt = String(event.occurredAt || '').trim();
  switch (String(event.eventType || '').trim()) {
    case 'admin_triage.snapshot.seeded':
      if (payload && typeof payload === 'object') {
        triage.updatedAt = String(payload.updatedAt || occurredAt);
        triage.decisionsById = payload.decisionsById && typeof payload.decisionsById === 'object' ? payload.decisionsById : triage.decisionsById;
      }
      break;
    case 'admin_triage.decision.saved':
    case 'admin_triage.question.created':
    case 'admin_triage.question.reused':
    case 'admin_triage.suggestion.running':
    case 'admin_triage.suggestion.saved':
    case 'admin_triage.suggestion.failed':
      triage.decisionsById[entityId] = payload;
      triage.updatedAt = occurredAt;
      break;
    case 'admin_triage.reconsideration.revived':
      triage.decisionsById = payload.decisionsById && typeof payload.decisionsById === 'object' ? payload.decisionsById : triage.decisionsById;
      triage.updatedAt = occurredAt;
      break;
    case 'operator_review.answers.snapshot.seeded':
      if (payload && typeof payload === 'object') {
        answers.updatedAt = String(payload.updatedAt || occurredAt);
        answers.answersById = payload.answersById && typeof payload.answersById === 'object' ? payload.answersById : answers.answersById;
      }
      break;
    case 'operator_review.answer.saved':
      answers.answersById[entityId] = payload;
      answers.updatedAt = occurredAt;
      break;
    case 'operator_review.batch.snapshot.seeded':
    case 'operator_review.batch.marked_evaluated':
      batchState = { facilityId, ...payload };
      break;
    case 'operator_review.evaluation.snapshot.seeded':
    case 'operator_review.evaluation.saved':
      evaluation = payload;
      break;
    case 'operator_review.notification.snapshot.seeded':
    case 'operator_review.notification.saved':
      notification = payload;
      break;
    case 'operator_review.notification.cleared':
      notification = null;
      break;
    case 'operator_review.approval.snapshot.seeded':
    case 'operator_review.approval.saved':
      approval = payload;
      break;
    case 'operator_review.approval.cleared':
      approval = null;
      break;
    case 'operator_review.execution.snapshot.seeded':
    case 'operator_review.execution.saved':
      execution = payload;
      break;
    case 'kb_review.snapshot.seeded':
    case 'kb_review.state.saved':
      kbReviewState = payload;
      break;
    case 'operator_review.followups.upserted':
      followups = payload;
      break;
    case 'kb_apply.followup.snapshot.seeded':
    case 'kb_apply.followup.cut':
      if (payload && typeof payload === 'object') {
        const entryId = String(payload.id || entityId || '').trim();
        if (entryId) {
          const nextEntries = applyFollowupEntries.filter((entry) => String(entry && entry.id || '').trim() !== entryId);
          nextEntries.push(payload);
          applyFollowupEntries = nextEntries;
        }
      }
      break;
    default:
      break;
  }
}

writeJsonAtomic(config.adminTriageJsonPath, triage);
writeJsonAtomic(config.answersJsonPath, answers);
if (batchState) writeJsonAtomic(config.batchStateJsonPath, batchState);
if (evaluation) writeJsonAtomic(config.evaluationJsonPath, evaluation);
if (notification) writeJsonAtomic(config.notificationStateJsonPath, notification);
if (approval) writeJsonAtomic(config.approvalStateJsonPath, approval);
if (execution) writeJsonAtomic(config.executionStateJsonPath, execution);
if (kbReviewState) writeJsonAtomic(config.kbReviewStateJsonPath, kbReviewState);
if (followups && Array.isArray(followups.rows)) {
  const headers = ['topic', 'chunks', 'currentKb', 'risk', 'missing', 'verificationNeeded'];
  const lines = [headers.join('\t')].concat(
    followups.rows.map((row) => headers.map((key) => String(row?.[key] || '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ')).join('\t'))
  );
  fs.mkdirSync(path.dirname(config.followupsTsvPath), { recursive: true });
  fs.writeFileSync(config.followupsTsvPath, `${lines.join('\n')}\n`, 'utf8');
}
if (applyFollowupEntries.length > 0) {
  fs.mkdirSync(path.dirname(config.backofficeFollowupsJsonlPath), { recursive: true });
  fs.writeFileSync(
    config.backofficeFollowupsJsonlPath,
    `${applyFollowupEntries.map((entry) => JSON.stringify(entry)).join('\n')}\n`,
    'utf8'
  );
}

console.log(JSON.stringify({
  facilityId,
  namespace: namespace || '',
  events: events.length,
  rebuilt: {
    adminTriage: config.adminTriageJsonPath,
    answers: config.answersJsonPath,
    batchState: batchState ? config.batchStateJsonPath : '',
    evaluation: evaluation ? config.evaluationJsonPath : '',
    notification: notification ? config.notificationStateJsonPath : '',
    approval: approval ? config.approvalStateJsonPath : '',
    execution: execution ? config.executionStateJsonPath : '',
    kbReviewState: kbReviewState ? config.kbReviewStateJsonPath : '',
    followups: followups ? config.followupsTsvPath : '',
    applyFollowups: applyFollowupEntries.length > 0 ? config.backofficeFollowupsJsonlPath : '',
  },
}, null, 2));
