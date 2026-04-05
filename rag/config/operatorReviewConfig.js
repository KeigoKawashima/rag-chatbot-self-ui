const path = require('node:path');
const PROJECT_ROOT = path.resolve(process.cwd());

function resolveStateNamespace() {
    const raw = String(process.env.OPERATOR_REVIEW_STATE_NAMESPACE || '').trim();
    if (!raw) return '';
    return raw.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function withNamespace(targetPath, namespace) {
    const ns = String(namespace || '').trim();
    if (!ns) return targetPath;
    const dir = path.dirname(targetPath);
    const file = path.basename(targetPath);
    return path.join(dir, ns, file);
}

const OPERATOR_REVIEW_CONFIG = {
    HKN001GNSN: {
        facilityId: 'HKN001GNSN',
        brandSlug: 'noel',
        siteSlug: 'gensen',
        adminHomeSourcePath: '/yado-chat/noel/gensen/admin/',
        adminFaqSourcePath: '/yado-chat/noel/gensen/admin/faq/',
        adminFaqTriageSourcePath: '/yado-chat/noel/gensen/admin/faq/triage/',
        adminFaqKeySourcePath: '/yado-chat/noel/gensen/admin/faq/key/',
        adminFaqKeyApplySourcePath: '/yado-chat/noel/gensen/admin/faq/key/apply/',
        adminFaqDocumentSourcePath: '/yado-chat/noel/gensen/admin/faq/document/',
        adminFaqDocumentConsideringIssueSourcePath: '/yado-chat/noel/gensen/admin/faq/document/considering_issue/',
        adminFaqDocumentApplySourcePath: '/yado-chat/noel/gensen/admin/faq/document/apply/',
        sourcePath: '/yado-chat/noel/gensen/operator/kb/review/',
        operatorKbSourcePath: '/yado-chat/noel/gensen/operator/kb/',
        operatorKbReviewSourcePath: '/yado-chat/noel/gensen/operator/kb/review/',
        operatorFaqSourcePath: '/yado-chat/noel/gensen/operator/faq/',
        adminTriageSourcePath: '/yado-chat/noel/gensen/admin/kb/triage/',
        adminReviewSourcePath: '/yado-chat/noel/gensen/admin/kb/review/',
        adminReviewConsideringIssueSourcePath: '/yado-chat/noel/gensen/admin/kb/review/considering_issue/',
        adminApplySourcePath: '/yado-chat/noel/gensen/admin/kb/apply/',
        faqReviewStateJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/faq_review/HKN001GNSN.state.json'),
        kbReviewStateJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.kb-review-state.json'),
        faqCatalogJsonPath: path.resolve(PROJECT_ROOT, 'rag/data/faq_tier1/faq_gnsn_topic_key_draft.json'),
        officialSiteEvidencePath: path.resolve(PROJECT_ROOT, 'rag/docs/source_evidence/HKN001GNSN_official_site.md'),
        questionsTsvPath: path.resolve(PROJECT_ROOT, 'rag/docs/gensen_kb_incomplete_candidates.tsv'),
        candidateTriageTsvPath: path.resolve(PROJECT_ROOT, 'rag/docs/gensen_kb_candidate_triage.tsv'),
        answerRemapJsonPath: path.resolve(PROJECT_ROOT, 'rag/docs/operator_review_answer_remap/HKN001GNSN.json'),
        eventsJsonlPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.events.jsonl'),
        adminTriageJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.admin-triage.json'),
        adminTriageReconsiderLogPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.admin-triage-reconsider.log'),
        followupsTsvPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.followups.tsv'),
        answersJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.answers.json'),
        batchStateJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.batch-state.json'),
        evaluationJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.evaluation.json'),
        draftMdPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.chunkspec-draft.md'),
        notificationStateJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.notification.json'),
        approvalStateJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.approval.json'),
        executionStateJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.execution.json'),
        regressionAnalysisJsonPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.regression-analysis.json'),
        regressionAnalysisMdPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.regression-analysis.md'),
        regressionAnalysisRunLogPath: path.resolve(PROJECT_ROOT, 'scripts/_logs/operator_review/HKN001GNSN.regression-analysis-runlog.json'),
        backofficeFollowupsJsonlPath: path.resolve(PROJECT_ROOT, 'rag/docs/backoffice_followups/HKN001GNSN.followups.jsonl'),
        title: 'GNSN 運営確認',
    },
};

function getOperatorReviewConfig(facilityId) {
    const key = String(facilityId || '').trim();
    if (!key) return null;
    const base = OPERATOR_REVIEW_CONFIG[key] || null;
    if (!base) return null;
    const namespace = resolveStateNamespace();
    if (!namespace) return base;
    return {
        ...base,
        adminTriageJsonPath: withNamespace(base.adminTriageJsonPath, namespace),
        eventsJsonlPath: withNamespace(base.eventsJsonlPath, namespace),
        adminTriageReconsiderLogPath: withNamespace(base.adminTriageReconsiderLogPath, namespace),
        followupsTsvPath: withNamespace(base.followupsTsvPath, namespace),
        answersJsonPath: withNamespace(base.answersJsonPath, namespace),
        batchStateJsonPath: withNamespace(base.batchStateJsonPath, namespace),
        evaluationJsonPath: withNamespace(base.evaluationJsonPath, namespace),
        draftMdPath: withNamespace(base.draftMdPath, namespace),
        notificationStateJsonPath: withNamespace(base.notificationStateJsonPath, namespace),
        approvalStateJsonPath: withNamespace(base.approvalStateJsonPath, namespace),
        executionStateJsonPath: withNamespace(base.executionStateJsonPath, namespace),
        regressionAnalysisJsonPath: withNamespace(base.regressionAnalysisJsonPath, namespace),
        regressionAnalysisMdPath: withNamespace(base.regressionAnalysisMdPath, namespace),
        regressionAnalysisRunLogPath: withNamespace(base.regressionAnalysisRunLogPath, namespace),
        backofficeFollowupsJsonlPath: withNamespace(base.backofficeFollowupsJsonlPath, namespace),
        faqReviewStateJsonPath: withNamespace(base.faqReviewStateJsonPath, namespace),
        kbReviewStateJsonPath: withNamespace(base.kbReviewStateJsonPath, namespace),
    };
}

function listOperatorReviewConfigs() {
    return Object.values(OPERATOR_REVIEW_CONFIG);
}

module.exports = {
    getOperatorReviewConfig,
    listOperatorReviewConfigs,
};
