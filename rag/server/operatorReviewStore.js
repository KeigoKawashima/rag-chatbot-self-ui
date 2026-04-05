const fs = require('node:fs');
const path = require('node:path');

const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');
const { buildQuestionId, buildQuestionSignature } = require('./backofficeQuestionId.js');
const { appendBackofficeEvent } = require('./backofficeEventLog.js');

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

function serializeTsv(headers, rows) {
    const safeHeaders = Array.isArray(headers) ? headers : [];
    const body = (Array.isArray(rows) ? rows : []).map((row) =>
        safeHeaders
            .map((header) => String(row && row[header] != null ? row[header] : '').replace(/\t/g, ' ').replace(/\r?\n/g, ' '))
            .join('\t')
    );
    return [safeHeaders.join('\t'), ...body].join('\n');
}

function readJsonIfExists(filePath) {
    try {
        const raw = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(raw);
    } catch (_) {
        return null;
    }
}

function writeJsonAtomic(filePath, value) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function mergeExecutionStatePayload(existing, incoming) {
    const existingPayload = existing && typeof existing === 'object' ? existing : {};
    const incomingPayload = incoming && typeof incoming === 'object' ? incoming : {};
    const existingChunks = existingPayload.chunks && typeof existingPayload.chunks === 'object'
        ? existingPayload.chunks
        : {};
    const incomingChunks = incomingPayload.chunks && typeof incomingPayload.chunks === 'object'
        ? incomingPayload.chunks
        : {};
    const mergedResults = Array.isArray(incomingPayload.results)
        ? incomingPayload.results
        : (Array.isArray(existingPayload.results) ? existingPayload.results : []);
    return {
        ...existingPayload,
        ...incomingPayload,
        facilityId: String(incomingPayload.facilityId || existingPayload.facilityId || '').trim(),
        chunks: {
            ...existingChunks,
            ...incomingChunks,
        },
        results: mergedResults,
    };
}

function uniq(values) {
    return Array.from(new Set((Array.isArray(values) ? values : []).filter(Boolean)));
}

function normalizeChunkSet(value) {
    return String(value || '')
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .sort()
        .join(',');
}

function parseVerificationLines(text) {
    return String(text || '')
        .split(/\r?\n/)
        .map((value) => value.trim())
        .filter(Boolean);
}

function loadAwaitingOperatorRows(config) {
    const execution = readJsonIfExists(config.executionStateJsonPath);
    const executionChunks = execution && execution.chunks && typeof execution.chunks === 'object'
        ? execution.chunks
        : {};
    const awaitingIds = new Set(
        Object.entries(executionChunks)
            .filter(([, item]) => item && typeof item === 'object' && String(item.status || '').trim() === 'awaiting_operator_review')
            .map(([chunkId]) => String(chunkId || '').trim())
            .filter(Boolean)
    );
    if (awaitingIds.size === 0) return [];
    let sourceRows = [];
    try {
        sourceRows = parseTsv(fs.readFileSync(config.questionsTsvPath, 'utf8'));
    } catch (_) {
        sourceRows = [];
    }
    return sourceRows
        .filter((row) => {
            const questionId = buildQuestionId(config.facilityId, row);
            return awaitingIds.has(questionId);
        })
        .map((row) => ({
            topic: String(row && row.topic || '').trim(),
            chunks: String(row && row.chunks || '').trim(),
            currentKb: String(row && row.currentKb || '').trim(),
            risk: String(row && (row.hypotheticalRisk || row.risk) || '').trim(),
            missing: String(row && row.missing || '').trim(),
            verificationNeeded: String(row && row.verificationNeeded || '').trim(),
            __source: 'admin-review',
        }));
}

function readQuestionsRows(config) {
    const awaitingRows = loadAwaitingOperatorRows(config);
    const deduped = [];
    const seen = new Set();
    for (const row of awaitingRows) {
        const key = [
            String(row && row.topic || '').trim(),
            normalizeChunkSet(row && row.chunks || ''),
            String(row && row.verificationNeeded || '').trim(),
        ].join('::');
        if (!key || seen.has(key)) continue;
        seen.add(key);
        deduped.push(row);
    }
    return deduped;
}

function loadQuestionsFromTsv(config) {
    const rows = readQuestionsRows(config);
    return rows.map((row) => ({
        id: buildQuestionId(config.facilityId, row),
        facilityId: config.facilityId,
        topic: row.topic || '',
        chunks: row.chunks || '',
        currentKb: row.currentKb || '',
        risk: row.hypotheticalRisk || row.risk || '',
        missing: row.missing || '',
        verificationNeeded: row.verificationNeeded || '',
        placeholder: '分かる範囲で短くご回答ください',
    }));
}

function loadSavedAnswers(config) {
    const saved = readJsonIfExists(config.answersJsonPath);
    if (!saved || typeof saved !== 'object') return { answersById: {} };
    const answersById = saved.answersById && typeof saved.answersById === 'object' ? saved.answersById : {};
    return { answersById };
}

function loadAnswerRemap(config) {
    const saved = readJsonIfExists(config.answerRemapJsonPath);
    if (!saved || typeof saved !== 'object') return { byAnswerId: {} };
    const rows = Array.isArray(saved.answers) ? saved.answers : [];
    const byAnswerId = {};
    for (const row of rows) {
        const answerId = String(row && row.answerId || '').trim();
        if (!answerId) continue;
        byAnswerId[answerId] = {
            topic: String(row && row.topic || '').trim(),
            chunks: String(row && row.chunks || '').trim(),
            verificationNeeded: String(row && row.verificationNeeded || '').trim(),
            note: String(row && row.note || '').trim(),
        };
    }
    return { byAnswerId };
}

function loadBatchState(config) {
    const saved = readJsonIfExists(config.batchStateJsonPath);
    if (!saved || typeof saved !== 'object') {
        return {
            lastEvaluatedAt: '',
            lastTriggeredAt: '',
            lastBatchAnswerIds: [],
        };
    }
    return {
        lastEvaluatedAt: String(saved.lastEvaluatedAt || ''),
        lastTriggeredAt: String(saved.lastTriggeredAt || ''),
        lastBatchAnswerIds: Array.isArray(saved.lastBatchAnswerIds) ? saved.lastBatchAnswerIds.map(String) : [],
    };
}

function mergeAnswerRecords(records) {
    const safeRecords = Array.isArray(records) ? records : [];
    const answered = safeRecords.filter((item) => String(item && item.status || '').trim() === 'answered');
    const skipped = safeRecords.filter((item) => String(item && item.status || '').trim() === 'skipped');
    const winner = answered.length > 0 ? answered : skipped.length > 0 ? skipped : [];
    const status = answered.length > 0 ? 'answered' : skipped.length > 0 ? 'skipped' : 'pending';
    const sorted = winner
        .slice()
        .sort((a, b) => String(a && a.updatedAt || '').localeCompare(String(b && b.updatedAt || '')));
    const answer = sorted
        .map((item) => String(item && item.answer || '').trim())
        .filter(Boolean)
        .join('\n\n');
    const updatedAt = sorted.length > 0 ? String(sorted[sorted.length - 1].updatedAt || '') : '';
    return {
        status,
        answer,
        updatedAt,
        matchedAnswers: sorted,
    };
}

function mergeQuestionsWithAnswers(questions, answersById, answerRemap) {
    const questionBuckets = new Map();
    const bySignature = new Map();
    const byTopicAndChunks = new Map();
    for (const question of questions) {
        questionBuckets.set(question.id, []);
        const signature = buildQuestionSignature(question.facilityId, question);
        bySignature.set(signature, question.id);
        const topicAndChunks = `${String(question.topic || '').trim()}::${normalizeChunkSet(question.chunks)}`;
        if (!byTopicAndChunks.has(topicAndChunks)) byTopicAndChunks.set(topicAndChunks, []);
        byTopicAndChunks.get(topicAndChunks).push(question.id);
    }

    const usedAnswerIds = new Set();
    for (const question of questions) {
        const saved = answersById[question.id];
        if (!saved || typeof saved !== 'object') continue;
        questionBuckets.get(question.id).push({
            answerId: question.id,
            ...saved,
        });
        usedAnswerIds.add(question.id);
    }

    const remapByAnswerId = answerRemap && typeof answerRemap === 'object' ? answerRemap.byAnswerId || {} : {};
    for (const [answerId, saved] of Object.entries(answersById || {})) {
        if (usedAnswerIds.has(answerId)) continue;
        if (!saved || typeof saved !== 'object') continue;
        const savedQuestion = saved.question && typeof saved.question === 'object' ? saved.question : null;
        const fallback = remapByAnswerId[answerId] && typeof remapByAnswerId[answerId] === 'object'
            ? remapByAnswerId[answerId]
            : null;
        const signature = savedQuestion && savedQuestion.signature
            ? String(savedQuestion.signature)
            : fallback
                ? buildQuestionSignature(
                    savedQuestion && savedQuestion.facilityId ? savedQuestion.facilityId : questions[0] && questions[0].facilityId,
                    fallback
                )
                : '';
        let targetQuestionId = signature ? bySignature.get(signature) : '';
        if (!targetQuestionId) {
            const topic = String(savedQuestion && savedQuestion.topic || fallback && fallback.topic || '').trim();
            const chunks = normalizeChunkSet(savedQuestion && savedQuestion.chunks || fallback && fallback.chunks || '');
            const bucket = byTopicAndChunks.get(`${topic}::${chunks}`) || [];
            if (bucket.length === 1) targetQuestionId = bucket[0];
        }
        if (!targetQuestionId) continue;
        questionBuckets.get(targetQuestionId).push({
            answerId,
            ...saved,
        });
    }

    return questions.map((question) => {
        const merged = mergeAnswerRecords(questionBuckets.get(question.id));
        return {
            ...question,
            status: merged.status,
            answer: merged.answer,
            updatedAt: merged.updatedAt,
            matchedAnswers: merged.matchedAnswers,
        };
    });
}

function getOperatorReviewQuestions(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const questions = loadQuestionsFromTsv(config);
    const saved = loadSavedAnswers(config);
    const answerRemap = loadAnswerRemap(config);
    const merged = mergeQuestionsWithAnswers(questions, saved.answersById, answerRemap);
    const firstPendingIndex = merged.findIndex((item) => item.status !== 'answered');
    const nextIndex = firstPendingIndex === -1 ? merged.length : firstPendingIndex;
    return {
        facilityId: config.facilityId,
        title: config.title,
        sourcePath: config.sourcePath,
        total: merged.length,
        answeredCount: merged.filter((item) => item.status === 'answered').length,
        unansweredCount: merged.filter((item) => item.status !== 'answered').length,
        nextIndex: merged.length === 0 ? 0 : nextIndex,
        questions: merged,
    };
}

function getOperatorReviewAnswerSnapshot(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const questions = loadQuestionsFromTsv(config);
    const saved = loadSavedAnswers(config);
    const answerRemap = loadAnswerRemap(config);
    const merged = mergeQuestionsWithAnswers(questions, saved.answersById, answerRemap);
    return {
        facilityId: config.facilityId,
        title: config.title,
        sourcePath: config.sourcePath,
        questions: merged,
    };
}

function getOperatorReviewBatchStatus(facilityId, now = Date.now()) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const snapshot = getOperatorReviewAnswerSnapshot(facilityId);
    const state = loadBatchState(config);
    const lastEvaluatedMs = Date.parse(state.lastEvaluatedAt || '');
    const answeredItems = snapshot.questions
        .filter((item) => item.status === 'answered' || item.status === 'skipped')
        .filter((item) => {
            const updatedMs = Date.parse(item.updatedAt || '');
            if (!Number.isFinite(updatedMs)) return false;
            if (!Number.isFinite(lastEvaluatedMs)) return true;
            return updatedMs > lastEvaluatedMs;
        })
        .sort((a, b) => Date.parse(a.updatedAt || '') - Date.parse(b.updatedAt || ''));
    const newAnswerIds = answeredItems.map((item) => item.id);
    const answeredCount = answeredItems.length;
    const lastAnsweredAt = answeredItems.length ? answeredItems[answeredItems.length - 1].updatedAt : '';
    const lastAnsweredMs = Date.parse(lastAnsweredAt || '');
    const idleMs = Number.isFinite(lastAnsweredMs) ? Math.max(0, now - lastAnsweredMs) : null;
    const shouldTriggerByCount = answeredCount >= 10;
    const shouldTriggerByIdle = answeredCount > 0 && Number.isFinite(idleMs) && idleMs >= 15 * 60 * 1000;
    const topics = [];
    const topicsSeen = new Set();
    for (const item of answeredItems) {
        if (topicsSeen.has(item.topic)) continue;
        topicsSeen.add(item.topic);
        topics.push(item.topic);
    }
    return {
        facilityId: config.facilityId,
        title: config.title,
        answeredCount,
        newAnswerIds,
        lastAnsweredAt,
        idleMs,
        shouldTrigger: shouldTriggerByCount || shouldTriggerByIdle,
        triggerReason: shouldTriggerByCount ? 'count' : shouldTriggerByIdle ? 'idle' : 'not_ready',
        topics,
        items: answeredItems,
        state,
    };
}

function getOperatorReviewForceBatchStatus(facilityId, now = Date.now()) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const snapshot = getOperatorReviewAnswerSnapshot(facilityId);
    const state = loadBatchState(config);
    const answeredItems = snapshot.questions
        .filter((item) => item.status === 'answered' || item.status === 'skipped')
        .sort((a, b) => Date.parse(a.updatedAt || '') - Date.parse(b.updatedAt || ''));
    const newAnswerIds = answeredItems.map((item) => item.id);
    const answeredCount = answeredItems.length;
    const lastAnsweredAt = answeredItems.length ? answeredItems[answeredItems.length - 1].updatedAt : '';
    const lastAnsweredMs = Date.parse(lastAnsweredAt || '');
    const idleMs = Number.isFinite(lastAnsweredMs) ? Math.max(0, now - lastAnsweredMs) : null;
    const topics = [];
    const topicsSeen = new Set();
    for (const item of answeredItems) {
        if (topicsSeen.has(item.topic)) continue;
        topicsSeen.add(item.topic);
        topics.push(item.topic);
    }
    return {
        facilityId: config.facilityId,
        title: config.title,
        answeredCount,
        newAnswerIds,
        lastAnsweredAt,
        idleMs,
        shouldTrigger: answeredCount > 0,
        triggerReason: answeredCount > 0 ? 'force' : 'not_ready',
        topics,
        items: answeredItems,
        state,
    };
}

function markOperatorReviewBatchEvaluated(facilityId, batchStatus) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) {
        throw new Error('Unknown facilityId');
    }
    const nowIso = new Date().toISOString();
    writeJsonAtomic(config.batchStateJsonPath, {
        facilityId: config.facilityId,
        lastEvaluatedAt: nowIso,
        lastTriggeredAt: nowIso,
        lastBatchAnswerIds: Array.isArray(batchStatus && batchStatus.newAnswerIds) ? batchStatus.newAnswerIds : [],
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.batch.marked_evaluated',
        entityType: 'batch_state',
        entityId: config.facilityId,
        actor: 'system',
        payload: {
            facilityId: config.facilityId,
            lastEvaluatedAt: nowIso,
            lastTriggeredAt: nowIso,
            lastBatchAnswerIds: Array.isArray(batchStatus && batchStatus.newAnswerIds) ? batchStatus.newAnswerIds : [],
        },
    });
    return {
        ok: true,
        facilityId: config.facilityId,
        lastEvaluatedAt: nowIso,
    };
}

function saveOperatorReviewAnswer({ facilityId, id, answer, status }) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) {
        throw new Error('Unknown facilityId');
    }
    const questions = loadQuestionsFromTsv(config);
    const target = questions.find((item) => item.id === id);
    if (!target) {
        throw new Error('Unknown question id');
    }
    const payload = loadSavedAnswers(config);
    payload.answersById[id] = {
        answer: String(answer || ''),
        status: String(status || 'pending'),
        updatedAt: new Date().toISOString(),
        question: {
            facilityId: config.facilityId,
            signature: buildQuestionSignature(config.facilityId, target),
            topic: target.topic,
            chunks: target.chunks,
            currentKb: target.currentKb,
            risk: target.risk,
            missing: target.missing,
            verificationNeeded: target.verificationNeeded,
        },
    };
    fs.mkdirSync(path.dirname(config.answersJsonPath), { recursive: true });
    writeJsonAtomic(config.answersJsonPath, {
        facilityId: config.facilityId,
        updatedAt: new Date().toISOString(),
        answersById: payload.answersById,
    });
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.answer.saved',
        entityType: 'answer',
        entityId: String(id || '').trim(),
        actor: 'web_operator_review',
        payload: {
            status: String(status || 'pending'),
            answer: String(answer || ''),
            question: payload.answersById[id] && payload.answersById[id].question ? payload.answersById[id].question : {},
        },
    });
    return {
        ok: true,
        questionId: id,
        status: String(status || 'pending'),
    };
}

function upsertOperatorReviewFollowups(facilityId, followups) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const headers = ['topic', 'chunks', 'currentKb', 'risk', 'missing', 'verificationNeeded'];
    let existingRows = [];
    try {
        existingRows = parseTsv(fs.readFileSync(config.followupsTsvPath, 'utf8'));
    } catch (_) {
        existingRows = [];
    }
    const nextRows = Array.isArray(followups) ? followups : [];
    const seen = new Set();
    const merged = [];
    for (const row of [...nextRows, ...existingRows]) {
        const key = [
            String(row && row.topic || '').trim(),
            String(row && row.verificationNeeded || '').trim(),
            String(row && row.chunks || '').trim(),
        ].join('::');
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push({
            topic: String(row && row.topic || '').trim(),
            chunks: String(row && row.chunks || '').trim(),
            currentKb: String(row && row.currentKb || '').trim(),
            risk: String(row && (row.hypotheticalRisk || row.risk) || '').trim(),
            missing: String(row && row.missing || '').trim(),
            verificationNeeded: String(row && row.verificationNeeded || '').trim(),
        });
    }
    fs.mkdirSync(path.dirname(config.followupsTsvPath), { recursive: true });
    fs.writeFileSync(config.followupsTsvPath, serializeTsv(headers, merged), 'utf8');
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.followups.upserted',
        entityType: 'followups',
        entityId: config.facilityId,
        actor: 'system',
        payload: {
            count: merged.length,
            rows: merged,
        },
    });
    return {
        ok: true,
        count: merged.length,
        path: config.followupsTsvPath,
    };
}

function writeOperatorReviewEvaluationOutputs(facilityId, payload) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    writeJsonAtomic(config.evaluationJsonPath, payload);
    if (payload && payload.draftMarkdown) {
        fs.mkdirSync(path.dirname(config.draftMdPath), { recursive: true });
        fs.writeFileSync(config.draftMdPath, String(payload.draftMarkdown), 'utf8');
    }
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.evaluation.saved',
        entityType: 'evaluation',
        entityId: config.facilityId,
        actor: 'system',
        payload,
    });
    return {
        ok: true,
        evaluationJsonPath: config.evaluationJsonPath,
        draftMdPath: config.draftMdPath,
    };
}

function getOperatorReviewEvaluation(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const payload = readJsonIfExists(config.evaluationJsonPath);
    if (!payload || typeof payload !== 'object') return null;
    return payload;
}

function getOperatorReviewNotificationState(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const payload = readJsonIfExists(config.notificationStateJsonPath);
    if (!payload || typeof payload !== 'object') return null;
    return payload;
}

function getOperatorReviewNotificationHistory(facilityId) {
    const payload = getOperatorReviewNotificationState(facilityId);
    if (!payload || typeof payload !== 'object') return [];
    const history = Array.isArray(payload.history) ? payload.history : [];
    return history.filter((item) => item && typeof item === 'object');
}

function getOperatorReviewNotificationChunkEntries(facilityId, chunkId) {
    const payload = getOperatorReviewNotificationState(facilityId);
    if (!payload || typeof payload !== 'object') return [];
    const targetChunkId = String(chunkId || '').trim();
    const snapshots = [];
    if (Array.isArray(payload.chunks) && payload.chunks.length > 0) {
        snapshots.push({
            notifiedAt: String(payload.notifiedAt || ''),
            evaluationGeneratedAt: String(payload.evaluationGeneratedAt || ''),
            batchStatus: payload.batchStatus && typeof payload.batchStatus === 'object' ? payload.batchStatus : {},
            chunks: payload.chunks,
        });
    }
    const history = Array.isArray(payload.history) ? payload.history : [];
    for (const item of history) {
        if (item && typeof item === 'object' && Array.isArray(item.chunks) && item.chunks.length > 0) {
            snapshots.push(item);
        }
    }
    const flat = [];
    for (const snap of snapshots) {
        for (const chunk of snap.chunks) {
            const currentChunkId = String(chunk && chunk.chunkId || '').trim();
            if (!currentChunkId) continue;
            if (targetChunkId && currentChunkId !== targetChunkId) continue;
            flat.push({
                chunkId: currentChunkId,
                topic: String(chunk && chunk.topic || '').trim(),
                channel: String(chunk && chunk.channel || '').trim(),
                threadTs: String(chunk && chunk.threadTs || '').trim(),
                error: String(chunk && chunk.error || '').trim(),
                ok: Boolean(chunk && chunk.ok),
                notifiedAt: String(snap && snap.notifiedAt || ''),
                evaluationGeneratedAt: String(snap && snap.evaluationGeneratedAt || ''),
                batchStatus: snap && snap.batchStatus && typeof snap.batchStatus === 'object' ? snap.batchStatus : {},
            });
        }
    }
    return flat;
}

function getOperatorReviewNotificationChunkState(facilityId, chunkId) {
    const entries = getOperatorReviewNotificationChunkEntries(facilityId, chunkId);
    if (entries.length === 0) return null;
    return entries
        .slice()
        .sort((a, b) => String(b.notifiedAt || '').localeCompare(String(a.notifiedAt || '')))[0];
}

function saveOperatorReviewNotificationState(facilityId, payload) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    writeJsonAtomic(config.notificationStateJsonPath, payload);
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.notification.saved',
        entityType: 'notification',
        entityId: config.facilityId,
        actor: 'system',
        payload,
    });
    return {
        ok: true,
        path: config.notificationStateJsonPath,
    };
}

function getOperatorReviewApprovalState(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const payload = readJsonIfExists(config.approvalStateJsonPath);
    if (!payload || typeof payload !== 'object') return null;
    return payload;
}

function getOperatorReviewApprovalChunks(facilityId) {
    const payload = getOperatorReviewApprovalState(facilityId);
    if (!payload || typeof payload !== 'object') return [];
    const chunks = payload.chunks && typeof payload.chunks === 'object' ? payload.chunks : {};
    return Object.entries(chunks).map(([chunkId, value]) => ({
        chunkId: String(chunkId),
        ...(value && typeof value === 'object' ? value : {}),
    }));
}

const OPERATOR_REVIEW_QUEUE_HEARTBEAT_MS = 10 * 60 * 1000;

function reviveStaleOperatorReviewQueuedActions(facilityId, options = {}) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return { revived: 0, chunks: [] };

    const staleMs = Math.max(
        60 * 1000,
        Number(options.staleMs || OPERATOR_REVIEW_QUEUE_HEARTBEAT_MS) || OPERATOR_REVIEW_QUEUE_HEARTBEAT_MS
    );
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const executionState = getOperatorReviewExecutionState(facilityId) || {};
    const executionChunks = executionState.chunks && typeof executionState.chunks === 'object'
        ? executionState.chunks
        : {};
    const approvalState = getOperatorReviewApprovalState(facilityId) || {};
    const approvalChunks = approvalState.chunks && typeof approvalState.chunks === 'object'
        ? approvalState.chunks
        : {};

    let revived = 0;
    const revivedChunks = [];
    const nextApprovalChunks = { ...approvalChunks };

    for (const [chunkId, chunkExecution] of Object.entries(executionChunks)) {
        if (!chunkExecution || typeof chunkExecution !== 'object') continue;
        const status = String(chunkExecution.status || '').trim();
        if (!['queued_review', 'queued_apply'].includes(status)) continue;

        const queuedAt = String(chunkExecution.queuedAt || '').trim();
        const queuedMs = Date.parse(queuedAt);
        if (!Number.isFinite(queuedMs) || nowMs - queuedMs < staleMs) continue;

        const existingApproval = nextApprovalChunks[chunkId] && typeof nextApprovalChunks[chunkId] === 'object'
            ? nextApprovalChunks[chunkId]
            : null;
        if (existingApproval && String(existingApproval.action || '').trim()) continue;

        const action = String(chunkExecution.action || '').trim();
        if (!action) continue;

        const channel = String(chunkExecution.queueSource || '').trim() || (
            status === 'queued_apply' ? 'web-admin-apply' : 'web-admin-review'
        );

        nextApprovalChunks[chunkId] = {
            facilityId,
            chunkId,
            channel,
            threadTs: `heartbeat-${chunkId}-${Date.now()}`,
            lastProcessedReplyTs: nowIso,
            action,
            approvalPrompt: String(chunkExecution.note || ''),
            rawText: `${action}: ${String(chunkExecution.note || '')}`.trim(),
            processedAt: nowIso,
            revivedByHeartbeat: true,
        };
        revived += 1;
        revivedChunks.push(String(chunkId));
    }

    if (revived > 0) {
        saveOperatorReviewApprovalState(facilityId, {
            facilityId,
            processedAt: nowIso,
            chunks: nextApprovalChunks,
        });
    }

    return {
        revived,
        chunks: revivedChunks,
    };
}

function saveOperatorReviewApprovalState(facilityId, payload) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    writeJsonAtomic(config.approvalStateJsonPath, payload);
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.approval.saved',
        entityType: 'approval',
        entityId: config.facilityId,
        actor: 'system',
        payload,
    });
    return {
        ok: true,
        path: config.approvalStateJsonPath,
    };
}

function clearOperatorReviewNotificationState(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    try {
        fs.unlinkSync(config.notificationStateJsonPath);
    } catch (error) {
        if (!error || error.code !== 'ENOENT') throw error;
    }
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.notification.cleared',
        entityType: 'notification',
        entityId: facilityId,
        actor: 'system',
        payload: {},
    });
    return {
        ok: true,
        path: config.notificationStateJsonPath,
    };
}

function clearOperatorReviewApprovalState(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    try {
        fs.unlinkSync(config.approvalStateJsonPath);
    } catch (error) {
        if (!error || error.code !== 'ENOENT') throw error;
    }
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.approval.cleared',
        entityType: 'approval',
        entityId: facilityId,
        actor: 'system',
        payload: {},
    });
    return {
        ok: true,
        path: config.approvalStateJsonPath,
    };
}

function getOperatorReviewExecutionState(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const payload = readJsonIfExists(config.executionStateJsonPath);
    if (!payload || typeof payload !== 'object') return null;
    return payload;
}

function saveOperatorReviewExecutionState(facilityId, payload) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    const previous = readJsonIfExists(config.executionStateJsonPath);
    const merged = mergeExecutionStatePayload(previous, payload);
    writeJsonAtomic(config.executionStateJsonPath, merged);
    appendBackofficeEvent({
        facilityId,
        eventType: 'operator_review.execution.saved',
        entityType: 'execution',
        entityId: facilityId,
        actor: 'system',
        payload: merged,
    });
    return {
        ok: true,
        path: config.executionStateJsonPath,
    };
}

module.exports = {
    getOperatorReviewQuestions,
    getOperatorReviewAnswerSnapshot,
    getOperatorReviewBatchStatus,
    getOperatorReviewForceBatchStatus,
    markOperatorReviewBatchEvaluated,
    saveOperatorReviewAnswer,
    getOperatorReviewNotificationState,
    getOperatorReviewNotificationHistory,
    getOperatorReviewNotificationChunkEntries,
    getOperatorReviewNotificationChunkState,
    saveOperatorReviewNotificationState,
    clearOperatorReviewNotificationState,
    getOperatorReviewApprovalState,
    getOperatorReviewApprovalChunks,
    reviveStaleOperatorReviewQueuedActions,
    saveOperatorReviewApprovalState,
    clearOperatorReviewApprovalState,
    getOperatorReviewExecutionState,
    saveOperatorReviewExecutionState,
    getOperatorReviewEvaluation,
    upsertOperatorReviewFollowups,
    writeOperatorReviewEvaluationOutputs,
};
