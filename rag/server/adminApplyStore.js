const { buildAdminReviewChunks } = require('./adminReviewStore.js');
const { loadKbReviewState } = require('./kbReviewStore.js');

function getAdminApplyChunks(facilityId) {
    const review = buildAdminReviewChunks(facilityId, ['awaiting_apply', 'regression_failed', 'staged_on_branch']);
    if (!review) return null;
    const kbState = loadKbReviewState(facilityId);
    const kbItems = kbState && kbState.items && typeof kbState.items === 'object' ? kbState.items : {};
    const chunks = (Array.isArray(review.chunks) ? review.chunks : [])
        .map((item) => {
            const execution = item.execution && typeof item.execution === 'object' ? item.execution : {};
            const regressionResult = execution.regressionResult && typeof execution.regressionResult === 'object'
                ? execution.regressionResult
                : {};
            const regressionAnalysis = execution.regressionAnalysis && typeof execution.regressionAnalysis === 'object'
                ? execution.regressionAnalysis
                : {};
            const applyResult = execution.applyResult && typeof execution.applyResult === 'object'
                ? execution.applyResult
                : {};
            const kbRecord = kbItems[String(item && item.chunkId || '').trim()] && typeof kbItems[String(item && item.chunkId || '').trim()] === 'object'
                ? kbItems[String(item && item.chunkId || '').trim()]
                : {};
            const applyReview = kbRecord.apply_review && typeof kbRecord.apply_review === 'object'
                ? kbRecord.apply_review
                : {};
            const latestResult = applyReview.latest_result && typeof applyReview.latest_result === 'object'
                ? applyReview.latest_result
                : null;
            return {
                ...item,
                proposedChunkspecAdditions: Array.isArray(execution.proposedChunkspecAdditions) && execution.proposedChunkspecAdditions.length > 0
                    ? execution.proposedChunkspecAdditions
                    : Array.isArray(item.proposedChunkspecAdditions)
                        ? item.proposedChunkspecAdditions
                        : [],
                regressionPassed: latestResult ? Boolean(latestResult.passed) : Boolean(regressionResult.passed),
                regressionSummary: latestResult ? String(latestResult.summary || '') : String(regressionResult.summary || ''),
                regressionFailures: latestResult
                    ? (Array.isArray(latestResult.queries) ? latestResult.queries.filter((entry) => !entry.passed).map((entry) => `[${entry.kind}] ${entry.query}: ${entry.failureReason || 'unknown'}`) : [])
                    : (Array.isArray(regressionResult.failures) ? regressionResult.failures : []),
                regressionFacts: latestResult
                    ? (Array.isArray(latestResult.facts) ? latestResult.facts : [])
                    : (Array.isArray(regressionAnalysis.facts) ? regressionAnalysis.facts : []),
                regressionHypotheses: latestResult
                    ? (Array.isArray(latestResult.hypotheses) ? latestResult.hypotheses : [])
                    : (Array.isArray(regressionAnalysis.hypotheses) ? regressionAnalysis.hypotheses : []),
                regressionTreatments: latestResult
                    ? (Array.isArray(latestResult.treatments) ? latestResult.treatments : [])
                    : (Array.isArray(regressionAnalysis.treatments) ? regressionAnalysis.treatments : []),
                applyReviewMessages: Array.isArray(applyReview.messages) ? applyReview.messages : [],
                applyCustomQuery: String(applyReview.custom_query || ''),
                applySelectedModes: Array.isArray(applyReview.selected_modes) ? applyReview.selected_modes : [],
                applyLatestResult: latestResult,
                branchName: String(applyResult.branchName || '').trim(),
                worktreePath: String(applyResult.worktreePath || '').trim(),
                stagedCommitSha: String(applyResult.commitSha || '').trim(),
                stagedDiffSummary: String(applyResult.diffSummary || '').trim(),
                stagedChangedFiles: Array.isArray(applyResult.changedFiles) ? applyResult.changedFiles : [],
                stagedAt: String(applyResult.stagedAt || '').trim(),
            };
        });
    const nextIndex = chunks.findIndex((item) => !['staged_on_branch', 'stopped'].includes(String(item.reviewStatus || '')));
    return {
        facilityId: review.facilityId,
        title: 'GNSN Admin Apply Review',
        total: chunks.length,
        nextIndex: nextIndex === -1 ? chunks.length : nextIndex,
        chunks,
    };
}

module.exports = {
    getAdminApplyChunks,
};
