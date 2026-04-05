const fs = require('node:fs');
const path = require('node:path');

const namespace = process.env.OPERATOR_REVIEW_STATE_NAMESPACE || `test-${Date.now()}`;
process.env.OPERATOR_REVIEW_STATE_NAMESPACE = namespace;

const {
    saveAdminTriageDecision,
    getAdminTriageQuestions,
    getAdminTriageDecisions,
    markAdminTriageReconsiderationRunning,
    saveAdminTriageSuggestion,
} = require('../server/adminTriageStore.js');
const { reanalyzeAdminTriageQuestion } = require('../server/adminTriageReanalyzer.js');
const { getAdminReviewChunks } = require('../server/adminReviewStore.js');
const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');

const FACILITY_ID = process.env.TEST_FACILITY_ID || 'HKN001GNSN';

const CASES = [
    {
        topic: 'Wi-Fi品質',
        expectedDecision: '低価値・不要',
        adminNote: 'Mbps で示しても一般利用では判断材料になりにくい。速度は良好程度でよい。貸別荘で本格的なオフィス利用は通常想定しない。',
    },
    {
        topic: '家電備品の個数・場所',
        expectedDecision: 'チャンク自体の内容を検討すべき',
        adminNote: '個数だけでいい。場所は聞く価値なし。',
    },
    {
        topic: '夜間利用制限',
        expectedDecision: 'チャンク自体の内容を検討すべき',
        adminNote: '運営マニュアルに夜間の屋外施設利用制限がある。事実不足ではなく、通常論点と夜間制限の切り方を整理すべき。',
    },
    {
        topic: '予約変更',
        expectedDecision: 'チャンク自体の内容を検討すべき',
        adminNote: '予約変更はエスカレーションであり、KBで詳細条件を持たない。自然な問い合わせ誘導として扱うべき。',
    },
    {
        topic: '眺望・景観',
        expectedDecision: '事実を運営へ確認する',
        adminNote: '旅行体験に効く情報としてどこまで事実確認が必要かを整理したい。',
    },
];

function findQuestionByTopic(facilityId, topic) {
    const triage = getAdminTriageQuestions(facilityId);
    const all = [...(triage.questions || []), ...(triage.resolvedQuestions || [])];
    return all.find((item) => String(item.topic || '').trim() === topic) || null;
}

function resetNamespaceFiles(config) {
    const statePaths = [
        config.adminTriageJsonPath,
        config.adminTriageReconsiderLogPath,
        config.approvalStateJsonPath,
        config.executionStateJsonPath,
    ];
    for (const filePath of statePaths) {
        if (!filePath) continue;
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
    }
}

async function main() {
    const config = getOperatorReviewConfig(FACILITY_ID);
    if (!config) {
        throw new Error(`Unknown facility: ${FACILITY_ID}`);
    }
    resetNamespaceFiles(config);

    const results = [];
    for (const testCase of CASES) {
        const base = findQuestionByTopic(FACILITY_ID, testCase.topic);
        if (!base) {
            results.push({ topic: testCase.topic, error: 'QUESTION_NOT_FOUND' });
            continue;
        }

        saveAdminTriageDecision({
            facilityId: FACILITY_ID,
            id: base.id,
            adminDecision: '方針検討',
            adminNote: testCase.adminNote,
        });

        const queued = findQuestionByTopic(FACILITY_ID, testCase.topic);
        markAdminTriageReconsiderationRunning({
            facilityId: FACILITY_ID,
            id: base.id,
        });
        const suggestion = await reanalyzeAdminTriageQuestion(queued);
        saveAdminTriageSuggestion({
            facilityId: FACILITY_ID,
            id: base.id,
            suggestion,
        });

        const suggestedDecision = String(suggestion.suggestedDecision || '');
        saveAdminTriageDecision({
            facilityId: FACILITY_ID,
            id: base.id,
            adminDecision: suggestedDecision,
            adminNote: `${testCase.adminNote}\n[auto-test accepted proposal]`,
        });

        const afterTriage = getAdminTriageDecisions(FACILITY_ID);
        const saved = afterTriage && afterTriage.decisionsById ? afterTriage.decisionsById[base.id] : null;
        const review = getAdminReviewChunks(FACILITY_ID);
        const chunkIds = String(base.chunks || '').split(',').map((value) => value.trim()).filter(Boolean);
        const reviewChunk = review.chunks.find((item) => chunkIds.includes(String(item.chunkId || '')));

        results.push({
            topic: testCase.topic,
            expectedDecision: testCase.expectedDecision,
            suggestedDecision,
            pass: suggestedDecision === testCase.expectedDecision,
            proposalRevision: saved ? saved.proposalRevision : null,
            reconsiderationStatus: saved ? saved.reconsiderationStatus : null,
            caseSummary: saved ? saved.caseSummary : '',
            recommendedAction: saved ? saved.recommendedAction : '',
            reviewVisible: Boolean(reviewChunk),
            reviewChunkId: reviewChunk ? reviewChunk.chunkId : '',
            reviewCaseSummary: reviewChunk ? reviewChunk.caseSummary : '',
        });
    }

    const passed = results.filter((item) => item.pass === true).length;
    const failed = results.filter((item) => item.pass === false).length;
    console.log(JSON.stringify({
        facilityId: FACILITY_ID,
        namespace,
        passed,
        failed,
        results,
        triageStatePath: config.adminTriageJsonPath,
        triageLogPath: config.adminTriageReconsiderLogPath,
    }, null, 2));
}

main().catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
});
