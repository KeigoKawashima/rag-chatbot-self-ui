const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');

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

function uniq(values) {
    return Array.from(new Set((Array.isArray(values) ? values : []).filter(Boolean)));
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

function normalizeStringList(values) {
    return uniq(
        (Array.isArray(values) ? values : [])
            .map((value) => String(value || '').trim())
            .filter(Boolean)
    );
}

function loadFaqCatalog(config) {
    const raw = readJsonIfExists(config.faqCatalogJsonPath);
    return Array.isArray(raw) ? raw : [];
}

function saveFaqCatalog(config, catalog) {
    writeJsonAtomic(config.faqCatalogJsonPath, Array.isArray(catalog) ? catalog : []);
}

function defaultState(facilityId) {
    return {
        facilityId,
        updatedAt: '',
        keyProposals: [],
        documentProposals: [],
    };
}

function normalizeChatMessages(messages) {
    return (Array.isArray(messages) ? messages : [])
        .map((message) => ({
            id: String(message && message.id || '').trim() || makeId('msg'),
            role: String(message && message.role || '').trim() === 'assistant' ? 'assistant' : 'user',
            content: String(message && message.content || '').trim(),
            createdAt: String(message && message.createdAt || '').trim() || nowIso(),
        }))
        .filter((message) => message.content);
}

function normalizeSession(session) {
    const sessionId = String(session && session.sessionId || '').trim() || makeId('session');
    return {
        sessionId,
        createdAt: String(session && session.createdAt || '').trim() || nowIso(),
        updatedAt: String(session && session.updatedAt || '').trim() || nowIso(),
        messages: normalizeChatMessages(session && session.messages),
    };
}

function normalizeKeyProposal(proposal) {
    return {
        proposal_id: String(proposal && proposal.proposal_id || '').trim() || makeId('faq-key'),
        status: String(proposal && proposal.status || '').trim() || 'pending',
        current_query: String(proposal && proposal.current_query || '').trim(),
        current_answer: String(proposal && proposal.current_answer || '').trim(),
        current_answer_source: String(proposal && proposal.current_answer_source || '').trim() || 'runtime_answer',
        actual_selected_faq_id: String(proposal && proposal.actual_selected_faq_id || '').trim(),
        target_faq_id: String(proposal && proposal.target_faq_id || '').trim(),
        target_resolution: String(proposal && proposal.target_resolution || '').trim() || 'unknown',
        suggested_key: String(proposal && proposal.suggested_key || '').trim(),
        main_topic: String(proposal && proposal.main_topic || '').trim(),
        condition_topic: String(proposal && proposal.condition_topic || '').trim(),
        derived_topic_key_candidate: String(proposal && proposal.derived_topic_key_candidate || '').trim(),
        why_same_answer: String(proposal && proposal.why_same_answer || '').trim(),
        why_missed: String(proposal && proposal.why_missed || '').trim(),
        evidence_queries: normalizeStringList(proposal && proposal.evidence_queries),
        note: String(proposal && proposal.note || '').trim(),
        appliedAt: String(proposal && proposal.appliedAt || '').trim(),
        reviewedAt: String(proposal && proposal.reviewedAt || '').trim(),
    };
}

function normalizeDocumentProposal(proposal) {
    const sessions = proposal && proposal.considering_issue_sessions && typeof proposal.considering_issue_sessions === 'object'
        ? proposal.considering_issue_sessions
        : {};
    const normalizedSessions = {};
    for (const [sessionId, session] of Object.entries(sessions)) {
        normalizedSessions[String(sessionId || '').trim()] = normalizeSession({
            ...session,
            sessionId,
        });
    }
    return {
        proposal_id: String(proposal && proposal.proposal_id || '').trim() || makeId('faq-doc'),
        status: String(proposal && proposal.status || '').trim() || 'considering_issue',
        current_query: String(proposal && proposal.current_query || '').trim(),
        current_answer: String(proposal && proposal.current_answer || '').trim(),
        current_answer_source: String(proposal && proposal.current_answer_source || '').trim() || 'runtime_answer',
        actual_selected_faq_id: String(proposal && proposal.actual_selected_faq_id || '').trim(),
        target_faq_id: String(proposal && proposal.target_faq_id || '').trim(),
        target_resolution: String(proposal && proposal.target_resolution || '').trim() || 'unknown',
        topic_family: String(proposal && proposal.topic_family || '').trim(),
        condition_topic: String(proposal && proposal.condition_topic || '').trim(),
        problem_statement: String(proposal && proposal.problem_statement || '').trim(),
        operator_draft_answer: String(proposal && proposal.operator_draft_answer || '').trim(),
        operator_note: String(proposal && proposal.operator_note || '').trim(),
        admin_note: String(proposal && proposal.admin_note || '').trim(),
        query_topic_keys: normalizeStringList(proposal && proposal.query_topic_keys),
        derived_topic_keys: normalizeStringList(proposal && proposal.derived_topic_keys),
        sentToOperatorAt: String(proposal && proposal.sentToOperatorAt || '').trim(),
        operatorSubmittedAt: String(proposal && proposal.operatorSubmittedAt || '').trim(),
        reviewedAt: String(proposal && proposal.reviewedAt || '').trim(),
        appliedAt: String(proposal && proposal.appliedAt || '').trim(),
        topic_family_faq_ids: normalizeStringList(proposal && proposal.topic_family_faq_ids),
        considering_issue_sessions: normalizedSessions,
    };
}

function loadFaqReviewState(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const raw = readJsonIfExists(config.faqReviewStateJsonPath) || defaultState(facilityId);
    return {
        facilityId,
        updatedAt: String(raw.updatedAt || '').trim(),
        keyProposals: (Array.isArray(raw.keyProposals) ? raw.keyProposals : []).map(normalizeKeyProposal),
        documentProposals: (Array.isArray(raw.documentProposals) ? raw.documentProposals : []).map(normalizeDocumentProposal),
    };
}

function saveFaqReviewState(facilityId, state) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) throw new Error('Unknown facilityId');
    writeJsonAtomic(config.faqReviewStateJsonPath, {
        facilityId,
        updatedAt: nowIso(),
        keyProposals: (Array.isArray(state && state.keyProposals) ? state.keyProposals : []).map(normalizeKeyProposal),
        documentProposals: (Array.isArray(state && state.documentProposals) ? state.documentProposals : []).map(normalizeDocumentProposal),
    });
    return loadFaqReviewState(facilityId);
}

function inferTopicFamilyFaqs(catalog, topicFamily, explicitFaqIds) {
    const family = String(topicFamily || '').trim();
    const explicit = normalizeStringList(explicitFaqIds);
    return (Array.isArray(catalog) ? catalog : []).filter((entry) => {
        const faqId = String(entry && entry.faq_id || '').trim();
        if (!faqId) return false;
        if (explicit.includes(faqId)) return true;
        if (!family) return false;
        if (faqId === family) return true;
        return String(entry && entry.conditional_mode || '').trim() === 'derived' && faqId.startsWith(`${family}_`);
    });
}

function enrichKeyProposal(config, proposal) {
    const catalog = loadFaqCatalog(config);
    const targetFaqId = String(proposal && proposal.target_faq_id || '').trim();
    const targetFaq = catalog.find((entry) => String(entry && entry.faq_id || '').trim() === targetFaqId) || null;
    return {
        ...proposal,
        target_faq: targetFaq,
    };
}

function enrichDocumentProposal(config, proposal) {
    const catalog = loadFaqCatalog(config);
    const topicFamilyFaqs = inferTopicFamilyFaqs(catalog, proposal && proposal.topic_family, proposal && proposal.topic_family_faq_ids);
    return {
        ...proposal,
        topicFamilyFaqs,
    };
}

function buildFaqAdminSummary(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const state = loadFaqReviewState(facilityId);
    const keyPending = state.keyProposals.filter((item) => item.status === 'pending').length;
    const keyApproved = state.keyProposals.filter((item) => item.status === 'approved').length;
    const documentConsidering = state.documentProposals.filter((item) => item.status === 'considering_issue').length;
    const documentOperatorPending = state.documentProposals.filter((item) => item.status === 'sent_to_operator').length;
    const documentApplyPending = state.documentProposals.filter((item) => item.status === 'operator_submitted').length;
    const triageTotal =
        state.keyProposals.filter((item) => !['applied', 'rejected'].includes(item.status)).length +
        state.documentProposals.filter((item) => !['applied', 'rejected'].includes(item.status)).length;
    return {
        facilityId,
        title: 'GNSN FAQ Admin',
        links: {
            faqHome: String(config.adminFaqSourcePath || ''),
            faqTriage: String(config.adminFaqTriageSourcePath || ''),
            faqKey: String(config.adminFaqKeySourcePath || ''),
            faqKeyApply: String(config.adminFaqKeyApplySourcePath || ''),
            faqDocument: String(config.adminFaqDocumentSourcePath || ''),
            faqDocumentConsideringIssue: String(config.adminFaqDocumentConsideringIssueSourcePath || ''),
            faqDocumentApply: String(config.adminFaqDocumentApplySourcePath || ''),
            operatorFaq: String(config.operatorFaqSourcePath || ''),
        },
        triage: {
            total: triageTotal,
        },
        key: {
            total: state.keyProposals.length,
            pending: keyPending,
            applyPending: keyApproved,
        },
        document: {
            total: state.documentProposals.length,
            considering: documentConsidering,
            operatorPending: documentOperatorPending,
            applyPending: documentApplyPending,
        },
    };
}

function buildFaqTriageEntry(config, entry) {
    const item = entry && entry.item ? entry.item : null;
    const sourceKind = String(entry && entry.sourceKind || '').trim();
    if (!item || !sourceKind) return null;
    if (sourceKind === 'key') {
        const enriched = enrichKeyProposal(config, item);
        return {
            proposal_id: enriched.proposal_id,
            source_kind: 'key',
            status: enriched.status,
            current_query: enriched.current_query,
            current_answer: enriched.current_answer,
            target_faq_id: enriched.target_faq_id,
            target_resolution: enriched.target_resolution,
            condition_topic: enriched.condition_topic,
            suspected_class: 'key_gap',
            recommended_lane: 'faq_key',
            recommended_action: enriched.derived_topic_key_candidate
                ? 'derived_key_extend'
                : 'existing_faq_key_extend',
            why: firstNonEmpty(enriched.why_missed, enriched.why_same_answer, '既存FAQで閉じられる可能性が高く、まず key 側で扱う。'),
            lane_path: String(config.adminFaqKeySourcePath || ''),
        };
    }
    const enriched = enrichDocumentProposal(config, item);
    return {
        proposal_id: enriched.proposal_id,
        source_kind: 'document',
        status: enriched.status,
        current_query: enriched.current_query,
        current_answer: enriched.current_answer,
        target_faq_id: enriched.target_faq_id,
        target_resolution: enriched.target_resolution,
        condition_topic: enriched.condition_topic,
        suspected_class: 'document_gap',
        recommended_lane: 'faq_document',
        recommended_action: enriched.target_resolution === 'selected_faq'
            ? 'expand_existing_document'
            : 'create_or_refine_document',
        why: firstNonEmpty(enriched.problem_statement, enriched.admin_note, 'key では閉じず、文面検討レーンで扱う。'),
        lane_path: String(config.adminFaqDocumentSourcePath || ''),
    };
}

function getFaqTriageProposals(facilityId, statuses = []) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const state = loadFaqReviewState(facilityId);
    const allowed = normalizeStringList(statuses);
    const entries = [];
    for (const item of state.keyProposals) {
        if (['applied', 'rejected'].includes(item.status)) continue;
        if (allowed.length && !allowed.includes(item.status)) continue;
        entries.push(buildFaqTriageEntry(config, { sourceKind: 'key', item }));
    }
    for (const item of state.documentProposals) {
        if (['applied', 'rejected'].includes(item.status)) continue;
        if (allowed.length && !allowed.includes(item.status)) continue;
        entries.push(buildFaqTriageEntry(config, { sourceKind: 'document', item }));
    }
    const proposals = entries.filter(Boolean);
    return {
        facilityId,
        title: 'FAQ Triage',
        total: proposals.length,
        proposals,
    };
}

function getFaqKeyProposals(facilityId, statuses = []) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const state = loadFaqReviewState(facilityId);
    const allowed = normalizeStringList(statuses);
    const items = state.keyProposals
        .filter((item) => allowed.length === 0 || allowed.includes(item.status))
        .map((item) => enrichKeyProposal(config, item));
    return {
        facilityId,
        title: 'FAQ Key Review',
        total: items.length,
        proposals: items,
    };
}

function saveFaqKeyProposalAction({ facilityId, proposalId, action, note }) {
    const state = loadFaqReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const proposal = state.keyProposals.find((item) => item.proposal_id === proposalId);
    if (!proposal) throw new Error('Unknown proposal_id');
    if (!['承認', '保留', '却下', '反映', '差し戻し'].includes(action)) {
        throw new Error('Invalid action');
    }
    proposal.note = String(note || '').trim();
    proposal.reviewedAt = nowIso();
    if (action === '承認') proposal.status = 'approved';
    if (action === '保留') proposal.status = 'pending';
    if (action === '却下') proposal.status = 'rejected';
    if (action === '差し戻し') proposal.status = 'pending';
    if (action === '反映') {
        const config = getOperatorReviewConfig(facilityId);
        const catalog = loadFaqCatalog(config);
        const target = catalog.find((entry) => String(entry && entry.faq_id || '').trim() === proposal.target_faq_id);
        if (!target) throw new Error('Target FAQ not found');
        target.query_topic_keys = uniq([...(Array.isArray(target.query_topic_keys) ? target.query_topic_keys : []), proposal.suggested_key]);
        saveFaqCatalog(config, catalog);
        proposal.status = 'applied';
        proposal.appliedAt = nowIso();
    }
    return saveFaqReviewState(facilityId, state);
}

function getFaqDocumentProposals(facilityId, statuses = []) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const state = loadFaqReviewState(facilityId);
    const allowed = normalizeStringList(statuses);
    const items = state.documentProposals
        .filter((item) => allowed.length === 0 || allowed.includes(item.status))
        .map((item) => enrichDocumentProposal(config, item));
    return {
        facilityId,
        title: 'FAQ Document Review',
        total: items.length,
        proposals: items,
    };
}

function getFaqDocumentProposalById(facilityId, proposalId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return null;
    const state = loadFaqReviewState(facilityId);
    const item = state.documentProposals.find((proposal) => proposal.proposal_id === proposalId);
    return item ? enrichDocumentProposal(config, item) : null;
}

function ensureConsideringIssueSession({ facilityId, proposalId, sessionId }) {
    const state = loadFaqReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const proposal = state.documentProposals.find((item) => item.proposal_id === proposalId);
    if (!proposal) throw new Error('Unknown proposal_id');
    const id = String(sessionId || '').trim() || makeId('considering');
    if (!proposal.considering_issue_sessions[id]) {
        proposal.considering_issue_sessions[id] = normalizeSession({ sessionId: id, messages: [] });
    }
    proposal.considering_issue_sessions[id].updatedAt = nowIso();
    const saved = saveFaqReviewState(facilityId, state);
    const savedProposal = saved.documentProposals.find((item) => item.proposal_id === proposalId);
    return {
        sessionId: id,
        proposal: enrichDocumentProposal(getOperatorReviewConfig(facilityId), savedProposal),
        session: savedProposal.considering_issue_sessions[id],
    };
}

function appendConsideringIssueMessage({ facilityId, proposalId, sessionId, role, content }) {
    const ensured = ensureConsideringIssueSession({ facilityId, proposalId, sessionId });
    const state = loadFaqReviewState(facilityId);
    const proposal = state.documentProposals.find((item) => item.proposal_id === proposalId);
    const session = proposal.considering_issue_sessions[ensured.sessionId];
    session.messages.push({
        id: makeId('msg'),
        role: String(role || '').trim() === 'assistant' ? 'assistant' : 'user',
        content: String(content || '').trim(),
        createdAt: nowIso(),
    });
    session.updatedAt = nowIso();
    const saved = saveFaqReviewState(facilityId, state);
    const savedProposal = saved.documentProposals.find((item) => item.proposal_id === proposalId);
    return {
        proposal: enrichDocumentProposal(getOperatorReviewConfig(facilityId), savedProposal),
        session: savedProposal.considering_issue_sessions[ensured.sessionId],
    };
}

function updateFaqProblemStatement({ facilityId, proposalId, problemStatement }) {
    const state = loadFaqReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const proposal = state.documentProposals.find((item) => item.proposal_id === proposalId);
    if (!proposal) throw new Error('Unknown proposal_id');
    proposal.problem_statement = String(problemStatement || '').trim();
    proposal.reviewedAt = nowIso();
    const saved = saveFaqReviewState(facilityId, state);
    return getFaqDocumentProposalById(facilityId, proposalId, saved);
}

function sendFaqDocumentToOperator({ facilityId, proposalId }) {
    const state = loadFaqReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const proposal = state.documentProposals.find((item) => item.proposal_id === proposalId);
    if (!proposal) throw new Error('Unknown proposal_id');
    proposal.status = 'sent_to_operator';
    proposal.sentToOperatorAt = nowIso();
    proposal.reviewedAt = nowIso();
    saveFaqReviewState(facilityId, state);
    return getFaqDocumentProposalById(facilityId, proposalId);
}

function getOperatorFaqProposals(facilityId) {
    const payload = getFaqDocumentProposals(facilityId, ['sent_to_operator', 'operator_submitted']);
    if (!payload) return null;
    return {
        facilityId,
        title: 'FAQ 文面提案',
        total: payload.total,
        proposals: payload.proposals,
    };
}

function saveOperatorFaqProposal({ facilityId, proposalId, draftText }) {
    const state = loadFaqReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    const proposal = state.documentProposals.find((item) => item.proposal_id === proposalId);
    if (!proposal) throw new Error('Unknown proposal_id');
    proposal.operator_draft_answer = String(draftText || '').trim();
    proposal.status = 'operator_submitted';
    proposal.operatorSubmittedAt = nowIso();
    const saved = saveFaqReviewState(facilityId, state);
    return getFaqDocumentProposalById(facilityId, proposalId, saved);
}

function applyDocumentProposalToCatalog(config, proposal, answerText, queryTopicKeys, derivedTopicKeys) {
    const catalog = loadFaqCatalog(config);
    const mergedKeys = uniq([...normalizeStringList(queryTopicKeys), ...normalizeStringList(derivedTopicKeys)]);
    const targetFaqId = String(proposal.target_faq_id || '').trim();
    let target = catalog.find((entry) => String(entry && entry.faq_id || '').trim() === targetFaqId);
    if (!target) {
        target = {
            faq_id: targetFaqId,
            query_topic_keys: [],
            governing_source_type: 'facility_rule',
            domain_relevance: 'facility_core',
            conditional_mode: normalizeStringList(derivedTopicKeys).length > 0 ? 'derived' : 'normal',
            alignment_status: 'operator_document_applied',
            source_priority: 'operator_proposal',
            merged_question_scope: [],
            answer: '',
        };
        catalog.push(target);
    }
    target.query_topic_keys = uniq([...(Array.isArray(target.query_topic_keys) ? target.query_topic_keys : []), ...mergedKeys]);
    target.merged_question_scope = uniq([...(Array.isArray(target.merged_question_scope) ? target.merged_question_scope : []), String(proposal.current_query || '').trim()]);
    target.answer = String(answerText || '').trim();
    target.alignment_status = 'operator_document_applied';
    if (normalizeStringList(derivedTopicKeys).length > 0) {
        target.conditional_mode = 'derived';
    }
    saveFaqCatalog(config, catalog);
}

function saveFaqDocumentApplyAction({ facilityId, proposalId, action, note, answerText, queryTopicKeys, derivedTopicKeys }) {
    const config = getOperatorReviewConfig(facilityId);
    const state = loadFaqReviewState(facilityId);
    if (!config || !state) throw new Error('Unknown facilityId');
    const proposal = state.documentProposals.find((item) => item.proposal_id === proposalId);
    if (!proposal) throw new Error('Unknown proposal_id');
    if (!['受諾', '保留', '差し戻し', '却下'].includes(action)) {
        throw new Error('Invalid action');
    }
    proposal.admin_note = String(note || '').trim();
    if (action === '保留') {
        proposal.status = 'operator_submitted';
    } else if (action === '差し戻し') {
        proposal.status = 'sent_to_operator';
        proposal.operator_note = String(note || '').trim();
    } else if (action === '却下') {
        proposal.status = 'rejected';
    } else if (action === '受諾') {
        proposal.query_topic_keys = normalizeStringList(queryTopicKeys);
        proposal.derived_topic_keys = normalizeStringList(derivedTopicKeys);
        proposal.operator_draft_answer = String(answerText || '').trim();
        applyDocumentProposalToCatalog(config, proposal, proposal.operator_draft_answer, proposal.query_topic_keys, proposal.derived_topic_keys);
        proposal.status = 'applied';
        proposal.appliedAt = nowIso();
    }
    proposal.reviewedAt = nowIso();
    const saved = saveFaqReviewState(facilityId, state);
    return getFaqDocumentProposalById(facilityId, proposalId, saved);
}

function getFaqDocumentApplyProposals(facilityId) {
    const payload = getFaqDocumentProposals(facilityId, ['operator_submitted']);
    if (!payload) return null;
    return {
        facilityId,
        title: 'FAQ Document Apply',
        total: payload.total,
        proposals: payload.proposals,
    };
}

function upsertListByProposalId(existingItems, incomingItems, merge) {
    const index = new Map();
    for (const item of Array.isArray(existingItems) ? existingItems : []) {
        index.set(String(item && item.proposal_id || '').trim(), item);
    }
    for (const incoming of Array.isArray(incomingItems) ? incomingItems : []) {
        const proposalId = String(incoming && incoming.proposal_id || '').trim();
        if (!proposalId) continue;
        const current = index.get(proposalId);
        index.set(proposalId, merge(current, incoming));
    }
    return Array.from(index.values());
}

function mergeKeyProposal(existing, incoming) {
    const next = normalizeKeyProposal(incoming);
    if (!existing) return next;
    const current = normalizeKeyProposal(existing);
    return {
        ...next,
        status: current.status || next.status,
        note: current.note || next.note,
        appliedAt: current.appliedAt || next.appliedAt,
        reviewedAt: current.reviewedAt || next.reviewedAt,
    };
}

function mergeDocumentProposal(existing, incoming) {
    const next = normalizeDocumentProposal(incoming);
    if (!existing) return next;
    const current = normalizeDocumentProposal(existing);
    return {
        ...next,
        status: current.status || next.status,
        problem_statement: current.problem_statement || next.problem_statement,
        operator_draft_answer: current.operator_draft_answer || next.operator_draft_answer,
        operator_note: current.operator_note || next.operator_note,
        admin_note: current.admin_note || next.admin_note,
        query_topic_keys: current.query_topic_keys.length ? current.query_topic_keys : next.query_topic_keys,
        derived_topic_keys: current.derived_topic_keys.length ? current.derived_topic_keys : next.derived_topic_keys,
        sentToOperatorAt: current.sentToOperatorAt || next.sentToOperatorAt,
        operatorSubmittedAt: current.operatorSubmittedAt || next.operatorSubmittedAt,
        reviewedAt: current.reviewedAt || next.reviewedAt,
        appliedAt: current.appliedAt || next.appliedAt,
        considering_issue_sessions: Object.keys(current.considering_issue_sessions || {}).length
            ? current.considering_issue_sessions
            : next.considering_issue_sessions,
    };
}

function upsertFaqReviewProposals({ facilityId, keyProposals = [], documentProposals = [] }) {
    const state = loadFaqReviewState(facilityId);
    if (!state) throw new Error('Unknown facilityId');
    state.keyProposals = upsertListByProposalId(state.keyProposals, keyProposals, mergeKeyProposal).map(normalizeKeyProposal);
    state.documentProposals = upsertListByProposalId(
        state.documentProposals,
        documentProposals,
        mergeDocumentProposal
    ).map(normalizeDocumentProposal);
    return saveFaqReviewState(facilityId, state);
}

module.exports = {
    buildFaqAdminSummary,
    getFaqTriageProposals,
    getFaqKeyProposals,
    saveFaqKeyProposalAction,
    getFaqDocumentProposals,
    getFaqDocumentProposalById,
    ensureConsideringIssueSession,
    appendConsideringIssueMessage,
    updateFaqProblemStatement,
    sendFaqDocumentToOperator,
    getOperatorFaqProposals,
    saveOperatorFaqProposal,
    getFaqDocumentApplyProposals,
    saveFaqDocumentApplyAction,
    loadFaqReviewState,
    upsertFaqReviewProposals,
};
