const fs = require('node:fs');

const { getFacilityConfigById } = require('../config/facilityConfig.js');
const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');
const { getOperatorReviewAnswerSnapshot, getOperatorReviewEvaluation, getOperatorReviewApprovalState, getOperatorReviewExecutionState } = require('./operatorReviewStore.js');
const { getAdminTriageQuestions } = require('./adminTriageStore.js');
const { extractOfficialSitePassages } = require('./officialSiteEvidence.js');

function uniq(values) {
    return Array.from(new Set((Array.isArray(values) ? values : []).filter(Boolean)));
}

function normalizeStringList(values) {
    return uniq(
        (Array.isArray(values) ? values : [])
            .map((value) => String(value || '').trim())
            .filter(Boolean)
    );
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

function loadStaticTriageRows(config) {
    try {
        return parseTsv(fs.readFileSync(config.candidateTriageTsvPath, 'utf8'));
    } catch (_) {
        return [];
    }
}

function getAllowedReviewQuestions(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return [];
    const triage = getAdminTriageQuestions(facilityId);
    const allQuestions = [
        ...(Array.isArray(triage && triage.questions) ? triage.questions : []),
        ...(Array.isArray(triage && triage.resolvedQuestions) ? triage.resolvedQuestions : []),
    ];
    const explicitAllowed = allQuestions.filter((item) =>
        ['事実を運営へ確認する', 'チャンク自体の内容を検討すべき'].includes(String(item && item.adminDecision || '').trim())
    );
    if (explicitAllowed.length > 0) return explicitAllowed;

    const chunkspecText = loadChunkspecText(config.facilityId);
    return loadStaticTriageRows(config)
        .filter((row) => {
            const classification = String(row.classification || '').trim();
            return classification === 'KB未完成' || classification === 'KB不在';
        })
        .map((row, index) => {
            const chunkIds = String(row.chunks || '')
                .split(',')
                .map((value) => value.trim())
                .filter(Boolean);
            return {
                id: `fallback-${index + 1}`,
                facilityId: config.facilityId,
                topic: String(row.topic || ''),
                chunks: String(row.chunks || ''),
                chunkBlock: chunkIds.map((chunkId) => extractChunkBlock(chunkspecText, chunkId)).filter(Boolean).join('\n\n'),
                currentKb: String(row.currentKb || ''),
                risk: String(row.hypotheticalRisk || row.risk || ''),
                missing: String(row.missing || ''),
                verificationNeeded: String(row.verificationNeeded || ''),
                adminDecision: '事実を運営へ確認する',
                adminNote: '',
                triagedAt: '',
            };
        });
}

function buildAdminReviewChunks(facilityId, allowedReviewStatuses) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const allowedQuestions = getAllowedReviewQuestions(facilityId);
    if (!allowedQuestions || allowedQuestions.length === 0) return {
        facilityId: config.facilityId,
        title: 'GNSN Admin Review',
        total: 0,
        nextIndex: 0,
        chunks: [],
    };
    const approvalState = getOperatorReviewApprovalState(facilityId) || {};
    const approvalChunks = approvalState.chunks && typeof approvalState.chunks === 'object' ? approvalState.chunks : {};
    const executionState = getOperatorReviewExecutionState(facilityId) || {};
    const executionChunks = executionState.chunks && typeof executionState.chunks === 'object' ? executionState.chunks : {};
    const allowedStatuses = Array.isArray(allowedReviewStatuses) && allowedReviewStatuses.length > 0
        ? allowedReviewStatuses.map((value) => String(value || ''))
        : ['pending_review', 'considering_issue'];
    const chunks = allowedQuestions.map((question) => {
        const reviewId = String(question && question.id || '').trim();
        const approval = approvalChunks[reviewId] && typeof approvalChunks[reviewId] === 'object'
            ? approvalChunks[reviewId]
            : {};
        const execution = executionChunks[reviewId] && typeof executionChunks[reviewId] === 'object'
            ? executionChunks[reviewId]
            : {};
        const rawReviewStatus = String(execution.status || approval.action || 'pending_review');
        let reviewStatus = rawReviewStatus;
        if (rawReviewStatus === 'queued_review') {
            const legacyAction = String(execution.action || '').trim();
            if (['追記', '差し戻し', '継続検討', '再検討へ戻す'].includes(legacyAction)) {
                reviewStatus = 'considering_issue';
            } else if (legacyAction === '却下') {
                reviewStatus = 'stopped';
            } else if (legacyAction === '運営確認へ回す') {
                reviewStatus = 'awaiting_operator_review';
            }
        } else if (['continued', 'redesigned'].includes(rawReviewStatus)) {
            reviewStatus = 'considering_issue';
        }
        const websiteRelevantEvidence = extractOfficialSitePassages(facilityId, {
            topic: String(question && question.topic || '').trim(),
            missing: [String(question && question.missing || '').trim()].filter(Boolean),
            verificationNeeded: [String(question && question.verificationNeeded || '').trim()].filter(Boolean),
        });
        return {
            facilityId: config.facilityId,
            chunkId: reviewId,
            sourceChunkIds: String(question && question.chunks || '').trim(),
            topic: String(question && question.topic || '').trim() || reviewId,
            verdict: 'partial',
            currentKb: String(question && question.currentKb || '').trim(),
            verificationNeeded: String(question && question.verificationNeeded || '').trim(),
            missing: String(question && question.missing || '').trim(),
            answerSummary: '',
            adminNotes: String(question && question.adminNote || '').trim(),
            remainingMissingPoints: normalizeStringList(String(question && question.missing || '').split(',')),
            websiteRelevantEvidence,
            proposedChunkspecAdditions: [],
            followupQuestions: [],
            caseSummary: String(question && question.caseSummary || '').trim(),
            recommendedAction: String(question && question.recommendedAction || '').trim(),
            secondaryActions: normalizeStringList(question && question.secondaryActions),
            kbEdits: normalizeStringList(question && question.kbEdits),
            operatorQuestions: normalizeStringList(question && question.operatorQuestions),
            openIssues: normalizeStringList(question && question.openIssues),
            proposalReasons: normalizeStringList([question && question.suggestedReason]),
            proposalRevision: Math.max(0, Number(question && question.proposalRevision) || 0),
            proposalUpdatedAt: String(question && question.proposalUpdatedAt || '').trim(),
            chunkBlock: String(question && question.chunkBlock || '').trim(),
            reviewStatus,
            lastAction: String(approval.action || ''),
            lastNote: String(approval.approvalPrompt || ''),
            execution,
        };
    }).filter((item) => allowedStatuses.includes(String(item.reviewStatus || '')));
    const nextIndex = chunks.findIndex((item) => !['applied', 'stopped'].includes(String(item.reviewStatus || '')));
    return {
        facilityId: config.facilityId,
        title: 'GNSN Admin Review',
        total: chunks.length,
        nextIndex: nextIndex === -1 ? chunks.length : nextIndex,
        chunks,
    };
}

function getAdminReviewChunks(facilityId) {
    return buildAdminReviewChunks(facilityId, ['pending_review', 'considering_issue']);
}

module.exports = {
    buildAdminReviewChunks,
    getAdminReviewChunks,
};
