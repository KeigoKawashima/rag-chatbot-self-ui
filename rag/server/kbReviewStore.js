const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');
const { appendAdminTriageQuestionFromDraft, getQuestionById } = require('./adminTriageStore.js');
const { buildAdminReviewChunks } = require('./adminReviewStore.js');
const { getOperatorReviewExecutionState, saveOperatorReviewExecutionState } = require('./operatorReviewStore.js');
const { appendBackofficeEvent } = require('./backofficeEventLog.js');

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

function appendJsonlLine(filePath, value) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.appendFileSync(filePath, `${JSON.stringify(value)}\n`, 'utf8');
}

function nowIso() {
    return new Date().toISOString();
}

function makeId(prefix) {
    if (typeof crypto.randomUUID === 'function') {
        return `${prefix}-${crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function normalizeChatMessages(messages) {
    return (Array.isArray(messages) ? messages : [])
        .map((message) => ({
            id: String(message && message.id || '').trim() || makeId('msg'),
            role: String(message && message.role || '').trim() === 'assistant' ? 'assistant' : 'user',
            content: String(message && message.content || '').trim(),
            createdAt: String(message && message.createdAt || '').trim() || nowIso(),
            proposal: message && message.proposal && typeof message.proposal === 'object'
                ? {
                    scope: String(message.proposal.scope || '').trim(),
                    recommendation: String(message.proposal.recommendation || '').trim(),
                    problemStatementDraft: String(message.proposal.problemStatementDraft || '').trim(),
                    operatorDraft: String(message.proposal.operatorDraft || '').trim(),
                    recreateTaskDraft: message.proposal.recreateTaskDraft && typeof message.proposal.recreateTaskDraft === 'object'
                        ? {
                            topic: String(message.proposal.recreateTaskDraft.topic || '').trim(),
                            chunks: String(message.proposal.recreateTaskDraft.chunks || '').trim(),
                            currentKb: String(message.proposal.recreateTaskDraft.currentKb || '').trim(),
                            missing: String(message.proposal.recreateTaskDraft.missing || '').trim(),
                            verificationNeeded: String(message.proposal.recreateTaskDraft.verificationNeeded || '').trim(),
                            risk: String(message.proposal.recreateTaskDraft.risk || '').trim(),
                        }
                        : null,
                }
                : null,
        }))
        .filter((message) => message.content);
}

function normalizeSession(session) {
    const sessionId = String(session && session.sessionId || '').trim() || makeId('kb-considering');
    return {
        sessionId,
        createdAt: String(session && session.createdAt || '').trim() || nowIso(),
        updatedAt: String(session && session.updatedAt || '').trim() || nowIso(),
        messages: normalizeChatMessages(session && session.messages),
    };
}

function normalizeKbApplyResult(result) {
    const value = result && typeof result === 'object' ? result : {};
    return {
        executedAt: String(value.executedAt || '').trim(),
        selectedModes: Array.isArray(value.selectedModes) ? value.selectedModes.map((item) => String(item || '').trim()).filter(Boolean) : [],
        customQuery: String(value.customQuery || '').trim(),
        causeQueries: Array.isArray(value.causeQueries) ? value.causeQueries.map((item) => String(item || '').trim()).filter(Boolean) : [],
        aiSuggestedQueries: Array.isArray(value.aiSuggestedQueries) ? value.aiSuggestedQueries.map((item) => String(item || '').trim()).filter(Boolean) : [],
        conversationSeed: (Array.isArray(value.conversationSeed) ? value.conversationSeed : [])
            .map((entry) => ({
                role: String(entry && entry.role || '').trim(),
                query: String(entry && entry.query || '').trim(),
                answer: String(entry && entry.answer || '').trim(),
            }))
            .filter((entry) => entry.role && (entry.query || entry.answer)),
        targetChunkId: String(value.targetChunkId || '').trim(),
        proposedChunkspecAdditions: Array.isArray(value.proposedChunkspecAdditions) ? value.proposedChunkspecAdditions.map((item) => String(item || '').trim()).filter(Boolean) : [],
        queries: (Array.isArray(value.queries) ? value.queries : []).map((query) => ({
            kind: String(query && query.kind || '').trim(),
            query: String(query && query.query || '').trim(),
            passed: Boolean(query && query.passed),
            decisionType: String(query && query.decisionType || '').trim(),
            answer: String(query && query.answer || '').trim(),
            usedChunkIds: Array.isArray(query && query.usedChunkIds) ? query.usedChunkIds.map((item) => String(item || '').trim()).filter(Boolean) : [],
            failureReason: String(query && query.failureReason || '').trim(),
        })),
        passed: Boolean(value.passed),
        summary: String(value.summary || '').trim(),
        facts: Array.isArray(value.facts) ? value.facts.map((item) => String(item || '').trim()).filter(Boolean) : [],
        hypotheses: Array.isArray(value.hypotheses) ? value.hypotheses.map((item) => String(item || '').trim()).filter(Boolean) : [],
        treatments: Array.isArray(value.treatments) ? value.treatments.map((item) => String(item || '').trim()).filter(Boolean) : [],
        recommendation: String(value.recommendation || '').trim(),
        virtualRegression: value.virtualRegression && typeof value.virtualRegression === 'object'
            ? {
                mode: String(value.virtualRegression.mode || '').trim(),
                targetChunkId: String(value.virtualRegression.targetChunkId || '').trim(),
                appliedLines: Array.isArray(value.virtualRegression.appliedLines)
                    ? value.virtualRegression.appliedLines.map((item) => String(item || '').trim()).filter(Boolean)
                    : [],
                branchName: String(value.virtualRegression.branchName || '').trim(),
                worktreePath: String(value.virtualRegression.worktreePath || '').trim(),
                commitSha: String(value.virtualRegression.commitSha || '').trim(),
                diffSummary: String(value.virtualRegression.diffSummary || '').trim(),
                changedFiles: Array.isArray(value.virtualRegression.changedFiles)
                    ? value.virtualRegression.changedFiles.map((item) => String(item || '').trim()).filter(Boolean)
                    : [],
                stagedAt: String(value.virtualRegression.stagedAt || '').trim(),
            }
            : null,
    };
}

function normalizeKbApplyReview(review) {
    const value = review && typeof review === 'object' ? review : {};
    return {
        custom_query: String(value.custom_query || '').trim(),
        selected_modes: Array.isArray(value.selected_modes) ? value.selected_modes.map((item) => String(item || '').trim()).filter(Boolean) : [],
        updatedAt: String(value.updatedAt || '').trim() || nowIso(),
        messages: normalizeChatMessages(value.messages),
        latest_result: value.latest_result ? normalizeKbApplyResult(value.latest_result) : null,
    };
}

function toStringList(values) {
    return (Array.isArray(values) ? values : [])
        .map((value) => String(value || '').trim())
        .filter(Boolean);
}

function summarizeFollowupSymptom({ currentItem, latestResult, failures }) {
    const normalizedFailures = Array.isArray(failures) ? failures : [];
    const singleTokenEscalations = normalizedFailures.filter((entry) => {
        const query = String(entry && entry.query || '').trim();
        return query &&
            !/\s/.test(query) &&
            String(entry && entry.decisionType || '').trim() === 'escalation';
    });
    if (singleTokenEscalations.length > 0) {
        return '単語クエリでescalationになってしまう件';
    }
    if (normalizedFailures.length > 0) {
        return normalizedFailures
            .map((entry) => `[${entry.kind || 'unknown'}] ${entry.query}${entry.failureReason ? `: ${entry.failureReason}` : ''}`)
            .join(' / ');
    }
    return String(
        currentItem && currentItem.regressionSummary ||
        latestResult && latestResult.summary ||
        'apply 中に派生論点を切り出し'
    ).trim();
}

function defaultState(facilityId) {
    return {
        facilityId,
        updatedAt: '',
        items: {},
    };
}

function normalizeRecord(chunkId, record) {
    const sessions = record && record.considering_issue_sessions && typeof record.considering_issue_sessions === 'object'
        ? record.considering_issue_sessions
        : {};
    const normalizedSessions = {};
    for (const [sessionId, session] of Object.entries(sessions)) {
        normalizedSessions[String(sessionId || '').trim()] = normalizeSession({
            ...session,
            sessionId,
        });
    }
    return {
        chunkId: String(chunkId || '').trim(),
        problem_statement: String(record && record.problem_statement || '').trim(),
        admin_note: String(record && record.admin_note || '').trim(),
        createdAt: String(record && record.createdAt || '').trim() || nowIso(),
        updatedAt: String(record && record.updatedAt || '').trim() || nowIso(),
        considering_issue_sessions: normalizedSessions,
        apply_review: normalizeKbApplyReview(record && record.apply_review),
    };
}

function loadKbReviewState(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const raw = readJsonIfExists(config.kbReviewStateJsonPath) || defaultState(facilityId);
    const items = raw.items && typeof raw.items === 'object' ? raw.items : {};
    const normalizedItems = {};
    for (const [chunkId, record] of Object.entries(items)) {
        normalizedItems[String(chunkId || '').trim()] = normalizeRecord(chunkId, record);
    }
    return {
        facilityId,
        updatedAt: String(raw.updatedAt || '').trim(),
        items: normalizedItems,
    };
}

function saveKbReviewState(facilityId, state) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const items = state && state.items && typeof state.items === 'object' ? state.items : {};
    const normalizedItems = {};
    for (const [chunkId, record] of Object.entries(items)) {
        normalizedItems[String(chunkId || '').trim()] = normalizeRecord(chunkId, record);
    }
    writeJsonAtomic(config.kbReviewStateJsonPath, {
        facilityId,
        updatedAt: nowIso(),
        items: normalizedItems,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_review.state.saved',
        entityType: 'kb_review_state',
        entityId: facilityId,
        actor: 'system',
        payload: {
            facilityId,
            updatedAt: nowIso(),
            items: normalizedItems,
        },
    });
    return loadKbReviewState(facilityId);
}

function ensureKbReviewRecord(facilityId, chunkId) {
    const state = loadKbReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const id = String(chunkId || '').trim();
    if (!id) throw new Error('Missing chunkId');
    if (!state.items[id]) {
        state.items[id] = normalizeRecord(id, {});
    }
    state.items[id].updatedAt = nowIso();
    const saved = saveKbReviewState(facilityId, state);
    return saved.items[id];
}

function getKbReviewItem(facilityId, chunkId) {
    const payload = buildAdminReviewChunks(
        facilityId,
        ['pending_review', 'considering_issue', 'continued', 'redesigned', 'awaiting_operator_review', 'awaiting_apply', 'regression_failed']
    );
    if (!payload) return null;
    return (Array.isArray(payload.chunks) ? payload.chunks : []).find((item) => String(item.chunkId || '') === String(chunkId || '').trim()) || null;
}

function getKbConsideringIssueByChunkId(facilityId, chunkId) {
    const item = getKbReviewItem(facilityId, chunkId);
    if (!item) return null;
    const record = ensureKbReviewRecord(facilityId, chunkId);
    return {
        facilityId,
        chunkId: String(chunkId || '').trim(),
        item,
        record,
    };
}

function ensureKbConsideringIssueSession({ facilityId, chunkId, sessionId }) {
    const state = loadKbReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const id = String(chunkId || '').trim();
    if (!id) throw new Error('Missing chunkId');
    if (!state.items[id]) {
        state.items[id] = normalizeRecord(id, {});
    }
    const nextSessionId = String(sessionId || '').trim() || makeId('kb-considering');
    if (!state.items[id].considering_issue_sessions[nextSessionId]) {
        state.items[id].considering_issue_sessions[nextSessionId] = normalizeSession({ sessionId: nextSessionId, messages: [] });
    }
    state.items[id].updatedAt = nowIso();
    const saved = saveKbReviewState(facilityId, state);
    const item = getKbReviewItem(facilityId, id);
    return {
        chunkId: id,
        sessionId: nextSessionId,
        item,
        record: saved.items[id],
        session: saved.items[id].considering_issue_sessions[nextSessionId],
    };
}

function appendKbConsideringIssueMessage({ facilityId, chunkId, sessionId, role, content }) {
    const proposal = arguments[0] && arguments[0].proposal && typeof arguments[0].proposal === 'object'
        ? arguments[0].proposal
        : null;
    const ensured = ensureKbConsideringIssueSession({ facilityId, chunkId, sessionId });
    const state = loadKbReviewState(facilityId);
    const record = state.items[String(chunkId || '').trim()];
    const session = record.considering_issue_sessions[ensured.sessionId];
    session.messages.push({
        id: makeId('msg'),
        role: String(role || '').trim() === 'assistant' ? 'assistant' : 'user',
        content: String(content || '').trim(),
        createdAt: nowIso(),
        proposal: proposal ? {
            scope: String(proposal.scope || '').trim(),
            recommendation: String(proposal.recommendation || '').trim(),
            problemStatementDraft: String(proposal.problemStatementDraft || '').trim(),
            operatorDraft: String(proposal.operatorDraft || '').trim(),
            recreateTaskDraft: proposal.recreateTaskDraft && typeof proposal.recreateTaskDraft === 'object'
                ? {
                    topic: String(proposal.recreateTaskDraft.topic || '').trim(),
                    chunks: String(proposal.recreateTaskDraft.chunks || '').trim(),
                    currentKb: String(proposal.recreateTaskDraft.currentKb || '').trim(),
                    missing: String(proposal.recreateTaskDraft.missing || '').trim(),
                    verificationNeeded: String(proposal.recreateTaskDraft.verificationNeeded || '').trim(),
                    risk: String(proposal.recreateTaskDraft.risk || '').trim(),
                }
                : null,
        } : null,
    });
    session.updatedAt = nowIso();
    record.updatedAt = nowIso();
    const saved = saveKbReviewState(facilityId, state);
    return {
        chunkId: String(chunkId || '').trim(),
        item: getKbReviewItem(facilityId, chunkId),
        record: saved.items[String(chunkId || '').trim()],
        session: saved.items[String(chunkId || '').trim()].considering_issue_sessions[ensured.sessionId],
    };
}

function updateKbProblemStatement({ facilityId, chunkId, problemStatement }) {
    const state = loadKbReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const id = String(chunkId || '').trim();
    if (!state.items[id]) {
        state.items[id] = normalizeRecord(id, {});
    }
    state.items[id].problem_statement = String(problemStatement || '').trim();
    state.items[id].updatedAt = nowIso();
    const saved = saveKbReviewState(facilityId, state);
    return {
        chunkId: id,
        item: getKbReviewItem(facilityId, id),
        record: saved.items[id],
    };
}

function appendKbApplyReviewMessage({ facilityId, chunkId, role, content }) {
    const state = loadKbReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const id = String(chunkId || '').trim();
    if (!state.items[id]) {
        state.items[id] = normalizeRecord(id, {});
    }
    const review = state.items[id].apply_review || normalizeKbApplyReview({});
    review.messages.push({
        id: makeId('msg'),
        role: String(role || '').trim() === 'assistant' ? 'assistant' : 'user',
        content: String(content || '').trim(),
        createdAt: nowIso(),
    });
    review.updatedAt = nowIso();
    state.items[id].apply_review = review;
    state.items[id].updatedAt = nowIso();
    const saved = saveKbReviewState(facilityId, state);
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_apply.review_message.appended',
        entityType: 'kb_apply_review',
        entityId: id,
        actor: String(role || '').trim() === 'assistant' ? 'kb_apply_agent' : 'web_admin_apply',
        payload: {
            chunkId: id,
            role: String(role || '').trim() === 'assistant' ? 'assistant' : 'user',
            content: String(content || '').trim(),
            applyReview: saved.items[id].apply_review,
        },
    });
    return saved.items[id].apply_review;
}

function saveKbApplyReviewResult({
    facilityId,
    chunkId,
    customQuery,
    selectedModes,
    result,
    userMessage,
    assistantMessage,
}) {
    const state = loadKbReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const id = String(chunkId || '').trim();
    if (!state.items[id]) {
        state.items[id] = normalizeRecord(id, {});
    }
    const review = state.items[id].apply_review || normalizeKbApplyReview({});
    review.custom_query = String(customQuery || '').trim();
    review.selected_modes = Array.isArray(selectedModes) ? selectedModes.map((item) => String(item || '').trim()).filter(Boolean) : [];
    review.latest_result = normalizeKbApplyResult(result);
    if (String(userMessage || '').trim()) {
        review.messages.push({
            id: makeId('msg'),
            role: 'user',
            content: String(userMessage || '').trim(),
            createdAt: nowIso(),
        });
    }
    if (String(assistantMessage || '').trim()) {
        review.messages.push({
            id: makeId('msg'),
            role: 'assistant',
            content: String(assistantMessage || '').trim(),
            createdAt: nowIso(),
        });
    }
    review.updatedAt = nowIso();
    state.items[id].apply_review = review;
    state.items[id].updatedAt = nowIso();
    const saved = saveKbReviewState(facilityId, state);
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_apply.review_result.saved',
        entityType: 'kb_apply_review',
        entityId: id,
        actor: 'web_admin_apply',
        payload: {
            chunkId: id,
            customQuery: String(customQuery || '').trim(),
            selectedModes: Array.isArray(selectedModes) ? selectedModes.map((item) => String(item || '').trim()).filter(Boolean) : [],
            applyReview: saved.items[id].apply_review,
        },
    });
    return saved.items[id].apply_review;
}

function updateKbExecutionStatus({ facilityId, chunkId, action, status, note, extra = {} }) {
    const executionState = getOperatorReviewExecutionState(facilityId) || {};
    const executionChunks = executionState.chunks && typeof executionState.chunks === 'object'
        ? executionState.chunks
        : {};
    const previous = executionChunks[chunkId] && typeof executionChunks[chunkId] === 'object'
        ? executionChunks[chunkId]
        : {};
    executionChunks[chunkId] = {
        ...previous,
        ...extra,
        facilityId,
        chunkId,
        action: String(action || '').trim(),
        executedAt: nowIso(),
        status: String(status || '').trim(),
        note: String(note || '').trim(),
        queueSource: 'web-admin-review',
    };
    saveOperatorReviewExecutionState(facilityId, {
        facilityId,
        executedAt: nowIso(),
        queuedAt: String(executionState.queuedAt || ''),
        chunks: executionChunks,
        results: Array.isArray(executionState.results) ? executionState.results : [],
    });
    return executionChunks[chunkId];
}

function cutKbApplyFollowup({
    facilityId,
    chunkId,
    item,
    note,
}) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const currentItem = item || getKbReviewItem(facilityId, chunkId);
    if (!currentItem) throw new Error('Unknown chunkId');
    const execution = currentItem.execution && typeof currentItem.execution === 'object' ? currentItem.execution : {};
    const latestResult = currentItem.applyLatestResult && typeof currentItem.applyLatestResult === 'object'
        ? currentItem.applyLatestResult
        : null;
    const failures = latestResult
        ? (Array.isArray(latestResult.queries)
            ? latestResult.queries.filter((entry) => !entry.passed).map((entry) => ({
                kind: String(entry.kind || '').trim(),
                query: String(entry.query || '').trim(),
                failureReason: String(entry.failureReason || '').trim(),
                decisionType: String(entry.decisionType || '').trim(),
                answer: String(entry.answer || '').trim(),
                usedChunkIds: toStringList(entry.usedChunkIds),
            }))
            : [])
        : toStringList(currentItem.regressionFailures).map((entry) => ({
            kind: '',
            query: entry,
            failureReason: '',
            decisionType: '',
            answer: '',
            usedChunkIds: [],
        }));
    const followupId = makeId('followup');
    const entry = {
        id: followupId,
        created_at: nowIso(),
        status: 'open',
        facility_id: facilityId,
        source_stage: 'kb_apply',
        source_task_id: String(chunkId || '').trim(),
        source_status: String(currentItem.reviewStatus || '').trim(),
        apply_source: String(execution.applySource || '').trim(),
        topic: String(currentItem.topic || '').trim(),
        title: `${String(currentItem.topic || '派生論点').trim() || '派生論点'}: apply派生課題`,
        symptom: summarizeFollowupSymptom({ currentItem, latestResult, failures }),
        details: {
            note: String(note || '').trim(),
            execution_note: String(execution.note || '').trim(),
            case_summary: String(currentItem.caseSummary || '').trim(),
            regression_summary: String(currentItem.regressionSummary || latestResult && latestResult.summary || '').trim(),
            recommended_action: String(currentItem.recommendedAction || '').trim(),
            target_chunk_id: String(latestResult && latestResult.targetChunkId || execution.targetChunkId || '').trim(),
            proposed_chunkspec_additions: toStringList(latestResult && latestResult.proposedChunkspecAdditions || execution.proposedChunkspecAdditions),
            facts: toStringList(latestResult && latestResult.facts || currentItem.regressionFacts),
            hypotheses: toStringList(latestResult && latestResult.hypotheses || currentItem.regressionHypotheses),
            treatments: toStringList(latestResult && latestResult.treatments || currentItem.regressionTreatments),
            failures,
            queries: Array.isArray(latestResult && latestResult.queries)
                ? latestResult.queries.map((entry) => ({
                    kind: String(entry.kind || '').trim(),
                    query: String(entry.query || '').trim(),
                    passed: Boolean(entry.passed),
                    decisionType: String(entry.decisionType || '').trim(),
                    answer: String(entry.answer || '').trim(),
                    usedChunkIds: toStringList(entry.usedChunkIds),
                    failureReason: String(entry.failureReason || '').trim(),
                }))
                : [],
            messages_tail: (Array.isArray(currentItem.applyReviewMessages) ? currentItem.applyReviewMessages : []).slice(-6).map((message) => ({
                role: String(message && message.role || '').trim(),
                content: String(message && message.content || '').trim(),
                createdAt: String(message && message.createdAt || '').trim(),
            })),
        },
    };
    appendJsonlLine(config.backofficeFollowupsJsonlPath, entry);
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_apply.followup.cut',
        entityType: 'followup',
        entityId: followupId,
        actor: 'web_admin_apply',
        payload: entry,
    });
    const nextStatus = String(currentItem.reviewStatus || execution.status || '').trim() || 'awaiting_apply';
    const statusResult = updateKbExecutionStatus({
        facilityId,
        chunkId,
        action: '派生論点を切り出す',
        status: nextStatus,
        note: `followup:${followupId}${note ? ` | ${String(note).trim()}` : ''}`,
        extra: {
            followupId,
            followupSourceStage: 'kb_apply',
        },
    });
    return {
        followupId,
        followupPath: config.backofficeFollowupsJsonlPath,
        execution: statusResult,
    };
}

function markKbReviewConsideringIssue({ facilityId, chunkId, note }) {
    ensureKbReviewRecord(facilityId, chunkId);
    const state = loadKbReviewState(facilityId);
    state.items[String(chunkId || '').trim()].admin_note = String(note || '').trim();
    state.items[String(chunkId || '').trim()].updatedAt = nowIso();
    saveKbReviewState(facilityId, state);
    const result = updateKbExecutionStatus({
        facilityId,
        chunkId,
        action: '継続検討',
        status: 'considering_issue',
        note,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_review.considering_issue.marked',
        entityType: 'kb_review_item',
        entityId: String(chunkId || '').trim(),
        actor: 'web_admin_review',
        payload: {
            note: String(note || '').trim(),
            execution: result,
        },
    });
    return result;
}

function sendKbConsideringIssueToOperator({ facilityId, chunkId }) {
    const state = loadKbReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const record = state.items[String(chunkId || '').trim()] || normalizeRecord(chunkId, {});
    const note = String(record.problem_statement || record.admin_note || '').trim();
    const result = updateKbExecutionStatus({
        facilityId,
        chunkId,
        action: '運営確認へ回す',
        status: 'awaiting_operator_review',
        note,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_review.sent_to_operator',
        entityType: 'kb_review_item',
        entityId: String(chunkId || '').trim(),
        actor: 'web_admin_review',
        payload: {
            note,
            execution: result,
        },
    });
    return result;
}

function sendKbReviewToApply({ facilityId, chunkId }) {
    const state = loadKbReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const record = state.items[String(chunkId || '').trim()] || normalizeRecord(chunkId, {});
    const note = String(record.problem_statement || record.admin_note || '').trim();
    const result = updateKbExecutionStatus({
        facilityId,
        chunkId,
        action: 'KB確定でapplyへ送る',
        status: 'awaiting_apply',
        note,
        extra: {
            applySource: 'admin_confirmed',
        },
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_review.sent_to_apply',
        entityType: 'kb_review_item',
        entityId: String(chunkId || '').trim(),
        actor: 'web_admin_review',
        payload: {
            note,
            execution: result,
        },
    });
    return result;
}

function rejectKbReviewItem({ facilityId, chunkId, note }) {
    const result = updateKbExecutionStatus({
        facilityId,
        chunkId,
        action: '却下',
        status: 'stopped',
        note,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'kb_review.rejected',
        entityType: 'kb_review_item',
        entityId: String(chunkId || '').trim(),
        actor: 'web_admin_review',
        payload: {
            note: String(note || '').trim(),
            execution: result,
        },
    });
    return result;
}

function recreateKbReviewItem({
    facilityId,
    chunkId,
    draft,
    note,
    problemStatement,
}) {
    const original = getQuestionById(facilityId, chunkId);
    if (!original) throw new Error('Unknown chunkId');
    const currentItem = getKbReviewItem(facilityId, chunkId);
    const normalizedDraft = {
        topic: String(draft && draft.topic || original.topic || currentItem && currentItem.topic || '').trim(),
        chunks: String(draft && draft.chunks || original.chunks || currentItem && currentItem.chunkId || '').trim(),
        currentKb: String(draft && draft.currentKb || original.currentKb || currentItem && currentItem.currentKb || '').trim(),
        missing: String(draft && draft.missing || original.missing || currentItem && currentItem.missing || '').trim(),
        verificationNeeded: String(draft && draft.verificationNeeded || original.verificationNeeded || currentItem && currentItem.verificationNeeded || '').trim(),
        risk: String(draft && draft.risk || original.risk || currentItem && currentItem.risk || '').trim(),
    };
    const created = appendAdminTriageQuestionFromDraft({
        facilityId,
        draft: normalizedDraft,
        adminDecision: String(original.adminDecision || '').trim() || 'チャンク自体の内容を検討すべき',
        adminNote: `Recreated from ${chunkId}${note ? `: ${String(note).trim()}` : ''}`,
    });
    const nextChunkId = String(created && created.id || '').trim();
    if (!nextChunkId) {
        throw new Error('Failed to create replacement task');
    }
    if (String(problemStatement || '').trim()) {
        updateKbProblemStatement({
            facilityId,
            chunkId: nextChunkId,
            problemStatement,
        });
    }
    markKbReviewConsideringIssue({
        facilityId,
        chunkId: nextChunkId,
        note: `Recreated from ${chunkId}`,
    });
    updateKbExecutionStatus({
        facilityId,
        chunkId,
        action: '新タスクへ置換',
        status: 'stopped',
        note: `recreated_as:${nextChunkId}${note ? ` | ${String(note).trim()}` : ''}`,
        extra: {
            replacementChunkId: nextChunkId,
        },
    });
    return {
        oldChunkId: chunkId,
        newChunkId: nextChunkId,
        created: Boolean(created.created),
        item: getKbReviewItem(facilityId, nextChunkId),
        record: ensureKbReviewRecord(facilityId, nextChunkId),
    };
}

module.exports = {
    loadKbReviewState,
    saveKbReviewState,
    getKbReviewItem,
    getKbConsideringIssueByChunkId,
    ensureKbConsideringIssueSession,
    appendKbConsideringIssueMessage,
    updateKbProblemStatement,
    appendKbApplyReviewMessage,
    saveKbApplyReviewResult,
    markKbReviewConsideringIssue,
    sendKbConsideringIssueToOperator,
    sendKbReviewToApply,
    rejectKbReviewItem,
    recreateKbReviewItem,
    cutKbApplyFollowup,
    updateKbExecutionStatus,
};
