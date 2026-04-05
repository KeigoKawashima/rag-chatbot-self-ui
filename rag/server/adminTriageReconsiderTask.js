const fs = require('node:fs');
const path = require('node:path');
const { getQuestionById, saveAdminTriageSuggestion, saveAdminTriageSuggestionFailure } = require('./adminTriageStore.js');
const { reanalyzeAdminTriageQuestion } = require('./adminTriageReanalyzer.js');
const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');

function appendTaskLog(facilityId, payload) {
    const config = getOperatorReviewConfig(facilityId);
    const filePath = config && config.adminTriageReconsiderLogPath;
    if (!filePath) return;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.appendFileSync(filePath, `${JSON.stringify({
        at: new Date().toISOString(),
        ...payload,
    })}\n`, 'utf8');
}

function shorten(text, maxLen = 1200) {
    const s = String(text || '').trim();
    if (s.length <= maxLen) return s;
    return `${s.slice(0, Math.max(0, maxLen - 3))}...`;
}

async function main() {
    const facilityId = String(process.argv[2] || '').trim();
    const id = String(process.argv[3] || '').trim();
    if (!facilityId || !id) {
        throw new Error('Missing facilityId or id');
    }
    const question = getQuestionById(facilityId, id);
    if (!question) {
        throw new Error('Unknown question id');
    }
    try {
        appendTaskLog(facilityId, {
            event: 'start',
            id,
            topic: question.topic,
            chunks: question.chunks,
        });
        const suggestion = await reanalyzeAdminTriageQuestion(question);
        saveAdminTriageSuggestion({ facilityId, id, suggestion });
        appendTaskLog(facilityId, {
            event: 'success',
            id,
            topic: question.topic,
            suggestedDecision: suggestion && suggestion.suggestedDecision,
            recommendedAction: suggestion && suggestion.recommendedAction,
            caseSummary: suggestion && suggestion.caseSummary,
        });
    } catch (error) {
        const detail = [
            error && error.outputText ? `outputText=${shorten(error.outputText)}` : '',
            error && error.stdout ? `stdout=${shorten(error.stdout)}` : '',
            error && error.stderr ? `stderr=${shorten(error.stderr)}` : '',
        ].filter(Boolean).join(' | ');
        saveAdminTriageSuggestionFailure({
            facilityId,
            id,
            errorMessage: error && error.message ? String(error.message) : 'triage_reconsideration_failed',
            errorDetail: detail,
        });
        appendTaskLog(facilityId, {
            event: 'error',
            id,
            topic: question.topic,
            errorMessage: error && error.message ? String(error.message) : 'triage_reconsideration_failed',
            errorDetail: detail,
        });
        throw error;
    }
}

main().catch((error) => {
    console.error('[admin-triage-reconsider-task]', error && error.stack ? error.stack : error);
    process.exit(1);
});
