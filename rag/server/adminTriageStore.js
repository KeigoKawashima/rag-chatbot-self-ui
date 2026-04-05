const fs = require('node:fs');
const path = require('node:path');

const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');
const { getFacilityConfigById } = require('../config/facilityConfig.js');
const { buildQuestionId } = require('./backofficeQuestionId.js');
const { appendBackofficeEvent } = require('./backofficeEventLog.js');

const NORMALIZED_ADMIN_DECISIONS = new Set([
    '事実を運営へ確認する',
    'チャンク自体の内容を検討すべき',
    '方針検討',
    '低価値・不要',
]);
const ADMIN_TRIAGE_RECONSIDER_HEARTBEAT_MS = 10 * 60 * 1000;

function normalizeAdminDecision(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (raw === '運営確認へ回す') return '事実を運営へ確認する';
    if (raw === 'FAQ設計へ回す') return 'チャンク自体の内容を検討すべき';
    if (raw === '意図的エスカレーション') return '方針検討';
    if (raw === '保留') return '';
    return raw;
}

function isUnresolvedAdminDecision(value) {
    const normalized = normalizeAdminDecision(value);
    return !normalized || normalized === '方針検討';
}

function parseTsv(text) {
    const lines = String(text || '')
        .split(/\r?\n/)
        .filter((line) => line.trim());
    if (lines.length === 0) return [];
    const headers = lines[0].split('\t').map((value) => value.trim());
    return lines.slice(1).map((line) => {
        const cols = line.split('\t');
        const row = {};
        for (let i = 0; i < headers.length; i += 1) {
            row[headers[i]] = String(cols[i] || '').trim();
        }
        return row;
    });
}

function sanitizeTsvCell(value) {
    return String(value || '')
        .replace(/\t/g, ' ')
        .replace(/\r?\n/g, ' ')
        .trim();
}

function serializeTsv(headers, rows) {
    const headerLine = headers.join('\t');
    const lines = rows.map((row) => headers.map((header) => sanitizeTsvCell(row[header])).join('\t'));
    return `${[headerLine, ...lines].join('\n')}\n`;
}

function readJsonIfExists(filePath) {
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (_) {
        return null;
    }
}

function writeJsonAtomic(filePath, value) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function loadChunkspecText(facilityId) {
    const facility = getFacilityConfigById(facilityId);
    if (!facility || !facility.chunkspec_path) return '';
    try {
        return fs.readFileSync(facility.chunkspec_path, 'utf8');
    } catch (_) {
        return '';
    }
}

function extractChunkBlock(chunkspecText, chunkId) {
    const source = String(chunkspecText || '');
    const key = String(chunkId || '').trim();
    if (!source || !key) return '';
    const marker = `\n${key} |`;
    const start = source.indexOf(marker);
    if (start === -1) {
        if (source.startsWith(`${key} |`)) {
            const next = source.indexOf('\n────────────────────────────────────', key.length);
            return next === -1 ? source.trim() : source.slice(0, next).trim();
        }
        return '';
    }
    const blockStart = start + 1;
    const next = source.indexOf('\n────────────────────────────────────', blockStart + marker.length);
    return (next === -1 ? source.slice(blockStart) : source.slice(blockStart, next)).trim();
}

function buildAdminTriageId(facilityId, row) {
    return buildQuestionId(facilityId, row);
}

function loadSourceRows(config) {
    return parseTsv(fs.readFileSync(config.questionsTsvPath, 'utf8'));
}

function loadDecisions(config) {
    const payload = readJsonIfExists(config.adminTriageJsonPath);
    if (!payload || typeof payload !== 'object') return { decisionsById: {} };
    const rawDecisionsById = payload.decisionsById && typeof payload.decisionsById === 'object'
        ? payload.decisionsById
        : {};
    const decisionsById = {};
    let changed = false;
    for (const [id, entry] of Object.entries(rawDecisionsById)) {
        if (!entry || typeof entry !== 'object') continue;
        const normalizedDecision = normalizeAdminDecision(entry.adminDecision);
        if (normalizedDecision !== String(entry.adminDecision || '')) {
            changed = true;
        }
        decisionsById[id] = {
            ...entry,
            adminDecision: normalizedDecision,
            suggestedDecision: normalizeAdminDecision(entry.suggestedDecision),
            proposalRevision: Math.max(0, Number(entry.proposalRevision) || 0),
            proposalUpdatedAt: String(entry.proposalUpdatedAt || ''),
            caseSummary: String(entry.caseSummary || ''),
            recommendedAction: String(entry.recommendedAction || ''),
            secondaryActions: Array.isArray(entry.secondaryActions) ? entry.secondaryActions.map(String) : [],
            kbEdits: Array.isArray(entry.kbEdits) ? entry.kbEdits.map(String) : [],
            operatorQuestions: Array.isArray(entry.operatorQuestions) ? entry.operatorQuestions.map(String) : [],
            openIssues: Array.isArray(entry.openIssues) ? entry.openIssues.map(String) : [],
        };
    }
    if (changed) {
        writeJsonAtomic(config.adminTriageJsonPath, {
            facilityId: config.facilityId,
            updatedAt: new Date().toISOString(),
            decisionsById,
        });
    }
    return { decisionsById };
}

function getQuestionById(facilityId, id) {
    const payload = getAdminTriageQuestions(facilityId);
    if (!payload || !Array.isArray(payload.allQuestions)) return null;
    return payload.allQuestions.find((item) => String(item.id || '').trim() === String(id || '').trim()) || null;
}

function getAdminTriageQuestions(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const rows = loadSourceRows(config);
    const saved = loadDecisions(config);
    const chunkspecText = loadChunkspecText(config.facilityId);
    const questions = rows.map((row) => {
        const id = buildAdminTriageId(config.facilityId, row);
        const savedDecision = saved.decisionsById[id] && typeof saved.decisionsById[id] === 'object'
            ? saved.decisionsById[id]
            : {};
        const chunkIds = String(row.chunks || '')
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean);
        return {
            id,
            facilityId: config.facilityId,
            topic: String(row.topic || ''),
            chunks: String(row.chunks || ''),
            chunkBlock: chunkIds.map((chunkId) => extractChunkBlock(chunkspecText, chunkId)).filter(Boolean).join('\n\n'),
            currentKb: String(row.currentKb || ''),
            risk: String(row.hypotheticalRisk || row.risk || ''),
            missing: String(row.missing || ''),
            verificationNeeded: String(row.verificationNeeded || ''),
            adminDecision: normalizeAdminDecision(savedDecision.adminDecision),
            adminNote: String(savedDecision.adminNote || ''),
            triagedAt: String(savedDecision.triagedAt || ''),
            reconsiderationStatus: String(savedDecision.reconsiderationStatus || ''),
            reconsideredAt: String(savedDecision.reconsideredAt || ''),
            suggestedDecision: normalizeAdminDecision(savedDecision.suggestedDecision),
            proposalRevision: Math.max(0, Number(savedDecision.proposalRevision) || 0),
            proposalUpdatedAt: String(savedDecision.proposalUpdatedAt || ''),
            caseSummary: String(savedDecision.caseSummary || ''),
            recommendedAction: String(savedDecision.recommendedAction || ''),
            secondaryActions: Array.isArray(savedDecision.secondaryActions) ? savedDecision.secondaryActions : [],
            kbEdits: Array.isArray(savedDecision.kbEdits) ? savedDecision.kbEdits : [],
            operatorQuestions: Array.isArray(savedDecision.operatorQuestions) ? savedDecision.operatorQuestions : [],
            openIssues: Array.isArray(savedDecision.openIssues) ? savedDecision.openIssues : [],
            suggestedReason: String(savedDecision.suggestedReason || ''),
            suggestedMissing: String(savedDecision.suggestedMissing || ''),
            suggestedVerificationNeeded: String(savedDecision.suggestedVerificationNeeded || ''),
            suggestedNote: String(savedDecision.suggestedNote || ''),
        };
    });
    const unresolvedQuestions = questions.filter((item) => isUnresolvedAdminDecision(item.adminDecision));
    const resolvedQuestions = questions.filter((item) => !isUnresolvedAdminDecision(item.adminDecision));
    const nextIndex = unresolvedQuestions.findIndex((item) => isUnresolvedAdminDecision(item.adminDecision));
    const counts = {
        total: questions.length,
        new: questions.filter((item) => !normalizeAdminDecision(item.adminDecision)).length,
        policy: questions.filter((item) => normalizeAdminDecision(item.adminDecision) === '方針検討').length,
        resolved: resolvedQuestions.length,
    };
    return {
        facilityId: config.facilityId,
        title: 'GNSN Admin Triage',
        total: questions.length,
        pending: unresolvedQuestions.length,
        resolved: resolvedQuestions.length,
        nextIndex: nextIndex === -1 ? unresolvedQuestions.length : nextIndex,
        counts,
        allQuestions: questions,
        questions: unresolvedQuestions,
        resolvedQuestions,
    };
}

function saveAdminTriageDecision({ facilityId, id, adminDecision, adminNote }) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const normalizedDecision = normalizeAdminDecision(adminDecision);
    if (!NORMALIZED_ADMIN_DECISIONS.has(normalizedDecision)) {
        throw new Error('Invalid adminDecision');
    }
    const rows = loadSourceRows(config);
    const target = rows.find((row) => buildAdminTriageId(config.facilityId, row) === id);
    if (!target) throw new Error('Unknown question id');
    const payload = loadDecisions(config);
    const previous = payload.decisionsById[id] && typeof payload.decisionsById[id] === 'object'
        ? payload.decisionsById[id]
        : {};
    payload.decisionsById[id] = {
        adminDecision: normalizedDecision,
        adminNote: String(adminNote || ''),
        triagedAt: new Date().toISOString(),
        reconsiderationStatus: normalizedDecision === '方針検討' ? 'queued' : '',
        reconsideredAt: normalizedDecision === '方針検討'
            ? ''
            : String(previous.reconsideredAt || ''),
        suggestedDecision: String(previous.suggestedDecision || ''),
        proposalRevision: Number.isFinite(Number(previous.proposalRevision)) ? Number(previous.proposalRevision) : 0,
        proposalUpdatedAt: String(previous.proposalUpdatedAt || ''),
        caseSummary: String(previous.caseSummary || ''),
        recommendedAction: String(previous.recommendedAction || ''),
        secondaryActions: Array.isArray(previous.secondaryActions) ? previous.secondaryActions : [],
        kbEdits: Array.isArray(previous.kbEdits) ? previous.kbEdits : [],
        operatorQuestions: Array.isArray(previous.operatorQuestions) ? previous.operatorQuestions : [],
        openIssues: Array.isArray(previous.openIssues) ? previous.openIssues : [],
        suggestedReason: String(previous.suggestedReason || ''),
        suggestedMissing: String(previous.suggestedMissing || ''),
        suggestedVerificationNeeded: String(previous.suggestedVerificationNeeded || ''),
        suggestedNote: String(previous.suggestedNote || ''),
        question: {
            topic: String(target.topic || ''),
            chunks: String(target.chunks || ''),
            currentKb: String(target.currentKb || ''),
            risk: String(target.hypotheticalRisk || target.risk || ''),
            missing: String(target.missing || ''),
            verificationNeeded: String(target.verificationNeeded || ''),
        },
    };
    writeJsonAtomic(config.adminTriageJsonPath, {
        facilityId: config.facilityId,
        updatedAt: new Date().toISOString(),
        decisionsById: payload.decisionsById,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'admin_triage.decision.saved',
        entityType: 'triage_question',
        entityId: String(id || '').trim(),
        actor: 'web_admin_triage',
        payload: payload.decisionsById[id],
    });
    return {
        ok: true,
        id,
        adminDecision: normalizedDecision,
    };
}

function appendAdminTriageQuestionFromDraft({ facilityId, draft, adminDecision, adminNote }) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const normalizedDecision = normalizeAdminDecision(adminDecision);
    if (!NORMALIZED_ADMIN_DECISIONS.has(normalizedDecision)) {
        throw new Error('Invalid adminDecision');
    }

    const nextRow = {
        topic: sanitizeTsvCell(draft && draft.topic),
        chunks: sanitizeTsvCell(draft && draft.chunks),
        currentKb: sanitizeTsvCell(draft && draft.currentKb),
        hypotheticalRisk: sanitizeTsvCell(draft && draft.risk),
        missing: sanitizeTsvCell(draft && draft.missing),
        verificationNeeded: sanitizeTsvCell(draft && draft.verificationNeeded),
    };
    if (!nextRow.topic || !nextRow.chunks || !nextRow.verificationNeeded) {
        throw new Error('Missing required recreate fields');
    }

    const rows = loadSourceRows(config);
    const existing = rows.find((row) =>
        sanitizeTsvCell(row.topic) === nextRow.topic
        && sanitizeTsvCell(row.chunks) === nextRow.chunks
        && sanitizeTsvCell(row.verificationNeeded) === nextRow.verificationNeeded
        && sanitizeTsvCell(row.missing) === nextRow.missing
    );
    const targetRow = existing || nextRow;

    if (!existing) {
        const headers = ['topic', 'chunks', 'currentKb', 'hypotheticalRisk', 'missing', 'verificationNeeded'];
        fs.writeFileSync(config.questionsTsvPath, serializeTsv(headers, [...rows, nextRow]), 'utf8');
    }

    const id = buildAdminTriageId(config.facilityId, targetRow);
    const payload = loadDecisions(config);
    const previous = payload.decisionsById[id] && typeof payload.decisionsById[id] === 'object'
        ? payload.decisionsById[id]
        : {};
    payload.decisionsById[id] = {
        adminDecision: normalizedDecision,
        adminNote: String(adminNote || '').trim(),
        triagedAt: new Date().toISOString(),
        reconsiderationStatus: '',
        reconsideredAt: '',
        suggestedDecision: String(previous.suggestedDecision || ''),
        proposalRevision: Number.isFinite(Number(previous.proposalRevision)) ? Number(previous.proposalRevision) : 0,
        proposalUpdatedAt: String(previous.proposalUpdatedAt || ''),
        caseSummary: String(previous.caseSummary || ''),
        recommendedAction: String(previous.recommendedAction || ''),
        secondaryActions: Array.isArray(previous.secondaryActions) ? previous.secondaryActions : [],
        kbEdits: Array.isArray(previous.kbEdits) ? previous.kbEdits : [],
        operatorQuestions: Array.isArray(previous.operatorQuestions) ? previous.operatorQuestions : [],
        openIssues: Array.isArray(previous.openIssues) ? previous.openIssues : [],
        suggestedReason: String(previous.suggestedReason || ''),
        suggestedMissing: String(previous.suggestedMissing || ''),
        suggestedVerificationNeeded: String(previous.suggestedVerificationNeeded || ''),
        suggestedNote: String(previous.suggestedNote || ''),
        question: {
            topic: targetRow.topic,
            chunks: targetRow.chunks,
            currentKb: targetRow.currentKb,
            risk: targetRow.hypotheticalRisk,
            missing: targetRow.missing,
            verificationNeeded: targetRow.verificationNeeded,
        },
    };
    writeJsonAtomic(config.adminTriageJsonPath, {
        facilityId: config.facilityId,
        updatedAt: new Date().toISOString(),
        decisionsById: payload.decisionsById,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: existing ? 'admin_triage.question.reused' : 'admin_triage.question.created',
        entityType: 'triage_question',
        entityId: String(id || '').trim(),
        actor: 'web_admin_review',
        payload: payload.decisionsById[id],
    });
    return {
        id,
        created: !existing,
        question: getQuestionById(facilityId, id),
    };
}

function getAdminTriageDecisions(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const payload = loadDecisions(config);
    return {
        facilityId: config.facilityId,
        decisionsById: payload.decisionsById,
    };
}

function getQueuedAdminTriageQuestions(facilityId) {
    reviveStaleAdminTriageReconsiderations({ facilityId });
    const payload = getAdminTriageQuestions(facilityId);
    if (!payload || !Array.isArray(payload.questions)) return [];
    return payload.questions.filter((item) =>
        String(item.adminDecision || '') === '方針検討' &&
        ['','queued','error'].includes(String(item.reconsiderationStatus || ''))
    );
}

function markAdminTriageReconsiderationRunning({ facilityId, id }) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const payload = loadDecisions(config);
    const existing = payload.decisionsById[id];
    if (!existing || typeof existing !== 'object') throw new Error('Unknown question id');
    payload.decisionsById[id] = {
        ...existing,
        reconsiderationStatus: 'running',
        reconsiderationStartedAt: new Date().toISOString(),
    };
    writeJsonAtomic(config.adminTriageJsonPath, {
        facilityId: config.facilityId,
        updatedAt: new Date().toISOString(),
        decisionsById: payload.decisionsById,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'admin_triage.suggestion.running',
        entityType: 'triage_question',
        entityId: String(id || '').trim(),
        actor: 'system',
        payload: payload.decisionsById[id],
    });
    return payload.decisionsById[id];
}

function saveAdminTriageSuggestion({ facilityId, id, suggestion }) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const payload = loadDecisions(config);
    const existing = payload.decisionsById[id];
    if (!existing || typeof existing !== 'object') throw new Error('Unknown question id');
    payload.decisionsById[id] = {
        ...existing,
        reconsiderationStatus: 'suggested',
        reconsideredAt: new Date().toISOString(),
        reconsiderationStartedAt: '',
        suggestedDecision: normalizeAdminDecision(suggestion && suggestion.suggestedDecision),
        proposalRevision: Math.max(0, Number(existing.proposalRevision) || 0) + 1,
        proposalUpdatedAt: new Date().toISOString(),
        caseSummary: String(suggestion && suggestion.caseSummary || ''),
        recommendedAction: String(suggestion && suggestion.recommendedAction || ''),
        secondaryActions: Array.isArray(suggestion && suggestion.secondaryActions) ? suggestion.secondaryActions : [],
        kbEdits: Array.isArray(suggestion && suggestion.kbEdits) ? suggestion.kbEdits : [],
        operatorQuestions: Array.isArray(suggestion && suggestion.operatorQuestions) ? suggestion.operatorQuestions : [],
        openIssues: Array.isArray(suggestion && suggestion.openIssues) ? suggestion.openIssues : [],
        suggestedReason: String(suggestion && suggestion.suggestedReason || ''),
        suggestedMissing: String(suggestion && suggestion.suggestedMissing || ''),
        suggestedVerificationNeeded: String(suggestion && suggestion.suggestedVerificationNeeded || ''),
        suggestedNote: String(suggestion && suggestion.suggestedNote || ''),
    };
    writeJsonAtomic(config.adminTriageJsonPath, {
        facilityId: config.facilityId,
        updatedAt: new Date().toISOString(),
        decisionsById: payload.decisionsById,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'admin_triage.suggestion.saved',
        entityType: 'triage_question',
        entityId: String(id || '').trim(),
        actor: 'system',
        payload: payload.decisionsById[id],
    });
    return payload.decisionsById[id];
}

function saveAdminTriageSuggestionFailure({ facilityId, id, errorMessage, errorDetail = '' }) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const payload = loadDecisions(config);
    const existing = payload.decisionsById[id];
    if (!existing || typeof existing !== 'object') throw new Error('Unknown question id');
    payload.decisionsById[id] = {
        ...existing,
        reconsiderationStatus: 'error',
        reconsideredAt: new Date().toISOString(),
        reconsiderationStartedAt: '',
        suggestedNote: String(errorMessage || ''),
        suggestedReason: String(errorDetail || ''),
    };
    writeJsonAtomic(config.adminTriageJsonPath, {
        facilityId: config.facilityId,
        updatedAt: new Date().toISOString(),
        decisionsById: payload.decisionsById,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'admin_triage.suggestion.failed',
        entityType: 'triage_question',
        entityId: String(id || '').trim(),
        actor: 'system',
        payload: payload.decisionsById[id],
    });
    return payload.decisionsById[id];
}

function reviveStaleAdminTriageReconsiderations({ facilityId, staleMs = ADMIN_TRIAGE_RECONSIDER_HEARTBEAT_MS }) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return { revived: 0 };
    const payload = loadDecisions(config);
    const now = Date.now();
    let revived = 0;
    for (const [id, entry] of Object.entries(payload.decisionsById)) {
        if (!entry || typeof entry !== 'object') continue;
        if (normalizeAdminDecision(entry.adminDecision) !== '方針検討') continue;
        if (String(entry.reconsiderationStatus || '') !== 'running') continue;
        const startedAt = String(entry.reconsiderationStartedAt || entry.reconsideredAt || entry.triagedAt || '').trim();
        const startedMs = startedAt ? Date.parse(startedAt) : NaN;
        if (!Number.isFinite(startedMs)) {
            payload.decisionsById[id] = {
                ...entry,
                reconsiderationStatus: 'queued',
                reconsiderationStartedAt: '',
                suggestedNote: String(entry.suggestedNote || ''),
            };
            revived += 1;
            continue;
        }
        if ((now - startedMs) < Math.max(60_000, Number(staleMs) || ADMIN_TRIAGE_RECONSIDER_HEARTBEAT_MS)) {
            continue;
        }
        payload.decisionsById[id] = {
            ...entry,
            reconsiderationStatus: 'queued',
            reconsiderationStartedAt: '',
            suggestedNote: String(entry.suggestedNote || ''),
        };
        revived += 1;
    }
    if (revived > 0) {
        writeJsonAtomic(config.adminTriageJsonPath, {
            facilityId: config.facilityId,
            updatedAt: new Date().toISOString(),
            decisionsById: payload.decisionsById,
        });
        appendBackofficeEvent({
            facilityId,
            eventType: 'admin_triage.reconsideration.revived',
            entityType: 'triage_state',
            entityId: config.facilityId,
            actor: 'system',
            payload: {
                revived,
                decisionsById: payload.decisionsById,
            },
        });
    }
    return { revived };
}

module.exports = {
    getAdminTriageQuestions,
    saveAdminTriageDecision,
    appendAdminTriageQuestionFromDraft,
    getAdminTriageDecisions,
    getQuestionById,
    getQueuedAdminTriageQuestions,
    markAdminTriageReconsiderationRunning,
    saveAdminTriageSuggestion,
    saveAdminTriageSuggestionFailure,
    reviveStaleAdminTriageReconsiderations,
    normalizeAdminDecision,
    isUnresolvedAdminDecision,
};
