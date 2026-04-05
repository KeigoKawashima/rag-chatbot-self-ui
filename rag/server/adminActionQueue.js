const {
    getOperatorReviewApprovalState,
    saveOperatorReviewApprovalState,
    getOperatorReviewExecutionState,
    saveOperatorReviewExecutionState,
} = require('./operatorReviewStore.js');

function queueStatusForChannel(channel, action) {
    if (channel === 'web-admin-apply') return 'queued_apply';
    if (String(action || '').trim() === '運営確認へ回す') return 'awaiting_operator_review';
    return 'queued_review';
}

function enqueueAdminAction({ facilityId, chunkId, action, note, channel }) {
    const now = new Date().toISOString();
    const approvalState = getOperatorReviewApprovalState(facilityId) || {};
    const approvalChunks = approvalState.chunks && typeof approvalState.chunks === 'object'
        ? approvalState.chunks
        : {};

    approvalChunks[chunkId] = {
        facilityId,
        chunkId,
        channel,
        threadTs: `web-${Date.now()}`,
        lastProcessedReplyTs: now,
        action,
        approvalPrompt: String(note || ''),
        rawText: `${action}: ${String(note || '')}`.trim(),
        processedAt: now,
    };

    saveOperatorReviewApprovalState(facilityId, {
        facilityId,
        processedAt: now,
        chunks: approvalChunks,
    });

    const executionState = getOperatorReviewExecutionState(facilityId) || {};
    const executionChunks = executionState.chunks && typeof executionState.chunks === 'object'
        ? executionState.chunks
        : {};
    const previousChunk = executionChunks[chunkId] && typeof executionChunks[chunkId] === 'object'
        ? executionChunks[chunkId]
        : {};
    executionChunks[chunkId] = {
        ...previousChunk,
        facilityId,
        chunkId,
        action,
        queuedAt: now,
        status: queueStatusForChannel(channel, action),
        queueSource: channel,
        note: String(note || ''),
    };
    saveOperatorReviewExecutionState(facilityId, {
        facilityId,
        executedAt: String(executionState.executedAt || ''),
        queuedAt: now,
        chunks: executionChunks,
        results: Array.isArray(executionState.results) ? executionState.results : [],
    });

    return {
        ok: true,
        facilityId,
        chunkId,
        action,
        queuedAt: now,
        queueStatus: queueStatusForChannel(channel, action),
    };
}

module.exports = {
    enqueueAdminAction,
};
