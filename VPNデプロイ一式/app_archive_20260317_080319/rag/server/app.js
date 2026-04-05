// rag/server/app.js
const http = require('http');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

try {
    // Load rag/.env if present (do not fail hard)
    require('dotenv').config({ path: path.resolve(__dirname, '../.env'), override: true });
} catch (_) {
    // ignore
}

const { answerQuery } = require('../src/answerer/answerer.js');
const { resolveIndexPath } = require('../src/retriever/retriever.js');
const { getRuntimeEmbedderMeta } = require('../src/retriever/embedder.js');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY_BYTES = 1_000_000; // 1MB
const conversationStore = new Map();
const LOG_JSONL_ENABLED = process.env.RAG_LOG_JSONL === '1';
const LOG_JSONL_PATH = process.env.RAG_LOG_PATH || path.resolve('scripts/_logs/rag_chat.jsonl');
const PROD_LOG_ENABLED = process.env.RAG_PROD_LOG_ENABLED === '1';
const PROD_LOG_DIR = process.env.RAG_PROD_LOG_DIR || path.resolve('scripts/_logs/production');
const PROD_LOG_RETENTION_DAYS = Number(process.env.RAG_PROD_LOG_RETENTION_DAYS || 30);
const PROD_LOG_TEXT_MAX = Number(process.env.RAG_PROD_LOG_TEXT_MAX || 1200);
const SLACK_NOTIFY_ENABLED = process.env.RAG_SLACK_NOTIFY_ENABLED === '1';
const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN || '';
const SLACK_CHANNEL_ID = process.env.SLACK_CHANNEL_ID || '';
const SLACK_MENTION_USER_ID = process.env.SLACK_MENTION_USER_ID || '';
const SLACK_NOTIFY_TIMEOUT_MS = Number(process.env.RAG_SLACK_NOTIFY_TIMEOUT_MS || 4000);
const SLACK_CHAT_POSTMESSAGE_API = 'https://slack.com/api/chat.postMessage';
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

function appendProductionLog(entry) {
    if (!PROD_LOG_ENABLED) return;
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

function extractFacilityFromPath(rawPath) {
    const pathOnly = String(rawPath || '').split('?')[0];
    const m = pathOnly.match(/^\/yado-chat\/([^/]+)\/([^/]+)(?:\/|$)/i);
    if (!m) return null;
    const sourcePath = `/yado-chat/${m[1]}/${m[2]}/`;
    return {
        facility_slug: `${String(m[1]).toLowerCase()}-${String(m[2]).toLowerCase()}`,
        source_path: sourcePath,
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
        };
    } catch (e) {
        return { ok: false, error: e && e.message ? String(e.message) : 'network_error' };
    } finally {
        clearTimeout(timeout);
    }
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
                const result = await answerQuery(query, {
                    ...options,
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
                appendProductionLog({
                    timestamp: new Date().toISOString(),
                    request_id: requestId,
                    session_id: sessionId || '',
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
                    phase_timing_ms:
                        result && result.phase_timing_ms && typeof result.phase_timing_ms === 'object'
                            ? result.phase_timing_ms
                            : null,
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
                });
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
                const facilityContext = detectFacilityContext(req, url);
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
                });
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
