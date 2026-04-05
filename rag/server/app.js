// rag/server/app.js
const http = require('http');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

try {
    // Load rag/.env if present (do not fail hard)
    require('dotenv').config({ path: path.resolve(__dirname, '../.env'), override: true });
} catch (_) {
    // ignore
}

const { answerQuery } = require('../src/answerer/answerer.js');
const { resolveIndexPath } = require('../src/retriever/retriever.js');
const { getRuntimeEmbedderMeta } = require('../src/retriever/embedder.js');
const { getFacilityConfigBySlug, getFacilityConfigById } = require('../config/facilityConfig.js');
const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');
const { appendBackofficeEvent } = require('./backofficeEventLog.js');
const {
    getOperatorReviewQuestions,
    getOperatorReviewAnswerSnapshot,
    getOperatorReviewBatchStatus,
    getOperatorReviewForceBatchStatus,
    getOperatorReviewApprovalState,
    getOperatorReviewApprovalChunks,
    reviveStaleOperatorReviewQueuedActions,
    getOperatorReviewExecutionState,
    getOperatorReviewEvaluation,
    getOperatorReviewNotificationState,
    getOperatorReviewNotificationChunkEntries,
    getOperatorReviewNotificationChunkState,
    markOperatorReviewBatchEvaluated,
    saveOperatorReviewAnswer,
    saveOperatorReviewApprovalState,
    clearOperatorReviewApprovalState,
    clearOperatorReviewNotificationState,
    saveOperatorReviewExecutionState,
    saveOperatorReviewNotificationState,
    upsertOperatorReviewFollowups,
    writeOperatorReviewEvaluationOutputs,
} = require('./operatorReviewStore.js');
const {
    getAdminTriageQuestions,
    saveAdminTriageDecision,
    isUnresolvedAdminDecision,
    getQueuedAdminTriageQuestions,
    markAdminTriageReconsiderationRunning,
} = require('./adminTriageStore.js');
const { getAdminReviewChunks } = require('./adminReviewStore.js');
const { getAdminApplyChunks } = require('./adminApplyStore.js');
const { evaluateOperatorReviewBatch } = require('./operatorReviewEvaluator.js');
const {
    buildChunkReviewEntries,
    buildOperatorReviewChunkSlackPayload,
    buildAdminReviewSlackPayload,
    buildRegressionResultSlackPayload,
    buildExecutionResultSlackPayload,
} = require('./operatorReviewNotifier.js');
const {
    buildRegressionPlan,
    buildChunkApplyPlan,
    runTargetedRegressionPlan,
} = require('./operatorReviewExecutor.js');
const { stageKbApplyOnBranch } = require('./kbApplyBranchStaging.js');
const {
    analyzeRegressionResult,
    writeRegressionAnalysisOutputs,
} = require('./operatorReviewRegressionAnalyzer.js');
const {
    buildFaqAdminSummary,
    getFaqTriageProposals,
    getFaqKeyProposals,
    saveFaqKeyProposalAction,
    getFaqDocumentProposals,
    getFaqDocumentProposalById,
    ensureConsideringIssueSession,
    appendConsideringIssueMessage,
    updateFaqProblemStatement,
    sendFaqDocumentToOperator,
    getOperatorFaqProposals,
    saveOperatorFaqProposal,
    getFaqDocumentApplyProposals,
    saveFaqDocumentApplyAction,
} = require('./faqReviewStore.js');
const { runFaqConsideringIssueAgent } = require('./faqConsideringIssueAgent.js');
const {
    getKbReviewItem,
    getKbConsideringIssueByChunkId,
    ensureKbConsideringIssueSession,
    appendKbConsideringIssueMessage,
    appendKbApplyReviewMessage,
    saveKbApplyReviewResult,
    updateKbProblemStatement,
    markKbReviewConsideringIssue,
    sendKbConsideringIssueToOperator,
    sendKbReviewToApply,
    rejectKbReviewItem,
    recreateKbReviewItem,
    cutKbApplyFollowup,
    updateKbExecutionStatus,
} = require('./kbReviewStore.js');
const { runKbConsideringIssueAgent } = require('./kbConsideringIssueAgent.js');
const { runKbApplyReviewAgent } = require('./kbApplyReviewAgent.js');
const { runKbApplyRegression } = require('./kbApplyRegression.js');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY_BYTES = 1_000_000; // 1MB
const conversationStore = new Map();
const LOG_JSONL_ENABLED = process.env.RAG_LOG_JSONL === '1';
const LOG_JSONL_PATH = process.env.RAG_LOG_PATH || path.resolve('scripts/_logs/rag_chat.jsonl');
const PROD_LOG_ENABLED = process.env.RAG_PROD_LOG_ENABLED === '1';
const WEB_DEBUG_LOG_ENABLED = process.env.RAG_WEB_DEBUG_LOG_ENABLED !== '0';
const PROD_LOG_DIR = process.env.RAG_PROD_LOG_DIR || path.resolve('scripts/_logs/production');
const PROD_LOG_RETENTION_DAYS = Number(process.env.RAG_PROD_LOG_RETENTION_DAYS || 30);
const PROD_LOG_TEXT_MAX = Number(process.env.RAG_PROD_LOG_TEXT_MAX || 1200);
const SLACK_NOTIFY_ENABLED = process.env.RAG_SLACK_NOTIFY_ENABLED === '1';
const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN || '';
const SLACK_CHANNEL_ID = process.env.SLACK_CHANNEL_ID || '';
const SLACK_MENTION_USER_ID = process.env.SLACK_MENTION_USER_ID || '';
const SLACK_NOTIFY_TIMEOUT_MS = Number(process.env.RAG_SLACK_NOTIFY_TIMEOUT_MS || 4000);
const SLACK_CHAT_POSTMESSAGE_API = 'https://slack.com/api/chat.postMessage';
const SLACK_CONVERSATIONS_REPLIES_API = 'https://slack.com/api/conversations.replies';
const SLACK_CONVERSATIONS_HISTORY_API = 'https://slack.com/api/conversations.history';
const SESSION_TTL_MS = Number(process.env.RAG_SESSION_TTL_MS || 30 * 60 * 1000);
const SESSION_MAX = Number(process.env.RAG_SESSION_MAX || 1000);
const SESSION_HISTORY_MAX_TURNS = 5;
const PII_RE = /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b(?:\d[ -]*?){11,16}\b|0\d{1,4}-\d{1,4}-\d{3,4})/i;
const PII_EMAIL_RE_G = /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/giu;
const PII_PHONE_RE_G = /(0\d{1,4}-\d{1,4}-\d{3,4}|\b(?:\d[ -]*?){11,16}\b)/gu;
const ESCALATION_WORD_RE = /(人(に|と)話|オペレータ|オペレーター|担当者|至急|緊急|クレーム|返金|苦情|責任者|問い合わせ)/;
const STRONG_NEGATIVE_RE = /(最悪|怒|ふざけ|詐欺|許さない|最悪だ|訴える)/;
const STARTED_AT = new Date().toISOString();
const APP_JS_PATH = path.resolve(__filename);
const ANSWERER_JS_PATH = path.resolve(require.resolve('../src/answerer/answerer.js'));
let logWriteChain = Promise.resolve();
let lastProdCleanupAt = 0;

function buildActualRuntime() {
    return {
        cwd: process.cwd(),
        app_js: APP_JS_PATH,
        answerer_js: ANSWERER_JS_PATH,
        indexPath: resolveIndexPath(),
        embedder: getRuntimeEmbedderMeta(),
    };
}

function buildExpectedRuntimeFromEnv() {
    const expect = {};
    if (process.env.RAG_EXPECT_CWD) expect.cwd = process.env.RAG_EXPECT_CWD;
    if (process.env.RAG_EXPECT_APP_JS) expect.app_js = process.env.RAG_EXPECT_APP_JS;
    if (process.env.RAG_EXPECT_ANSWERER_JS) expect.answerer_js = process.env.RAG_EXPECT_ANSWERER_JS;
    if (process.env.RAG_EXPECT_INDEXPATH) expect.indexPath = process.env.RAG_EXPECT_INDEXPATH;
    if (process.env.RAG_EXPECT_EMBEDDER_MODEL) expect.embedder_model = process.env.RAG_EXPECT_EMBEDDER_MODEL;
    return expect;
}

function verifyExpectedRuntimeOrExit() {
    const actual = buildActualRuntime();
    const expect = buildExpectedRuntimeFromEnv();
    const mismatches = [];

    if (expect.cwd && expect.cwd !== actual.cwd) {
        mismatches.push({ key: 'cwd', expected: expect.cwd, actual: actual.cwd });
    }
    if (expect.app_js && expect.app_js !== actual.app_js) {
        mismatches.push({ key: 'app_js', expected: expect.app_js, actual: actual.app_js });
    }
    if (expect.answerer_js && expect.answerer_js !== actual.answerer_js) {
        mismatches.push({ key: 'answerer_js', expected: expect.answerer_js, actual: actual.answerer_js });
    }
    if (expect.indexPath && expect.indexPath !== actual.indexPath) {
        mismatches.push({ key: 'indexPath', expected: expect.indexPath, actual: actual.indexPath });
    }
    if (expect.embedder_model && expect.embedder_model !== actual.embedder.model) {
        mismatches.push({ key: 'embedder.model', expected: expect.embedder_model, actual: actual.embedder.model });
    }

    if (mismatches.length > 0) {
        for (const m of mismatches) {
            console.error(`[RAG_EXPECT_MISMATCH] ${m.key}`);
            console.error(`  expected: ${m.expected}`);
            console.error(`  actual: ${m.actual}`);
        }
        process.exit(1);
    }
}

function makeRequestId() {
    if (typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function queryFingerprint(query) {
    return crypto.createHash('sha256').update(String(query || ''), 'utf8').digest('hex');
}

function hasReason(reasons, key) {
    return Array.isArray(reasons) && reasons.includes(key);
}

function appendChatLog(entry) {
    if (!LOG_JSONL_ENABLED) return;
    const line = `${JSON.stringify(entry)}\n`;
    logWriteChain = logWriteChain
        .then(async () => {
            await fs.promises.mkdir(path.dirname(LOG_JSONL_PATH), { recursive: true });
            await fs.promises.appendFile(LOG_JSONL_PATH, line, 'utf8');
        })
        .catch(() => {
            // logging must never break /chat flow
        });
}

function formatDayKey(tsLike) {
    const d = tsLike ? new Date(tsLike) : new Date();
    const y = String(d.getFullYear());
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function resolveProdLogPath(tsLike) {
    return path.join(PROD_LOG_DIR, `rag_chat_${formatDayKey(tsLike)}.jsonl`);
}

function trimText(text, maxLen = PROD_LOG_TEXT_MAX) {
    const s = String(text || '');
    if (s.length <= maxLen) return s;
    return `${s.slice(0, Math.max(0, maxLen - 3))}...`;
}

function maskPiiText(text) {
    return String(text || '')
        .replace(PII_EMAIL_RE_G, '[REDACTED_EMAIL]')
        .replace(PII_PHONE_RE_G, '[REDACTED_PHONE]');
}

function sanitizeForProdLog(text) {
    return trimText(maskPiiText(text));
}

async function cleanupProdLogsIfNeeded(nowMsValue) {
    if (!PROD_LOG_ENABLED) return;
    const now = Number.isFinite(nowMsValue) ? nowMsValue : Date.now();
    if (now - lastProdCleanupAt < 10 * 60 * 1000) return;
    lastProdCleanupAt = now;
    try {
        await fs.promises.mkdir(PROD_LOG_DIR, { recursive: true });
        const files = await fs.promises.readdir(PROD_LOG_DIR);
        const retentionMs = Math.max(1, PROD_LOG_RETENTION_DAYS) * 24 * 60 * 60 * 1000;
        for (const file of files) {
            const m = file.match(/^rag_chat_(\d{4}-\d{2}-\d{2})\.jsonl$/);
            if (!m) continue;
            const dayTs = Date.parse(`${m[1]}T00:00:00Z`);
            if (!Number.isFinite(dayTs)) continue;
            if (now - dayTs > retentionMs) {
                await fs.promises.unlink(path.join(PROD_LOG_DIR, file)).catch(() => {});
            }
        }
    } catch (_) {
        // best effort
    }
}

function appendProductionLog(entry, options = {}) {
    const force = options && options.force === true;
    if (!PROD_LOG_ENABLED && !force) return;
    const line = `${JSON.stringify(entry)}\n`;
    const targetPath = resolveProdLogPath(entry && entry.timestamp ? entry.timestamp : Date.now());
    logWriteChain = logWriteChain
        .then(async () => {
            await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
            await fs.promises.appendFile(targetPath, line, 'utf8');
            await cleanupProdLogsIfNeeded(Date.now());
        })
        .catch(() => {
            // logging must never break /chat flow
        });
}

function nowMs() {
    return Date.now();
}

function shortenText(text, maxLen = 280) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (s.length <= maxLen) return s;
    return `${s.slice(0, Math.max(0, maxLen - 3))}...`;
}

function uniq(values) {
    return Array.from(new Set((Array.isArray(values) ? values : []).filter(Boolean)));
}

function extractFacilityFromPath(rawPath) {
    const pathOnly = String(rawPath || '').split('?')[0];
    const m = pathOnly.match(/^\/yado-chat\/([^/]+)\/([^/]+)(?:\/|$)/i);
    if (!m) return null;
    const config = getFacilityConfigBySlug(m[1], m[2]);
    if (config) {
        return {
            facility_slug: config.facility_slug,
            source_path: config.source_path,
            facility_id: config.facility_id,
            index_path: config.index_path,
            brand_slug: config.brand_slug,
            site_slug: config.site_slug,
            support_email: config.support_email || '',
        };
    }
    const sourcePath = `/yado-chat/${m[1]}/${m[2]}/`;
    return {
        facility_slug: `${String(m[1]).toLowerCase()}-${String(m[2]).toLowerCase()}`,
        source_path: sourcePath,
        facility_id: '',
        index_path: '',
        brand_slug: String(m[1]).toLowerCase(),
        site_slug: String(m[2]).toLowerCase(),
    };
}

function detectFacilityContext(req, urlObj) {
    const candidates = [];
    if (urlObj && typeof urlObj.pathname === 'string') candidates.push(urlObj.pathname);
    const hdrNames = ['x-original-uri', 'x-forwarded-uri', 'referer', 'origin'];
    for (const name of hdrNames) {
        const v = req && req.headers ? req.headers[name] : '';
        if (typeof v === 'string' && v.trim()) candidates.push(v.trim());
    }
    for (const candidate of candidates) {
        try {
            if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
                const parsed = new URL(candidate);
                const found = extractFacilityFromPath(parsed.pathname);
                if (found) return found;
                continue;
            }
        } catch (_) {
            // ignore parse error and try plain path
        }
        const found = extractFacilityFromPath(candidate);
        if (found) return found;
    }
    return {
        facility_slug: 'unknown-facility',
        source_path: '',
        facility_id: '',
        index_path: '',
        brand_slug: '',
        site_slug: '',
        support_email: '',
    };
}

function isYadoChatScopedRequest(facilityContext) {
    const ctx = facilityContext && typeof facilityContext === 'object' ? facilityContext : null;
    const sourcePath = String(ctx && ctx.source_path ? ctx.source_path : '').trim();
    if (!sourcePath) return false;
    return sourcePath.startsWith('/yado-chat/');
}

function shouldNotifyKbResponsibilityGap(result) {
    const r = result && typeof result === 'object' ? result : null;
    if (!r) return false;
    const coverage = r.coverage_debug && typeof r.coverage_debug === 'object' ? r.coverage_debug : null;
    if (!coverage) return false;
    const missing = Array.isArray(coverage.missing_parent_topics) ? coverage.missing_parent_topics : [];
    const retryTriggered = coverage.retry_triggered === true;
    if (!retryTriggered || missing.length === 0) return false;
    const debugRetrieval = r.debug_retrieval && typeof r.debug_retrieval === 'object' ? r.debug_retrieval : null;
    const topK = Number(debugRetrieval && debugRetrieval.topK ? debugRetrieval.topK : 0);
    const candidateChunkIds = Array.isArray(debugRetrieval && debugRetrieval.candidate_chunk_ids)
        ? debugRetrieval.candidate_chunk_ids
        : [];
    const reachedTopKCeiling = topK > 0 && candidateChunkIds.length >= topK;
    return reachedTopKCeiling;
}

function sanitizeForProdLogObject(value) {
    if (!value || typeof value !== 'object') return null;
    try {
        return JSON.parse(
            JSON.stringify(value, (_key, v) => (typeof v === 'string' ? sanitizeForProdLog(v) : v))
        );
    } catch (_err) {
        return null;
    }
}

function buildKbResponsibilityAlertMessage({ requestId, query, result, facilityContext }) {
    const r = result && typeof result === 'object' ? result : {};
    const debugRetrieval = r.debug_retrieval && typeof r.debug_retrieval === 'object' ? r.debug_retrieval : {};
    const coverage = r.coverage_debug && typeof r.coverage_debug === 'object' ? r.coverage_debug : {};
    const missing = Array.isArray(coverage.missing_parent_topics) ? coverage.missing_parent_topics : [];
    const topKIds = Array.isArray(debugRetrieval.candidate_chunk_ids) ? debugRetrieval.candidate_chunk_ids : [];
    const usedChunkIds = Array.isArray(r.used_chunks)
        ? r.used_chunks.map((c) => String(c && c.chunk_id ? c.chunk_id : '').trim()).filter(Boolean)
        : [];
    const retrievalQuery =
        String(
            (debugRetrieval.prompt_input_contract_latest &&
                (debugRetrieval.prompt_input_contract_latest.coverage_query ||
                    debugRetrieval.prompt_input_contract_latest.generation_query)) ||
                debugRetrieval.normalized_query ||
                ''
        ).trim() || '(unknown)';
    const mentionPrefix = SLACK_MENTION_USER_ID ? `<@${SLACK_MENTION_USER_ID}> ` : '';
    return {
        channel: SLACK_CHANNEL_ID,
        text: `${mentionPrefix}KB責務強疑いアラート`,
        mrkdwn: true,
        blocks: [
            {
                type: 'header',
                text: { type: 'plain_text', text: 'KB責務強疑いアラート', emoji: true },
            },
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: `*対象施設*\n${facilityContext.facility_slug}` },
                    { type: 'mrkdwn', text: `*source_path*\n${facilityContext.source_path || '(unknown)'}` },
                    { type: 'mrkdwn', text: `*request_id*\n${requestId}` },
                    { type: 'mrkdwn', text: `*decision_type*\n${String(r.decision_type || '') || '(none)'}` },
                ],
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `*発火条件*\nTopK上限まで未検出 かつ 再生成後もmissing残存`,
                },
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `*ユーザーQ*\n${shortenText(query, 500)}`,
                },
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `*retrieval用クエリ*\n${shortenText(retrievalQuery, 500)}`,
                },
            },
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: `*missing_parent_topics*\n${missing.length ? missing.join(', ') : '(none)'}` },
                    { type: 'mrkdwn', text: `*retry_triggered*\n${coverage.retry_triggered === true ? 'true' : 'false'}` },
                ],
            },
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: `*topK_ids*\n${topKIds.length ? topKIds.join(', ') : '(none)'}` },
                    { type: 'mrkdwn', text: `*used_chunks*\n${usedChunkIds.length ? usedChunkIds.join(', ') : '(none)'}` },
                ],
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `*最終A*\n${shortenText(String(r.answer || ''), 700) || '(empty)'}`,
                },
            },
        ],
    };
}

async function postSlackNotification(payload) {
    if (!SLACK_NOTIFY_ENABLED || !SLACK_BOT_TOKEN || !SLACK_CHANNEL_ID) return { ok: false, skipped: true };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.max(500, SLACK_NOTIFY_TIMEOUT_MS));
    try {
        const res = await fetch(SLACK_CHAT_POSTMESSAGE_API, {
            method: 'POST',
            headers: {
                'content-type': 'application/json; charset=utf-8',
                authorization: `Bearer ${SLACK_BOT_TOKEN}`,
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
        });
        const json = await res.json().catch(() => ({ ok: false, error: 'invalid_json' }));
        return {
            ok: Boolean(json && json.ok === true),
            error: json && json.ok === false ? String(json.error || 'unknown_error') : '',
            ts: json && json.ts ? String(json.ts) : '',
            channel: json && json.channel ? String(json.channel) : '',
        };
    } catch (e) {
        return { ok: false, error: e && e.message ? String(e.message) : 'network_error' };
    } finally {
        clearTimeout(timeout);
    }
}

async function fetchSlackThreadReplies({ channel, threadTs }) {
    if (!SLACK_NOTIFY_ENABLED || !SLACK_BOT_TOKEN) return { ok: false, skipped: true };
    const url = new URL(SLACK_CONVERSATIONS_REPLIES_API);
    url.searchParams.set('channel', channel);
    url.searchParams.set('ts', threadTs);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.max(500, SLACK_NOTIFY_TIMEOUT_MS));
    try {
        const res = await fetch(url, {
            method: 'GET',
            headers: {
                authorization: `Bearer ${SLACK_BOT_TOKEN}`,
            },
            signal: controller.signal,
        });
        const json = await res.json().catch(() => ({ ok: false, error: 'invalid_json' }));
        return {
            ok: Boolean(json && json.ok === true),
            error: json && json.ok === false ? String(json.error || 'unknown_error') : '',
            messages: Array.isArray(json && json.messages) ? json.messages : [],
        };
    } catch (e) {
        return { ok: false, error: e && e.message ? String(e.message) : 'network_error', messages: [] };
    } finally {
        clearTimeout(timeout);
    }
}

async function fetchSlackConversationHistory({ channel, limit = 200 }) {
    if (!SLACK_NOTIFY_ENABLED || !SLACK_BOT_TOKEN) return { ok: false, skipped: true, messages: [] };
    const url = new URL(SLACK_CONVERSATIONS_HISTORY_API);
    url.searchParams.set('channel', channel);
    url.searchParams.set('limit', String(Math.max(1, Math.min(1000, Number(limit) || 200))));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.max(500, SLACK_NOTIFY_TIMEOUT_MS));
    try {
        const res = await fetch(url, {
            method: 'GET',
            headers: {
                authorization: `Bearer ${SLACK_BOT_TOKEN}`,
            },
            signal: controller.signal,
        });
        const json = await res.json().catch(() => ({ ok: false, error: 'invalid_json' }));
        return {
            ok: Boolean(json && json.ok === true),
            error: json && json.ok === false ? String(json.error || 'unknown_error') : '',
            messages: Array.isArray(json && json.messages) ? json.messages : [],
        };
    } catch (e) {
        return { ok: false, error: e && e.message ? String(e.message) : 'network_error', messages: [] };
    } finally {
        clearTimeout(timeout);
    }
}

function parseApprovalDirective(text) {
    const s = String(text || '').trim();
    const match = s.match(/^(承認|反映|差し戻し|追記|却下)\s*:\s*([\s\S]*)$/);
    if (!match) return null;
    return {
        action: match[1],
        prompt: String(match[2] || '').trim(),
        rawText: s,
    };
}

function resolveEffectiveOperatorReviewBatchStatus(facilityId) {
    const batchStatus = getOperatorReviewBatchStatus(facilityId);
    if (!batchStatus) return null;
    const evaluation = getOperatorReviewEvaluation(facilityId);
    if (batchStatus.shouldTrigger || !evaluation) {
        return batchStatus;
    }
    const snapshot = getOperatorReviewAnswerSnapshot(facilityId);
    const lastBatchAnswerIds = Array.isArray(batchStatus.state && batchStatus.state.lastBatchAnswerIds)
        ? batchStatus.state.lastBatchAnswerIds.map(String)
        : [];
    const replayItems = Array.isArray(snapshot && snapshot.questions)
        ? snapshot.questions.filter((item) => lastBatchAnswerIds.includes(String(item.id || '')))
        : [];
    return {
        ...batchStatus,
        answeredCount: Number(evaluation.batch && evaluation.batch.answeredCount) || replayItems.length,
        triggerReason: String(evaluation.batch && evaluation.batch.triggerReason || '') || 'evaluated',
        topics: Array.isArray(evaluation.batch && evaluation.batch.topics)
            ? evaluation.batch.topics
            : replayItems.map((item) => item.topic).filter(Boolean),
        items: replayItems,
        newAnswerIds: Array.isArray(evaluation.batch && evaluation.batch.newAnswerIds)
            ? evaluation.batch.newAnswerIds
            : lastBatchAnswerIds,
    };
}

async function stageApprovedChunkOnBranch({ facilityId, chunkId }) {
    const batchStatus = resolveEffectiveOperatorReviewBatchStatus(facilityId);
    const evaluation = getOperatorReviewEvaluation(facilityId);
    if (!batchStatus || !evaluation) {
        throw new Error('Batch/evaluation state not found');
    }
    const previousExecutionState = getOperatorReviewExecutionState(facilityId) || {};
    const previousChunkExecutions = previousExecutionState.chunks && typeof previousExecutionState.chunks === 'object'
        ? previousExecutionState.chunks
        : {};
    const previousChunkExecution = previousChunkExecutions[chunkId] && typeof previousChunkExecutions[chunkId] === 'object'
        ? previousChunkExecutions[chunkId]
        : null;
    if (previousChunkExecution && String(previousChunkExecution.status || '') === 'staged_on_branch') {
        return previousChunkExecution;
    }
    if (!previousChunkExecution || String(previousChunkExecution.status || '') !== 'awaiting_apply') {
        throw new Error('No approved regression state awaiting apply');
    }
    if (!(previousChunkExecution.regressionResult && previousChunkExecution.regressionResult.passed)) {
        throw new Error('Regression result is not passing');
    }
    const applyPlan = buildChunkApplyPlan({
        batchStatus,
        evaluation,
        targetChunkId: chunkId,
    });
    const targetChunkId = String(chunkId || '').trim();
    const additions = Array.from(new Set(
        applyPlan.flatMap((item) => Array.isArray(item.additions) ? item.additions : [])
            .map((item) => String(item || '').trim())
            .filter(Boolean)
    ));
    if (additions.length === 0) {
        throw new Error('No proposed KB additions found for this chunk');
    }
    const virtualRegression = previousChunkExecution.regressionResult && previousChunkExecution.regressionResult.virtualRegression && typeof previousChunkExecution.regressionResult.virtualRegression === 'object'
        ? previousChunkExecution.regressionResult.virtualRegression
        : {};
    const canReuseVirtualBranch =
        String(virtualRegression.mode || '').trim() === 'branch_worktree' &&
        String(virtualRegression.targetChunkId || '').trim() === targetChunkId &&
        String(virtualRegression.branchName || '').trim();
    const branchStage = canReuseVirtualBranch
        ? {
            branchName: String(virtualRegression.branchName || '').trim(),
            worktreePath: String(virtualRegression.worktreePath || '').trim(),
            stagedAt: String(virtualRegression.stagedAt || '').trim(),
            commitResult: {
                commitSha: String(virtualRegression.commitSha || '').trim(),
                changedFiles: Array.isArray(virtualRegression.changedFiles) ? virtualRegression.changedFiles : [],
                diffSummary: String(virtualRegression.diffSummary || '').trim(),
            },
        }
        : await stageKbApplyOnBranch({
            cwd: process.cwd(),
            facilityId,
            chunkId,
            targetChunkId,
            additions,
        });
    const applyResult = {
        mode: 'branch_worktree',
        facilityId,
        targetChunkId,
        additions,
        branchName: String(branchStage.branchName || '').trim(),
        worktreePath: String(branchStage.worktreePath || '').trim(),
        commitSha: String(branchStage.commitResult && branchStage.commitResult.commitSha || '').trim(),
        changedFiles: Array.isArray(branchStage.commitResult && branchStage.commitResult.changedFiles)
            ? branchStage.commitResult.changedFiles
            : [],
        diffSummary: String(branchStage.commitResult && branchStage.commitResult.diffSummary || '').trim(),
        stagedAt: String(branchStage.stagedAt || '').trim(),
    };
    const nextChunkExecution = {
        ...previousChunkExecution,
        facilityId,
        chunkId,
        action: 'ブランチへ積む',
        executedAt: new Date().toISOString(),
        status: 'staged_on_branch',
        applyResult,
        queueSource: 'web-admin-apply',
    };
    const nextChunkExecutions = {
        ...previousChunkExecutions,
        [chunkId]: nextChunkExecution,
    };
    saveOperatorReviewExecutionState(facilityId, {
        facilityId,
        executedAt: new Date().toISOString(),
        queuedAt: String(previousExecutionState.queuedAt || ''),
        chunks: nextChunkExecutions,
        results: Array.isArray(previousExecutionState.results) ? previousExecutionState.results : [],
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_apply.branch_staged',
        entityType: 'kb_apply_execution',
        entityId: String(chunkId || '').trim(),
        actor: 'web_admin_apply',
        payload: {
            chunkId: String(chunkId || '').trim(),
            applySource: String(previousChunkExecution.applySource || '').trim(),
            execution: nextChunkExecution,
        },
    });
    return nextChunkExecution;
}

async function stageAdminConfirmedChunkOnBranch({ facilityId, chunkId }) {
    const previousExecutionState = getOperatorReviewExecutionState(facilityId) || {};
    const previousChunkExecutions = previousExecutionState.chunks && typeof previousExecutionState.chunks === 'object'
        ? previousExecutionState.chunks
        : {};
    const previousChunkExecution = previousChunkExecutions[chunkId] && typeof previousChunkExecutions[chunkId] === 'object'
        ? previousChunkExecutions[chunkId]
        : null;
    if (previousChunkExecution && String(previousChunkExecution.status || '') === 'staged_on_branch') {
        return previousChunkExecution;
    }
    if (!previousChunkExecution || String(previousChunkExecution.status || '') !== 'awaiting_apply') {
        throw new Error('No admin-confirmed apply state awaiting apply');
    }
    const additions = Array.isArray(previousChunkExecution.proposedChunkspecAdditions)
        ? previousChunkExecution.proposedChunkspecAdditions.map((item) => String(item || '').trim()).filter(Boolean)
        : [];
    if (additions.length === 0) {
        throw new Error('No proposed KB additions found. Run regression and confirm additions first');
    }
    const reviewItem = getKbReviewItem(facilityId, chunkId);
    if (!reviewItem) {
        throw new Error('KB review item not found');
    }
    const targetChunkId = String(
        previousChunkExecution.targetChunkId ||
        (previousChunkExecution.regressionResult && previousChunkExecution.regressionResult.targetChunkId) ||
        String(reviewItem.sourceChunkIds || '')
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean)[0] || ''
    ).trim();
    if (!targetChunkId) {
        throw new Error('Target chunk for apply not found');
    }
    const virtualRegression = previousChunkExecution.regressionResult && previousChunkExecution.regressionResult.virtualRegression && typeof previousChunkExecution.regressionResult.virtualRegression === 'object'
        ? previousChunkExecution.regressionResult.virtualRegression
        : {};
    const canReuseVirtualBranch =
        String(virtualRegression.mode || '').trim() === 'branch_worktree' &&
        String(virtualRegression.targetChunkId || '').trim() === targetChunkId &&
        String(virtualRegression.branchName || '').trim();
    const branchStage = canReuseVirtualBranch
        ? {
            branchName: String(virtualRegression.branchName || '').trim(),
            worktreePath: String(virtualRegression.worktreePath || '').trim(),
            stagedAt: String(virtualRegression.stagedAt || '').trim(),
            commitResult: {
                commitSha: String(virtualRegression.commitSha || '').trim(),
                changedFiles: Array.isArray(virtualRegression.changedFiles) ? virtualRegression.changedFiles : [],
                diffSummary: String(virtualRegression.diffSummary || '').trim(),
            },
        }
        : await stageKbApplyOnBranch({
            cwd: process.cwd(),
            facilityId,
            chunkId,
            targetChunkId,
            additions,
        });
    const applyResult = {
        mode: 'branch_worktree',
        facilityId,
        targetChunkId,
        additions,
        branchName: String(branchStage.branchName || '').trim(),
        worktreePath: String(branchStage.worktreePath || '').trim(),
        commitSha: String(branchStage.commitResult && branchStage.commitResult.commitSha || '').trim(),
        changedFiles: Array.isArray(branchStage.commitResult && branchStage.commitResult.changedFiles)
            ? branchStage.commitResult.changedFiles
            : [],
        diffSummary: String(branchStage.commitResult && branchStage.commitResult.diffSummary || '').trim(),
        stagedAt: String(branchStage.stagedAt || '').trim(),
    };
    const nextChunkExecution = {
        ...previousChunkExecution,
        facilityId,
        chunkId,
        action: 'ブランチへ積む',
        executedAt: new Date().toISOString(),
        status: 'staged_on_branch',
        applyResult,
        queueSource: 'web-admin-apply',
        applySource: String(previousChunkExecution.applySource || 'admin_confirmed'),
    };
    const nextChunkExecutions = {
        ...previousChunkExecutions,
        [chunkId]: nextChunkExecution,
    };
    saveOperatorReviewExecutionState(facilityId, {
        facilityId,
        executedAt: new Date().toISOString(),
        queuedAt: String(previousExecutionState.queuedAt || ''),
        chunks: nextChunkExecutions,
        results: Array.isArray(previousExecutionState.results) ? previousExecutionState.results : [],
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_apply.branch_staged',
        entityType: 'kb_apply_execution',
        entityId: String(chunkId || '').trim(),
        actor: 'web_admin_apply',
        payload: {
            chunkId: String(chunkId || '').trim(),
            applySource: String(previousChunkExecution.applySource || 'admin_confirmed').trim(),
            execution: nextChunkExecution,
        },
    });
    return nextChunkExecution;
}

function pruneConversationStore(ts) {
    const now = Number.isFinite(ts) ? ts : nowMs();
    for (const [key, value] of conversationStore.entries()) {
        const lastAccess = value && Number(value.lastAccess);
        if (!Number.isFinite(lastAccess) || now - lastAccess > SESSION_TTL_MS) {
            conversationStore.delete(key);
        }
    }
    while (conversationStore.size > SESSION_MAX) {
        const firstKey = conversationStore.keys().next().value;
        if (!firstKey) break;
        conversationStore.delete(firstKey);
    }
}

function getSessionMeta(sessionId, ts) {
    if (!sessionId) return {};
    const hit = conversationStore.get(sessionId);
    if (!hit || typeof hit !== 'object') return {};
    if (!hit.meta || typeof hit.meta !== 'object') return {};
    conversationStore.set(sessionId, { ...hit, lastAccess: ts });
    return hit.meta;
}

function setSessionMeta(sessionId, meta, ts) {
    if (!sessionId || !meta || typeof meta !== 'object') return;
    conversationStore.set(sessionId, { meta, lastAccess: ts });
    pruneConversationStore(ts);
}

function appendConversationTurn(history, query, result) {
    const base = Array.isArray(history) ? history : [];
    const next = [
        ...base,
        {
            user: String(query || ''),
            assistant: result && typeof result.answer === 'string' ? result.answer : '',
            decision_type: result && typeof result.decision_type === 'string' ? result.decision_type : '',
        },
    ];
    return next.slice(-SESSION_HISTORY_MAX_TURNS);
}

function sendJson(res, status, obj) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end(JSON.stringify(obj));
}

async function forwardExecuteApproval({ facilityId }) {
    const res = await fetch(`http://${HOST}:${PORT}/operator-review/batch/execute-approval`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({ facilityId }),
    });
    const payload = await res.json().catch(() => ({}));
    return {
        ok: res.ok,
        status: res.status,
        payload,
    };
}

async function forwardNotifySlack({ facilityId }) {
    const res = await fetch(`http://${HOST}:${PORT}/operator-review/batch/notify-slack`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({ facilityId }),
    });
    const payload = await res.json().catch(() => ({}));
    return {
        ok: res.ok,
        status: res.status,
        payload,
    };
}

const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
        });
        res.end();
        return;
    }

    if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, { ok: true });
        return;
    }

    if (req.method === 'GET' && url.pathname === '/healthz') {
        const actual = buildActualRuntime();
        const expect = buildExpectedRuntimeFromEnv();
        sendJson(res, 200, {
            ok: true,
            runtime: {
                cwd: actual.cwd,
                app_js: actual.app_js,
                answerer_js: actual.answerer_js,
            },
            indexPath: actual.indexPath,
            embedder: actual.embedder,
            expect,
            started_at: STARTED_AT,
        });
        return;
    }

    if (req.method === 'GET' && url.pathname === '/operator/kb/review/questions') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getOperatorReviewQuestions(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && url.pathname === '/operator/faq/proposals') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getOperatorFaqProposals(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && (url.pathname === '/admin/triage/questions' || url.pathname === '/admin/kb/triage/questions')) {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getAdminTriageQuestions(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && (url.pathname === '/admin/review/chunks' || url.pathname === '/admin/kb/review/chunks')) {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getAdminReviewChunks(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && (url.pathname === '/admin/apply/chunks' || url.pathname === '/admin/kb/apply/chunks')) {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getAdminApplyChunks(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/home/summary') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const config = getOperatorReviewConfig(facilityId);
        if (!config) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        const triage = getAdminTriageQuestions(facilityId);
        const review = getAdminReviewChunks(facilityId);
        const apply = getAdminApplyChunks(facilityId);
        const faq = buildFaqAdminSummary(facilityId);
        const operatorKb = getOperatorReviewQuestions(facilityId);
        const batch = getOperatorReviewBatchStatus(facilityId);
        const notificationState = getOperatorReviewNotificationState(facilityId);
        const pendingTriage = Array.isArray(triage && triage.questions)
            ? triage.questions.filter((item) => isUnresolvedAdminDecision(item.adminDecision)).length
                : 0;
        const actionableReview = Array.isArray(review && review.chunks)
            ? review.chunks.filter((item) => ['pending_review', 'considering_issue'].includes(String(item.reviewStatus || ''))).length
            : 0;
        const actionableApply = Array.isArray(apply && apply.chunks)
            ? apply.chunks.filter((item) => ['awaiting_apply', 'regression_failed'].includes(String(item.reviewStatus || ''))).length
            : 0;
        sendJson(res, 200, {
            facilityId,
            title: 'GNSN Admin Home',
            links: {
                adminTriage: String(config.adminTriageSourcePath || ''),
                adminReview: String(config.adminReviewSourcePath || ''),
                adminApply: String(config.adminApplySourcePath || ''),
                adminFaq: String(config.adminFaqSourcePath || ''),
                operatorKbReview: String(config.operatorKbReviewSourcePath || ''),
                operatorFaq: String(config.operatorFaqSourcePath || ''),
            },
            triage: {
                total: Number(triage && triage.total) || 0,
                pending: pendingTriage,
                nextIndex: Number(triage && triage.nextIndex) || 0,
            },
            review: {
                total: Number(review && review.total) || 0,
                actionable: actionableReview,
                nextIndex: Number(review && review.nextIndex) || 0,
            },
            apply: {
                total: Number(apply && apply.total) || 0,
                actionable: actionableApply,
                nextIndex: Number(apply && apply.nextIndex) || 0,
            },
            faq: {
                total: Number(faq && faq.key && faq.key.total || 0) + Number(faq && faq.document && faq.document.total || 0),
                actionable: Number(faq && faq.key && faq.key.pending || 0)
                    + Number(faq && faq.document && faq.document.considering || 0)
                    + Number(faq && faq.document && faq.document.applyPending || 0),
            },
            operator: {
                kbPending: Array.isArray(operatorKb && operatorKb.questions)
                    ? operatorKb.questions.filter((item) => String(item && item.status || '').trim() !== 'answered').length
                    : 0,
                faqPending: Number(faq && faq.document && faq.document.operatorPending || 0),
            },
            batch: batch ? {
                answeredCount: Number(batch.answeredCount) || 0,
                shouldTrigger: Boolean(batch.shouldTrigger),
                triggerReason: String(batch.triggerReason || ''),
            } : null,
            notification: notificationState ? {
                notifiedAt: String(notificationState.notifiedAt || ''),
                evaluationGeneratedAt: String(notificationState.evaluationGeneratedAt || ''),
                chunkCount: Array.isArray(notificationState.chunks) ? notificationState.chunks.length : 0,
            } : null,
        });
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/faq/summary') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = buildFaqAdminSummary(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/faq/triage/proposals') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getFaqTriageProposals(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/faq/key/proposals') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getFaqKeyProposals(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/faq/key/apply/proposals') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getFaqKeyProposals(facilityId, ['approved']);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/faq/document/proposals') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getFaqDocumentProposals(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/faq/document/considering_issue/session') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        const proposalId = String(url.searchParams.get('proposalId') || '').trim();
        const sessionId = String(url.searchParams.get('sessionId') || '').trim();
        if (!facilityId || !proposalId) {
            sendJson(res, 400, { error: 'Missing required fields' });
            return;
        }
        try {
            const payload = ensureConsideringIssueSession({ facilityId, proposalId, sessionId });
            sendJson(res, 200, payload);
        } catch (error) {
            sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Failed to load session' });
        }
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/faq/document/apply/proposals') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getFaqDocumentApplyProposals(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'POST' && (url.pathname === '/admin/triage/reconsider' || url.pathname === '/admin/kb/triage/reconsider')) {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            if (!facilityId) {
                sendJson(res, 400, { error: 'Missing facilityId' });
                return;
            }
            try {
                const queued = getQueuedAdminTriageQuestions(facilityId);
                if (!queued.length) {
                    sendJson(res, 200, { ok: true, facilityId, processed: 0, suggestions: [] });
                    return;
                }
                // Triage reconsideration is intentionally serialized.
                // One item at a time keeps Codex CLI latency predictable and
                // makes running/suggested transitions observable in the admin UI.
                const maxItems = 1;
                const scheduled = [];
                for (const question of queued.slice(0, maxItems)) {
                    markAdminTriageReconsiderationRunning({
                        facilityId,
                        id: question.id,
                    });
                    const child = spawn(
                        process.execPath,
                        [
                            path.resolve(__dirname, './adminTriageReconsiderTask.js'),
                            facilityId,
                            question.id,
                        ],
                        {
                            cwd: path.resolve(__dirname, '..'),
                            detached: true,
                            stdio: 'ignore',
                            env: process.env,
                        }
                    );
                    child.unref();
                    scheduled.push({
                        id: question.id,
                        topic: question.topic,
                        chunks: question.chunks,
                        reconsiderationStatus: 'running',
                    });
                }
                sendJson(res, 200, {
                    ok: true,
                    facilityId,
                    processed: scheduled.length,
                    remaining: Math.max(0, queued.length - scheduled.length),
                    suggestions: scheduled,
                });
            } catch (error) {
                sendJson(res, 500, {
                    error: error && error.message ? String(error.message) : 'Reconsideration failed',
                });
            }
        });
        return;
    }

    if (req.method === 'GET' && url.pathname === '/operator-review/batch') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getOperatorReviewBatchStatus(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Unknown facilityId' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'GET' && url.pathname === '/operator-review/execution') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        if (!facilityId) {
            sendJson(res, 400, { error: 'Missing facilityId' });
            return;
        }
        const payload = getOperatorReviewExecutionState(facilityId);
        if (!payload) {
            sendJson(res, 404, { error: 'Execution state not found' });
            return;
        }
        sendJson(res, 200, payload);
        return;
    }

    if (req.method === 'POST' && url.pathname === '/operator/kb/review/answer') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const id = String(parsed.id || '').trim();
            const status = String(parsed.status || '').trim();
            const answer = String(parsed.answer || '');
            if (!facilityId || !id || !status) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = saveOperatorReviewAnswer({ facilityId, id, status, answer });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Save failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/operator/faq/proposal') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const proposalId = String(parsed.proposalId || '').trim();
            const draftText = String(parsed.draftText || '');
            if (!facilityId || !proposalId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = saveOperatorFaqProposal({ facilityId, proposalId, draftText });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Save failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && (url.pathname === '/admin/triage/decision' || url.pathname === '/admin/kb/triage/decision')) {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const id = String(parsed.id || '').trim();
            const adminDecision = String(parsed.adminDecision || '').trim();
            const adminNote = String(parsed.adminNote || '');
            if (!facilityId || !id || !adminDecision) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = saveAdminTriageDecision({ facilityId, id, adminDecision, adminNote });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Save failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && (url.pathname === '/admin/review/action' || url.pathname === '/admin/kb/review/action')) {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            const action = String(parsed.action || '').trim();
            const note = String(parsed.note || '');
            if (!facilityId || !chunkId || !action) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            if (!['運営確認へ回す', 'KB確定でapplyへ送る', '継続検討', '却下', '追記', '差し戻し'].includes(action)) {
                sendJson(res, 400, { error: 'Invalid action' });
                return;
            }
            try {
                const reviewState = getAdminReviewChunks(facilityId);
                const reviewChunk = reviewState && Array.isArray(reviewState.chunks)
                    ? reviewState.chunks.find((item) => String(item.chunkId || '').trim() === chunkId)
                    : null;
                if (!reviewChunk) {
                    sendJson(res, 404, { error: 'Unknown chunkId' });
                    return;
                }
                const normalizedAction = action === '追記' || action === '差し戻し'
                    ? '継続検討'
                    : action;
                let result;
                if (normalizedAction === '運営確認へ回す') {
                    result = sendKbConsideringIssueToOperator({ facilityId, chunkId });
                } else if (normalizedAction === 'KB確定でapplyへ送る') {
                    result = sendKbReviewToApply({ facilityId, chunkId });
                } else if (normalizedAction === '継続検討') {
                    result = markKbReviewConsideringIssue({ facilityId, chunkId, note });
                } else {
                    result = rejectKbReviewItem({ facilityId, chunkId, note });
                }
                const payload = getAdminReviewChunks(facilityId);
                sendJson(res, 200, {
                    ok: true,
                    action: normalizedAction,
                    chunkId,
                    result,
                    review: payload,
                });
            } catch (error) {
                sendJson(res, 500, { error: error && error.message ? String(error.message) : 'Action failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && (url.pathname === '/admin/apply/action' || url.pathname === '/admin/kb/apply/action')) {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            const action = String(parsed.action || '').trim();
            const note = String(parsed.note || '');
            if (!facilityId || !chunkId || !action) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            if (!['反映', 'ブランチへ積む', '回帰テストを実施', '再検討へ戻す', '却下', '追記', '差し戻し', '派生論点を切り出す'].includes(action)) {
                sendJson(res, 400, { error: 'Invalid action' });
                return;
            }
            try {
                const applyState = getAdminApplyChunks(facilityId);
                const reviewChunk = applyState && Array.isArray(applyState.chunks)
                    ? applyState.chunks.find((item) => String(item.chunkId || '').trim() === chunkId)
                    : null;
                if (!reviewChunk) {
                    sendJson(res, 404, { error: 'Unknown chunkId' });
                    return;
                }
                const normalizedAction = action === '追記' || action === '差し戻し'
                    ? '再検討へ戻す'
                    : (action === '反映' ? 'ブランチへ積む' : action);
                if (normalizedAction === 'ブランチへ積む' && String(reviewChunk.reviewStatus || '') !== 'awaiting_apply') {
                    sendJson(res, 409, { error: 'ブランチへ積む処理は回帰テスト通過後のみ可能です' });
                    return;
                }
                let result;
                if (normalizedAction === '回帰テストを実施') {
                    const selectedModes = Array.isArray(parsed.selectedModes) ? parsed.selectedModes : [];
                    const customQuery = String(parsed.customQuery || '');
                    const regression = await runKbApplyRegression({
                        facilityId,
                        item: reviewChunk,
                        selectedModes,
                        customQuery,
                    });
                    const regressionResult = {
                        passed: Boolean(regression.result.passed),
                        summary: String(regression.result.summary || '').trim(),
                        failures: regression.result.queries
                            .filter((entry) => !entry.passed)
                            .map((entry) => `[${entry.kind}] ${entry.query}: ${entry.failureReason || 'unknown'}`),
                    };
                    const regressionAnalysis = {
                        summary: String(regression.result.summary || '').trim(),
                        facts: Array.isArray(regression.result.facts) ? regression.result.facts : [],
                        hypotheses: Array.isArray(regression.result.hypotheses) ? regression.result.hypotheses : [],
                        treatments: Array.isArray(regression.result.treatments) ? regression.result.treatments : [],
                    };
                    saveKbApplyReviewResult({
                        facilityId,
                        chunkId,
                        customQuery,
                        selectedModes,
                        result: regression.result,
                        userMessage: regression.userMessage,
                        assistantMessage: regression.assistantMessage,
                    });
                    const nextStatus = String(reviewChunk.execution && reviewChunk.execution.applySource || '') === 'admin_confirmed'
                        ? 'awaiting_apply'
                        : (regression.result.passed ? 'awaiting_apply' : 'regression_failed');
                    result = updateKbExecutionStatus({
                        facilityId,
                        chunkId,
                        action: '回帰テストを実施',
                        status: nextStatus,
                        note: note || String(reviewChunk.execution && reviewChunk.execution.note || ''),
                        extra: {
                            regressionPlan: {
                                facilityId,
                                generatedAt: regression.result.executedAt,
                                topics: [{
                                    topic: String(reviewChunk.topic || '').trim(),
                                    targetChunkIds: String(reviewChunk.sourceChunkIds || '').split(',').map((value) => value.trim()).filter(Boolean),
                                    queries: regression.result.queries.map((entry) => ({ kind: entry.kind, query: entry.query })),
                                }],
                            },
                            regressionResult,
                            regressionAnalysis,
                            targetChunkId: String(regression.result.targetChunkId || '').trim(),
                            proposedChunkspecAdditions: Array.isArray(regression.result.proposedChunkspecAdditions)
                                ? regression.result.proposedChunkspecAdditions
                                : [],
                            applySource: String(reviewChunk.execution && reviewChunk.execution.applySource || 'admin_confirmed'),
                        },
                    });
                } else if (normalizedAction === 'ブランチへ積む') {
                    if (String(reviewChunk.execution && reviewChunk.execution.applySource || '') === 'admin_confirmed') {
                        result = await stageAdminConfirmedChunkOnBranch({ facilityId, chunkId });
                    } else {
                        result = await stageApprovedChunkOnBranch({ facilityId, chunkId });
                    }
                } else if (normalizedAction === '再検討へ戻す') {
                    result = markKbReviewConsideringIssue({ facilityId, chunkId, note });
                } else if (normalizedAction === '派生論点を切り出す') {
                    result = cutKbApplyFollowup({
                        facilityId,
                        chunkId,
                        item: reviewChunk,
                        note,
                    });
                } else {
                    result = rejectKbReviewItem({ facilityId, chunkId, note });
                }
                const payload = getAdminApplyChunks(facilityId);
                sendJson(res, 200, {
                    ok: true,
                    action: normalizedAction,
                    chunkId,
                    result,
                    review: payload,
                });
            } catch (error) {
                sendJson(res, 500, { error: error && error.message ? String(error.message) : 'Action failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/kb/apply/message') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            const message = String(parsed.message || '').trim();
            if (!facilityId || !chunkId || !message) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const applyState = getAdminApplyChunks(facilityId);
                const reviewChunk = applyState && Array.isArray(applyState.chunks)
                    ? applyState.chunks.find((item) => String(item.chunkId || '').trim() === chunkId)
                    : null;
                if (!reviewChunk) {
                    sendJson(res, 404, { error: 'Unknown chunkId' });
                    return;
                }
                const afterUser = appendKbApplyReviewMessage({
                    facilityId,
                    chunkId,
                    role: 'user',
                    content: message,
                });
                const agent = await runKbApplyReviewAgent({
                    item: reviewChunk,
                    latestResult: reviewChunk.applyLatestResult || null,
                    messages: afterUser.messages,
                });
                const assistantText = agent.ok && String(agent.content || '').trim()
                    ? agent.content
                    : agent.error === 'codex_auth_unavailable'
                        ? 'Codex を起動できませんでした。回帰ログの所見はメモ欄に直接残してください。'
                        : `分析を実行できませんでした: ${agent.error || 'unknown_error'}`;
                appendKbApplyReviewMessage({
                    facilityId,
                    chunkId,
                    role: 'assistant',
                    content: assistantText,
                });
                sendJson(res, 200, {
                    ok: true,
                    chunkId,
                    review: getAdminApplyChunks(facilityId),
                });
            } catch (error) {
                sendJson(res, 500, { error: error && error.message ? String(error.message) : 'Message failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/faq/key/action') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const proposalId = String(parsed.proposalId || '').trim();
            const action = String(parsed.action || '').trim();
            const note = String(parsed.note || '');
            if (!facilityId || !proposalId || !action) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = saveFaqKeyProposalAction({ facilityId, proposalId, action, note });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Action failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/faq/key/apply/action') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const proposalId = String(parsed.proposalId || '').trim();
            if (!facilityId || !proposalId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = saveFaqKeyProposalAction({ facilityId, proposalId, action: '反映', note: '' });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Action failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/faq/document/considering_issue/message') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const proposalId = String(parsed.proposalId || '').trim();
            const sessionId = String(parsed.sessionId || '').trim();
            const message = String(parsed.message || '').trim();
            if (!facilityId || !proposalId || !message) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const afterUser = appendConsideringIssueMessage({
                    facilityId,
                    proposalId,
                    sessionId,
                    role: 'user',
                    content: message,
                });
                const proposal = getFaqDocumentProposalById(facilityId, proposalId);
                const agent = await runFaqConsideringIssueAgent({
                    proposal,
                    messages: afterUser.session.messages,
                });
                const assistantText = agent.ok && String(agent.content || '').trim()
                    ? agent.content
                    : agent.error === 'codex_auth_unavailable'
                        ? '内部アシスタントを起動できませんでした。Codex 認証が未設定です。problem statement を直接編集するか、そのまま operator へ送ってください。'
                        : `調査を実行できませんでした: ${agent.error || 'unknown_error'}`;
                const afterAssistant = appendConsideringIssueMessage({
                    facilityId,
                    proposalId,
                    sessionId: afterUser.session.sessionId,
                    role: 'assistant',
                    content: assistantText,
                });
                sendJson(res, 200, {
                    proposal: afterAssistant.proposal,
                    sessionId: afterAssistant.session.sessionId,
                    session: afterAssistant.session,
                });
            } catch (error) {
                sendJson(res, 500, { error: error && error.message ? String(error.message) : 'Message failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/faq/document/considering_issue/problem_statement') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const proposalId = String(parsed.proposalId || '').trim();
            const problemStatement = String(parsed.problemStatement || '');
            if (!facilityId || !proposalId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = updateFaqProblemStatement({ facilityId, proposalId, problemStatement });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Save failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/faq/document/considering_issue/send_to_operator') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const proposalId = String(parsed.proposalId || '').trim();
            if (!facilityId || !proposalId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = sendFaqDocumentToOperator({ facilityId, proposalId });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Send failed' });
            }
        });
        return;
    }

    if (req.method === 'GET' && url.pathname === '/admin/kb/review/considering_issue/session') {
        const facilityContext = detectFacilityContext(req, url);
        const facilityId = String(url.searchParams.get('facilityId') || facilityContext.facility_id || '').trim();
        const chunkId = String(url.searchParams.get('chunkId') || '').trim();
        const sessionId = String(url.searchParams.get('sessionId') || '').trim();
        const note = String(url.searchParams.get('note') || '').trim();
        if (!facilityId || !chunkId) {
            sendJson(res, 400, { error: 'Missing required fields' });
            return;
        }
        try {
            const executionState = getOperatorReviewExecutionState(facilityId) || {};
            const executionChunks = executionState.chunks && typeof executionState.chunks === 'object'
                ? executionState.chunks
                : {};
            const currentExecution = executionChunks[chunkId] && typeof executionChunks[chunkId] === 'object'
                ? executionChunks[chunkId]
                : {};
            const currentStatus = String(currentExecution.status || '').trim();
            if (!currentStatus || ['pending_review', 'considering_issue', 'continued', 'redesigned'].includes(currentStatus)) {
                markKbReviewConsideringIssue({ facilityId, chunkId, note });
            }
            const payload = ensureKbConsideringIssueSession({ facilityId, chunkId, sessionId });
            sendJson(res, 200, payload);
        } catch (error) {
            sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Failed to load session' });
        }
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/kb/review/considering_issue/message') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            const sessionId = String(parsed.sessionId || '').trim();
            const message = String(parsed.message || '').trim();
            if (!facilityId || !chunkId || !message) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const afterUser = appendKbConsideringIssueMessage({
                    facilityId,
                    chunkId,
                    sessionId,
                    role: 'user',
                    content: message,
                });
                if (String(process.env.KB_CONSIDERING_ISSUE_ENABLE_CODEX || '') === '1') {
                    const pending = appendKbConsideringIssueMessage({
                        facilityId,
                        chunkId,
                        sessionId: afterUser.session.sessionId,
                        role: 'assistant',
                        content: 'Codex が確認中です。数十秒かかる場合があります。',
                    });
                    sendJson(res, 200, {
                        item: pending.item,
                        record: pending.record,
                        sessionId: pending.session.sessionId,
                        session: pending.session,
                    });
                    void (async () => {
                        try {
                            const agent = await runKbConsideringIssueAgent({
                                item: afterUser.item,
                                record: afterUser.record,
                                messages: afterUser.session.messages,
                            });
                            const assistantText = agent.ok && String(agent.content || '').trim()
                                ? agent.content
                                : agent.error === 'codex_auth_unavailable'
                                    ? '内部アシスタントを起動できませんでした。Codex 認証が未設定です。problem statement を直接編集するか、そのまま operator へ送ってください。'
                                    : `調査を実行できませんでした: ${agent.error || 'unknown_error'}`;
                            appendKbConsideringIssueMessage({
                                facilityId,
                                chunkId,
                                sessionId: afterUser.session.sessionId,
                                role: 'assistant',
                                content: assistantText,
                                proposal: agent && agent.proposal ? agent.proposal : null,
                            });
                        } catch (_) {
                            appendKbConsideringIssueMessage({
                                facilityId,
                                chunkId,
                                sessionId: afterUser.session.sessionId,
                                role: 'assistant',
                                content: '調査を実行できませんでした: background_execution_failed',
                            });
                        }
                    })();
                    return;
                }
                const afterAssistant = appendKbConsideringIssueMessage({
                    facilityId,
                    chunkId,
                    sessionId: afterUser.session.sessionId,
                    role: 'assistant',
                    content: 'この環境では内部アシスタントを自動起動していません。problem statement を直接編集するか、そのまま operator へ送ってください。必要ならこの欄に仮説や確認観点だけ追記してください。',
                });
                sendJson(res, 200, {
                    item: afterAssistant.item,
                    record: afterAssistant.record,
                    sessionId: afterAssistant.session.sessionId,
                    session: afterAssistant.session,
                });
            } catch (error) {
                sendJson(res, 500, { error: error && error.message ? String(error.message) : 'Message failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/kb/review/considering_issue/problem_statement') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            const problemStatement = String(parsed.problemStatement || '');
            if (!facilityId || !chunkId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = updateKbProblemStatement({ facilityId, chunkId, problemStatement });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Save failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/kb/review/considering_issue/send_to_operator') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            if (!facilityId || !chunkId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = sendKbConsideringIssueToOperator({ facilityId, chunkId });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Send failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/kb/review/considering_issue/send_to_apply') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            if (!facilityId || !chunkId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = sendKbReviewToApply({ facilityId, chunkId });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Send failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/kb/review/considering_issue/reject') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            const note = String(parsed.note || '').trim();
            if (!facilityId || !chunkId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = rejectKbReviewItem({ facilityId, chunkId, note });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Reject failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/kb/review/considering_issue/recreate') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const chunkId = String(parsed.chunkId || '').trim();
            const draft = parsed.recreateTaskDraft && typeof parsed.recreateTaskDraft === 'object'
                ? parsed.recreateTaskDraft
                : null;
            const note = String(parsed.note || '').trim();
            const problemStatement = String(parsed.problemStatement || '').trim();
            if (!facilityId || !chunkId) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = recreateKbReviewItem({
                    facilityId,
                    chunkId,
                    draft,
                    note,
                    problemStatement,
                });
                const payload = ensureKbConsideringIssueSession({
                    facilityId,
                    chunkId: result.newChunkId,
                    sessionId: '',
                });
                sendJson(res, 200, {
                    ok: true,
                    oldChunkId: chunkId,
                    newChunkId: result.newChunkId,
                    created: result.created,
                    item: payload.item,
                    record: payload.record,
                    sessionId: payload.session.sessionId,
                    session: payload.session,
                });
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Recreate failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/faq/document/apply/action') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            const proposalId = String(parsed.proposalId || '').trim();
            const action = String(parsed.action || '').trim();
            const note = String(parsed.note || '');
            const answerText = String(parsed.answerText || '');
            const queryTopicKeys = Array.isArray(parsed.queryTopicKeys) ? parsed.queryTopicKeys : [];
            const derivedTopicKeys = Array.isArray(parsed.derivedTopicKeys) ? parsed.derivedTopicKeys : [];
            if (!facilityId || !proposalId || !action) {
                sendJson(res, 400, { error: 'Missing required fields' });
                return;
            }
            try {
                const result = saveFaqDocumentApplyAction({
                    facilityId,
                    proposalId,
                    action,
                    note,
                    answerText,
                    queryTopicKeys,
                    derivedTopicKeys,
                });
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Action failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/admin/home/notify') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                parsed = {};
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            if (!facilityId) {
                sendJson(res, 400, { error: 'Missing facilityId' });
                return;
            }
            try {
                await fetch(`http://${HOST}:${PORT}/operator-review/batch/evaluate`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json; charset=utf-8',
                    },
                    body: JSON.stringify({ facilityId, force: true }),
                });
                clearOperatorReviewNotificationState(facilityId);
                const notified = await forwardNotifySlack({ facilityId });
                sendJson(res, notified.status, notified.payload);
            } catch (error) {
                sendJson(res, 500, { error: error && error.message ? String(error.message) : 'Notify failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/operator-review/batch/mark-evaluated') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            if (!facilityId) {
                sendJson(res, 400, { error: 'Missing facilityId' });
                return;
            }
            try {
                const batchStatus = getOperatorReviewBatchStatus(facilityId);
                if (!batchStatus) {
                    sendJson(res, 404, { error: 'Unknown facilityId' });
                    return;
                }
                const result = markOperatorReviewBatchEvaluated(facilityId, batchStatus);
                sendJson(res, 200, result);
            } catch (error) {
                sendJson(res, 400, { error: error && error.message ? String(error.message) : 'Mark failed' });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/operator-review/batch/notify-slack') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            if (!facilityId) {
                sendJson(res, 400, { error: 'Missing facilityId' });
                return;
            }
            const batchStatus = getOperatorReviewBatchStatus(facilityId);
            if (!batchStatus) {
                sendJson(res, 404, { error: 'Unknown facilityId' });
                return;
            }
            const evaluation = getOperatorReviewEvaluation(facilityId);
            const notificationState = getOperatorReviewNotificationState(facilityId);
            const effectiveBatchStatus = resolveEffectiveOperatorReviewBatchStatus(facilityId);
            if (!effectiveBatchStatus.shouldTrigger && !evaluation) {
                sendJson(res, 200, { ok: true, skipped: true, reason: 'not_ready', batchStatus });
                return;
            }
            if (
                evaluation &&
                notificationState &&
                String(notificationState.evaluationGeneratedAt || '') === String(evaluation.generatedAt || '') &&
                (
                    String(notificationState && notificationState.slackMessage && notificationState.slackMessage.threadTs || '').trim() ||
                    (
                        Array.isArray(notificationState.chunks) &&
                        notificationState.chunks.some((item) => String(item && item.threadTs || '').trim())
                    )
                )
            ) {
                sendJson(res, 200, {
                    ok: true,
                    skipped: true,
                    reason: 'already_notified',
                    notificationState,
                });
                return;
            }
            const chunkEntries = buildChunkReviewEntries({
                batchStatus: effectiveBatchStatus,
                evaluation,
            });
            if (chunkEntries.length === 0) {
                sendJson(res, 200, {
                    ok: true,
                    skipped: true,
                    reason: 'no_review_targets',
                });
                return;
            }
            const payload = buildAdminReviewSlackPayload({
                facilityId,
                mentionUserId: SLACK_MENTION_USER_ID,
                chunkEntries,
            });
            const notifyResult = await postSlackNotification({
                ...payload,
                channel: SLACK_CHANNEL_ID,
            });
            if (notifyResult && notifyResult.ok && notifyResult.ts) {
                const previousNotificationState = getOperatorReviewNotificationState(facilityId);
                const previousHistory = Array.isArray(previousNotificationState && previousNotificationState.history)
                    ? previousNotificationState.history.filter((item) => item && typeof item === 'object')
                    : [];
                const nextHistory = [];
                if (previousNotificationState && Array.isArray(previousNotificationState.chunks) && previousNotificationState.chunks.length > 0) {
                    nextHistory.push({
                        notifiedAt: String(previousNotificationState.notifiedAt || ''),
                        evaluationGeneratedAt: String(previousNotificationState.evaluationGeneratedAt || ''),
                        batchStatus: previousNotificationState.batchStatus && typeof previousNotificationState.batchStatus === 'object'
                            ? previousNotificationState.batchStatus
                            : {},
                        chunks: previousNotificationState.chunks,
                    });
                }
                nextHistory.push(...previousHistory);
                saveOperatorReviewNotificationState(facilityId, {
                    facilityId,
                    notifiedAt: new Date().toISOString(),
                    evaluationGeneratedAt: evaluation && evaluation.generatedAt ? evaluation.generatedAt : '',
                    batchStatus: {
                        answeredCount: effectiveBatchStatus.answeredCount,
                        triggerReason: effectiveBatchStatus.triggerReason,
                        topics: effectiveBatchStatus.topics,
                        newAnswerIds: effectiveBatchStatus.newAnswerIds,
                    },
                    chunks: chunkEntries.map((item) => ({
                        chunkId: String(item.chunkId || ''),
                        topic: String(item.topic || ''),
                    })),
                    slackMessage: {
                        channel: String(notifyResult.channel || SLACK_CHANNEL_ID),
                        threadTs: String(notifyResult.ts || ''),
                    },
                    history: nextHistory.slice(0, 20),
                });
                clearOperatorReviewApprovalState(facilityId);
            }
            sendJson(res, 200, {
                ok: Boolean(notifyResult && notifyResult.ok),
                notifyResult,
                batchStatus: {
                    facilityId: effectiveBatchStatus.facilityId,
                    answeredCount: effectiveBatchStatus.answeredCount,
                    triggerReason: effectiveBatchStatus.triggerReason,
                    topics: effectiveBatchStatus.topics,
                },
                reviewTargetCount: chunkEntries.length,
            });
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/operator-review/batch/process-slack-reply') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            if (!facilityId) {
                sendJson(res, 400, { error: 'Missing facilityId' });
                return;
            }
            const notificationState = getOperatorReviewNotificationState(facilityId);
            const currentChunks = Array.isArray(notificationState && notificationState.chunks) ? notificationState.chunks : [];
            if (!notificationState || currentChunks.length === 0) {
                sendJson(res, 404, { error: 'No notification state found' });
                return;
            }
            const approvalState = getOperatorReviewApprovalState(facilityId) || {};
            const existingChunks = approvalState.chunks && typeof approvalState.chunks === 'object' ? approvalState.chunks : {};
            const nextChunks = { ...existingChunks };
            let updatedCount = 0;
            const channels = uniq(currentChunks.map((item) => String(item && item.channel || '').trim()).filter(Boolean));
            const slackHistoryFallback = new Map();
            for (const channel of channels) {
                const historyResult = await fetchSlackConversationHistory({ channel, limit: 300 });
                if (!historyResult.ok) continue;
                for (const message of historyResult.messages) {
                    const text = String(message && message.text || '').trim();
                    const ts = String(message && message.ts || '').trim();
                    if (!text || !ts) continue;
                    const match = text.match(/運営確認バッチ通知\s+(HKN[0-9A-Z-]+)/);
                    if (!match) continue;
                    const chunkId = String(match[1] || '').trim();
                    if (!chunkId) continue;
                    const entries = slackHistoryFallback.get(chunkId) || [];
                    entries.push({
                        chunkId,
                        topic: '',
                        channel,
                        threadTs: ts,
                        error: '',
                        ok: true,
                        notifiedAt: '',
                        evaluationGeneratedAt: '',
                        batchStatus: {},
                    });
                    slackHistoryFallback.set(chunkId, entries);
                }
            }
            const seenChunkIds = new Set();
            for (const notificationChunk of currentChunks) {
                const chunkId = String(notificationChunk && notificationChunk.chunkId || '').trim();
                if (!chunkId || seenChunkIds.has(chunkId)) continue;
                seenChunkIds.add(chunkId);
                const fallbackEntries = Array.isArray(slackHistoryFallback.get(chunkId)) ? slackHistoryFallback.get(chunkId) : [];
                const notificationEntries = [
                    ...getOperatorReviewNotificationChunkEntries(facilityId, chunkId),
                    ...fallbackEntries,
                ]
                    .filter((item) => String(item.channel || '').trim() && String(item.threadTs || '').trim())
                    .filter((item, index, arr) =>
                        arr.findIndex((other) =>
                            String(other.channel || '').trim() === String(item.channel || '').trim() &&
                            String(other.threadTs || '').trim() === String(item.threadTs || '').trim()
                        ) === index
                    )
                    .sort((a, b) => {
                        const at = String(a.notifiedAt || '').trim();
                        const bt = String(b.notifiedAt || '').trim();
                        if (at && bt) return bt.localeCompare(at);
                        if (at) return -1;
                        if (bt) return 1;
                        return String(b.threadTs || '').localeCompare(String(a.threadTs || ''));
                    });
                const existingChunkApproval = nextChunks[chunkId] && typeof nextChunks[chunkId] === 'object'
                    ? nextChunks[chunkId]
                    : {};
                const lastProcessedReplyTs = String(existingChunkApproval.lastProcessedReplyTs || '');
                const candidate = [];
                for (const entry of notificationEntries) {
                    const channel = String(entry.channel || '').trim();
                    const threadTs = String(entry.threadTs || '').trim();
                    if (!channel || !threadTs) continue;
                    const replyResult = await fetchSlackThreadReplies({ channel, threadTs });
                    if (!replyResult.ok) continue;
                    for (const message of replyResult.messages) {
                        if (String(message.ts || '') === threadTs) continue;
                        if (lastProcessedReplyTs && String(message.ts || '') <= lastProcessedReplyTs) continue;
                        if (String(message.user || '') !== SLACK_MENTION_USER_ID) continue;
                        const parsedDirective = parseApprovalDirective(message.text || '');
                        if (!parsedDirective) continue;
                        candidate.push({
                            ts: String(message.ts || ''),
                            text: String(message.text || ''),
                            parsed: parsedDirective,
                            channel,
                            threadTs,
                        });
                    }
                }
                candidate.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
                const latest = candidate.length ? candidate[candidate.length - 1] : null;
                if (!latest) continue;
                nextChunks[chunkId] = {
                    facilityId,
                    chunkId,
                    channel: latest.channel,
                    threadTs: latest.threadTs,
                    lastProcessedReplyTs: latest.ts,
                    action: latest.parsed.action,
                    approvalPrompt: latest.parsed.prompt,
                    rawText: latest.parsed.rawText,
                    processedAt: new Date().toISOString(),
                };
                updatedCount += 1;
            }
            if (updatedCount === 0) {
                sendJson(res, 200, { ok: true, skipped: true, reason: 'no_directive_reply' });
                return;
            }
            const nextApprovalState = {
                facilityId,
                processedAt: new Date().toISOString(),
                chunks: nextChunks,
            };
            saveOperatorReviewApprovalState(facilityId, nextApprovalState);
            sendJson(res, 200, {
                ok: true,
                approval: nextApprovalState,
                updatedCount,
            });
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/operator-review/batch/evaluate') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            if (!facilityId) {
                sendJson(res, 400, { error: 'Missing facilityId' });
                return;
            }
            try {
                const force = parsed && parsed.force === true;
                const batchStatus = force
                    ? getOperatorReviewForceBatchStatus(facilityId)
                    : getOperatorReviewBatchStatus(facilityId);
                if (!batchStatus) {
                    sendJson(res, 404, { error: 'Unknown facilityId' });
                    return;
                }
                if (!batchStatus.shouldTrigger) {
                    sendJson(res, 200, { ok: true, skipped: true, reason: 'not_ready', batchStatus });
                    return;
                }
                const evaluation = await evaluateOperatorReviewBatch({
                    facilityId,
                    batchStatus,
                });
                writeOperatorReviewEvaluationOutputs(facilityId, evaluation);
                upsertOperatorReviewFollowups(facilityId, evaluation.followupRows);
                const markResult = markOperatorReviewBatchEvaluated(facilityId, batchStatus);
                sendJson(res, 200, {
                    ok: true,
                    force,
                    evaluation: {
                        facilityId: evaluation.facilityId,
                        generatedAt: evaluation.generatedAt,
                        topics: Array.isArray(evaluation.topicEvaluations)
                            ? evaluation.topicEvaluations.map((item) => ({
                                topic: item.topic,
                                verdict: item.verdict,
                                remainingMissingPoints: item.remainingMissingPoints,
                                proposedChunkspecAdditions: item.proposedChunkspecAdditions,
                                followupQuestions: item.followupQuestions,
                            }))
                            : [],
                        followupCount: Array.isArray(evaluation.followupRows) ? evaluation.followupRows.length : 0,
                    },
                    markResult,
                });
            } catch (error) {
                sendJson(res, 500, {
                    error: error && error.message ? String(error.message) : 'Evaluation failed',
                });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/operator-review/batch/execute-approval') {
        let body = '';
        let bytes = 0;
        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });
        req.on('end', async () => {
            const facilityContext = detectFacilityContext(req, url);
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (_) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }
            const facilityId = String(parsed.facilityId || facilityContext.facility_id || '').trim();
            if (!facilityId) {
                sendJson(res, 400, { error: 'Missing facilityId' });
                return;
            }
            reviveStaleOperatorReviewQueuedActions(facilityId);
            const approvalChunks = getOperatorReviewApprovalChunks(facilityId)
                .filter((item) => String(item.action || '').trim());
            if (approvalChunks.length === 0) {
                sendJson(res, 404, { error: 'No approval state found' });
                return;
            }
            const notificationState = getOperatorReviewNotificationState(facilityId);
            if (!notificationState || !Array.isArray(notificationState.chunks) || notificationState.chunks.length === 0) {
                sendJson(res, 409, { error: 'Notification state not found' });
                return;
            }
            const batchStatus = resolveEffectiveOperatorReviewBatchStatus(facilityId);
            const evaluation = getOperatorReviewEvaluation(facilityId);
            if (!batchStatus || !evaluation) {
                sendJson(res, 404, { error: 'Batch/evaluation state not found' });
                return;
            }
            const executionDir = path.resolve(process.cwd(), 'scripts/_logs/operator_review');
            try {
                const previousExecution = getOperatorReviewExecutionState(facilityId) || {};
                const previousChunkExecutions = previousExecution.chunks && typeof previousExecution.chunks === 'object'
                    ? previousExecution.chunks
                    : {};
                const nextChunkExecutions = { ...previousChunkExecutions };
                const results = [];

                for (const approvalChunk of approvalChunks) {
                    const chunkId = String(approvalChunk.chunkId || '').trim();
                    const action = String(approvalChunk.action || '').trim();
                    const approvalChannel = String(approvalChunk.channel || '').trim();
                    const approvalThreadTs = String(approvalChunk.threadTs || '').trim();
                    if (!chunkId || !action || !approvalChannel || !approvalThreadTs) {
                        results.push({ chunkId, ok: false, error: 'Approval state is incomplete' });
                        continue;
                    }
                    const notificationChunk = {
                        chunkId,
                        channel: approvalChannel,
                        threadTs: approvalThreadTs,
                    };

                    if (action === '承認') {
                        const regressionPlan = await buildRegressionPlan({ facilityId, batchStatus, evaluation });
                        regressionPlan.topics = (Array.isArray(regressionPlan.topics) ? regressionPlan.topics : [])
                            .filter((topicPlan) => Array.isArray(topicPlan.targetChunkIds) && topicPlan.targetChunkIds.includes(chunkId));
                        const regressionResult = await runTargetedRegressionPlan({ facilityId, plan: regressionPlan });
                        const regressionAnalysis = await analyzeRegressionResult({
                            facilityId,
                            batchStatus,
                            evaluation,
                            regressionPlan,
                            regressionResult,
                        });
                        const regressionAnalysisOutputs = writeRegressionAnalysisOutputs(facilityId, regressionAnalysis);
                        const chunkExecution = {
                            facilityId,
                            chunkId,
                            action,
                            executedAt: new Date().toISOString(),
                            status: regressionResult.passed ? 'awaiting_apply' : 'regression_failed',
                            sourceApprovalTs: String(approvalChunk.lastProcessedReplyTs || ''),
                            regressionPlan,
                            regressionResult,
                            regressionAnalysis,
                            regressionAnalysisOutputs,
                        };
                        nextChunkExecutions[chunkId] = chunkExecution;
                        results.push({ chunkId, ok: true, execution: chunkExecution });
                        continue;
                    }

                    if (action === '反映') {
                        const previousChunkExecution = previousChunkExecutions[chunkId] && typeof previousChunkExecutions[chunkId] === 'object'
                            ? previousChunkExecutions[chunkId]
                            : null;
                        if (!previousChunkExecution || String(previousChunkExecution.status || '') !== 'awaiting_apply') {
                            results.push({ chunkId, ok: false, error: 'No approved regression state awaiting apply' });
                            continue;
                        }
                        if (!(previousChunkExecution.regressionResult && previousChunkExecution.regressionResult.passed)) {
                            results.push({ chunkId, ok: false, error: 'Regression result is not passing' });
                            continue;
                        }
                        const applyPlan = buildChunkApplyPlan({
                            batchStatus,
                            evaluation,
                            targetChunkId: chunkId,
                        });
                        const additions = Array.from(new Set(
                            applyPlan.flatMap((item) => Array.isArray(item.additions) ? item.additions : [])
                                .map((item) => String(item || '').trim())
                                .filter(Boolean)
                        ));
                        if (additions.length === 0) {
                            results.push({ chunkId, ok: false, error: 'No proposed KB additions found for this chunk' });
                            continue;
                        }
                        const branchStage = await stageKbApplyOnBranch({
                            cwd: process.cwd(),
                            facilityId,
                            chunkId,
                            targetChunkId: chunkId,
                            additions,
                        });
                        const applyResult = {
                            mode: 'branch_worktree',
                            facilityId,
                            targetChunkId: chunkId,
                            additions,
                            branchName: String(branchStage.branchName || '').trim(),
                            worktreePath: String(branchStage.worktreePath || '').trim(),
                            commitSha: String(branchStage.commitResult && branchStage.commitResult.commitSha || '').trim(),
                            changedFiles: Array.isArray(branchStage.commitResult && branchStage.commitResult.changedFiles)
                                ? branchStage.commitResult.changedFiles
                                : [],
                            diffSummary: String(branchStage.commitResult && branchStage.commitResult.diffSummary || '').trim(),
                            stagedAt: String(branchStage.stagedAt || '').trim(),
                        };
                        const chunkExecution = {
                            ...previousChunkExecution,
                            facilityId,
                            chunkId,
                            action: 'ブランチへ積む',
                            executedAt: new Date().toISOString(),
                            status: 'staged_on_branch',
                            sourceApprovalTs: String(approvalChunk.lastProcessedReplyTs || ''),
                            applyResult,
                        };
                        nextChunkExecutions[chunkId] = chunkExecution;
                        results.push({ chunkId, ok: true, execution: chunkExecution });
                        continue;
                    }

                    if (action === '追記' || action === '差し戻し') {
                        const reviewMode = action === '追記' ? 'continue_dialogue' : 'redesign';
                        const nextEvaluation = await evaluateOperatorReviewBatch({
                            facilityId,
                            batchStatus,
                            reviewMode,
                            reviewDirective: String(approvalChunk.approvalPrompt || ''),
                        });
                        writeOperatorReviewEvaluationOutputs(facilityId, nextEvaluation);
                        upsertOperatorReviewFollowups(facilityId, nextEvaluation.followupRows);
                        const chunkExecution = {
                            facilityId,
                            chunkId,
                            action,
                            executedAt: new Date().toISOString(),
                            status: action === '追記' ? 'continued' : 'redesigned',
                            sourceApprovalTs: String(approvalChunk.lastProcessedReplyTs || ''),
                            reviewMode,
                            reviewDirective: String(approvalChunk.approvalPrompt || ''),
                            evaluationGeneratedAt: nextEvaluation.generatedAt,
                        };
                        nextChunkExecutions[chunkId] = chunkExecution;
                        results.push({ chunkId, ok: true, execution: chunkExecution });
                        continue;
                    }

                    if (action === '運営確認へ回す') {
                        const chunkExecution = {
                            facilityId,
                            chunkId,
                            action,
                            executedAt: new Date().toISOString(),
                            status: 'awaiting_operator_review',
                            sourceApprovalTs: String(approvalChunk.lastProcessedReplyTs || ''),
                            note: String(approvalChunk.approvalPrompt || ''),
                        };
                        nextChunkExecutions[chunkId] = chunkExecution;
                        results.push({ chunkId, ok: true, execution: chunkExecution });
                        continue;
                    }

                    if (action === '却下') {
                        const chunkExecution = {
                            facilityId,
                            chunkId,
                            action,
                            executedAt: new Date().toISOString(),
                            status: 'stopped',
                            sourceApprovalTs: String(approvalChunk.lastProcessedReplyTs || ''),
                            note: String(approvalChunk.approvalPrompt || ''),
                        };
                        nextChunkExecutions[chunkId] = chunkExecution;
                        results.push({ chunkId, ok: true, execution: chunkExecution });
                        continue;
                    }

                    results.push({ chunkId, ok: false, error: `Unsupported action: ${action}` });
                }

                const executionState = {
                    facilityId,
                    executedAt: new Date().toISOString(),
                    chunks: nextChunkExecutions,
                    results,
                };
                saveOperatorReviewExecutionState(facilityId, executionState);
                clearOperatorReviewApprovalState(facilityId);
                sendJson(res, 200, { ok: true, execution: executionState });
            } catch (error) {
                sendJson(res, 500, {
                    error: error && error.message ? String(error.message) : 'Execution failed',
                });
            }
        });
        return;
    }

    if (req.method === 'POST' && url.pathname === '/chat') {
        let body = '';
        let bytes = 0;

        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > MAX_BODY_BYTES) {
                sendJson(res, 413, { error: 'Payload too large' });
                req.destroy();
                return;
            }
            body += chunk.toString('utf8');
        });

        req.on('end', async () => {
            let parsed;
            try {
                parsed = body ? JSON.parse(body) : {};
            } catch (e) {
                sendJson(res, 400, { error: 'Invalid JSON' });
                return;
            }

            const query = String(parsed.query || '').trim();
            const options = parsed.options && typeof parsed.options === 'object' ? parsed.options : {};
            const incomingMeta =
                options.conversation_meta && typeof options.conversation_meta === 'object'
                    ? options.conversation_meta
                    : {};
            const sessionId = incomingMeta && typeof incomingMeta.session_id === 'string'
                ? incomingMeta.session_id.trim()
                : '';
            const ts = nowMs();
            pruneConversationStore(ts);
            const storedMeta = getSessionMeta(sessionId, ts);
            const mergedMeta = {
                ...storedMeta,
                ...incomingMeta,
            };

            if (!query) {
                sendJson(res, 400, { error: 'Missing query in payload' });
                return;
            }

            try {
                const requestId = makeRequestId();
                const facilityContext = detectFacilityContext(req, url);
                const result = await answerQuery(query, {
                    ...options,
                    indexPath: facilityContext.index_path || options.indexPath,
                    facility_context: facilityContext,
                    conversation_meta: mergedMeta,
                    __server_runtime: {
                        cwd: process.cwd(),
                        app_js: path.resolve(__filename),
                    },
                });
                if (sessionId && result && result.conversation_meta && typeof result.conversation_meta === 'object') {
                    const nextHistory = appendConversationTurn(mergedMeta.history, query, result);
                    setSessionMeta(sessionId, {
                        ...result.conversation_meta,
                        session_id: sessionId,
                        history: nextHistory,
                    }, ts);
                    result.conversation_meta = {
                        ...result.conversation_meta,
                        session_id: sessionId,
                        history: nextHistory,
                    };
                }
                const reasons = Array.isArray(result.decision_reasons) ? result.decision_reasons : [];
                const entry = {
                    timestamp: new Date().toISOString(),
                    request_id: requestId,
                    decision_type: String(result.decision_type || ''),
                    decision_reasons: reasons,
                    citations_count: Array.isArray(result.citations) ? result.citations.length : 0,
                    used_chunks_count: Array.isArray(result.used_chunks) ? result.used_chunks.length : 0,
                    clarification_streak_before: Number(mergedMeta.clarification_streak || 0),
                    clarification_streak_after:
                        result && result.conversation_meta && Number.isFinite(Number(result.conversation_meta.clarification_streak))
                            ? Number(result.conversation_meta.clarification_streak)
                            : 0,
                    query_fingerprint: queryFingerprint(query),
                    query_len: String(query).length,
                    flags: {
                        pii_detected: PII_RE.test(query) || hasReason(reasons, 'pii_detected'),
                        explicit_escalation_word:
                            ESCALATION_WORD_RE.test(query) || hasReason(reasons, 'explicit_escalation_word'),
                        strong_negative_signal:
                            STRONG_NEGATIVE_RE.test(query) || hasReason(reasons, 'strong_negative_signal'),
                    },
                };
                appendChatLog(entry);
                const webDebugForce = isYadoChatScopedRequest(facilityContext) && WEB_DEBUG_LOG_ENABLED;
                appendProductionLog({
                    timestamp: new Date().toISOString(),
                    request_id: requestId,
                    session_id: sessionId || '',
                    facility_id: String(facilityContext && facilityContext.facility_id ? facilityContext.facility_id : ''),
                    facility_slug: String(facilityContext && facilityContext.facility_slug ? facilityContext.facility_slug : ''),
                    source_path: String(facilityContext && facilityContext.source_path ? facilityContext.source_path : ''),
                    query: sanitizeForProdLog(query),
                    query_len: String(query || '').length,
                    normalized_query: sanitizeForProdLog(
                        result &&
                            result.debug_retrieval &&
                            typeof result.debug_retrieval.normalized_query === 'string'
                            ? result.debug_retrieval.normalized_query
                            : ''
                    ),
                    answer: sanitizeForProdLog(result && typeof result.answer === 'string' ? result.answer : ''),
                    answer_len: result && typeof result.answer === 'string' ? result.answer.length : 0,
                    decision_type: String(result && result.decision_type ? result.decision_type : ''),
                    decision_reasons: Array.isArray(result && result.decision_reasons) ? result.decision_reasons : [],
                    escalation_mode: String(result && result.escalation_mode ? result.escalation_mode : 'none'),
                    citations: Array.isArray(result && result.citations) ? result.citations : [],
                    used_chunk_ids: Array.isArray(result && result.used_chunks)
                        ? result.used_chunks
                              .map((c) => String(c && c.chunk_id ? c.chunk_id : '').trim())
                              .filter(Boolean)
                        : [],
                    heuristic_topic_keys:
                        result &&
                        result.debug_retrieval &&
                        Array.isArray(result.debug_retrieval.heuristic_topic_keys)
                            ? result.debug_retrieval.heuristic_topic_keys
                            : [],
                    support_assessment: String(result && result.support_assessment ? result.support_assessment : ''),
                    answer_condition_type: String(result && result.answer_condition_type ? result.answer_condition_type : ''),
                    support_strength_type: String(result && result.support_strength_type ? result.support_strength_type : ''),
                    permission_risk:
                        result &&
                        result.debug_retrieval &&
                        result.debug_retrieval.permission_risk &&
                        typeof result.debug_retrieval.permission_risk === 'object'
                            ? result.debug_retrieval.permission_risk
                            : null,
                    rewrite_scope:
                        result &&
                        result.debug_retrieval &&
                        result.debug_retrieval.rewrite_scope &&
                        typeof result.debug_retrieval.rewrite_scope === 'object'
                            ? result.debug_retrieval.rewrite_scope
                            : null,
                    pre_rewrite_machine:
                        result &&
                        result.debug_retrieval &&
                        result.debug_retrieval.pre_rewrite_machine &&
                        typeof result.debug_retrieval.pre_rewrite_machine === 'object'
                            ? sanitizeForProdLogObject(result.debug_retrieval.pre_rewrite_machine)
                            : null,
                    query_completeness:
                        result &&
                        result.debug_retrieval &&
                        result.debug_retrieval.query_completeness &&
                        typeof result.debug_retrieval.query_completeness === 'object'
                            ? sanitizeForProdLogObject(result.debug_retrieval.query_completeness)
                            : null,
                    followup_rewrite:
                        result &&
                        result.debug_retrieval &&
                        result.debug_retrieval.followup_rewrite &&
                        typeof result.debug_retrieval.followup_rewrite === 'object'
                            ? sanitizeForProdLogObject(result.debug_retrieval.followup_rewrite)
                            : null,
                    clarify_followup:
                        result &&
                        result.debug_retrieval &&
                        result.debug_retrieval.clarify_followup &&
                        typeof result.debug_retrieval.clarify_followup === 'object'
                            ? sanitizeForProdLogObject(result.debug_retrieval.clarify_followup)
                            : null,
                    faq_tier1:
                        result &&
                        result.debug_retrieval &&
                        result.debug_retrieval.faq_tier1 &&
                        typeof result.debug_retrieval.faq_tier1 === 'object'
                            ? sanitizeForProdLogObject(result.debug_retrieval.faq_tier1)
                            : null,
                    debug_retrieval_full:
                        result &&
                        result.debug_retrieval &&
                        typeof result.debug_retrieval === 'object'
                            ? sanitizeForProdLogObject(result.debug_retrieval)
                            : null,
                    phase_timing_ms:
                        result && result.phase_timing_ms && typeof result.phase_timing_ms === 'object'
                            ? result.phase_timing_ms
                            : null,
                    request_total_ms: Math.max(0, nowMs() - ts),
                    kpi_summary:
                        result && result.kpi_summary && typeof result.kpi_summary === 'object'
                            ? result.kpi_summary
                            : null,
                    failure_breakdown:
                        result && result.failure_breakdown && typeof result.failure_breakdown === 'object'
                            ? result.failure_breakdown
                            : null,
                    entity_resolution_lock_reason:
                        result && typeof result.entity_resolution_lock_reason === 'string'
                            ? result.entity_resolution_lock_reason
                            : '',
                    entity_resolution_vs_claim_consistent:
                        result && typeof result.entity_resolution_vs_claim_consistent === 'boolean'
                            ? result.entity_resolution_vs_claim_consistent
                            : null,
                    entity_resolution_vs_generation_consistent:
                        result && typeof result.entity_resolution_vs_generation_consistent === 'boolean'
                            ? result.entity_resolution_vs_generation_consistent
                            : null,
                    entity_resolution_vs_retrieval_consistent:
                        result && typeof result.entity_resolution_vs_retrieval_consistent === 'boolean'
                            ? result.entity_resolution_vs_retrieval_consistent
                            : null,
                    claim_contract_main_target:
                        result && typeof result.claim_contract_main_target === 'string'
                            ? result.claim_contract_main_target
                            : '',
                    claim_contract_main_target_source:
                        result && typeof result.claim_contract_main_target_source === 'string'
                            ? result.claim_contract_main_target_source
                            : '',
                    entity_resolution_scope:
                        result && typeof result.entity_resolution_scope === 'string'
                            ? result.entity_resolution_scope
                            : '',
                }, { force: webDebugForce });
                if (result && typeof result === 'object') {
                    const baseTrace =
                        result.trace && typeof result.trace === 'object'
                            ? result.trace
                            : {};
                    result.trace = {
                        ...baseTrace,
                        p9_summary_log_written: true,
                        p9_log_target: PROD_LOG_ENABLED ? resolveProdLogPath(Date.now()) : LOG_JSONL_PATH,
                    };
                }
                if (isYadoChatScopedRequest(facilityContext) && shouldNotifyKbResponsibilityGap(result)) {
                    const payload = buildKbResponsibilityAlertMessage({
                        requestId,
                        query,
                        result,
                        facilityContext,
                    });
                    void postSlackNotification(payload);
                }
                sendJson(res, 200, result);
            } catch (err) {
                const msg = err && err.message ? String(err.message) : 'Internal Server Error';
                appendProductionLog({
                    timestamp: new Date().toISOString(),
                    request_id: makeRequestId(),
                    session_id: sessionId || '',
                    query: sanitizeForProdLog(query),
                    query_len: String(query || '').length,
                    decision_type: 'server_error',
                    error: sanitizeForProdLog(msg),
                }, { force: WEB_DEBUG_LOG_ENABLED });
                sendJson(res, 500, { error: msg });
            }
        });

        return;
    }

    sendJson(res, 404, { error: 'Not Found' });
});

verifyExpectedRuntimeOrExit();
server.listen(PORT, HOST, () => {
    console.log(`[RAG Server] Listening on ${HOST}:${PORT}`);
});
