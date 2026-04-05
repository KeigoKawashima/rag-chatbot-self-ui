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

function uniq(values) {
    return Array.from(new Set((Array.isArray(values) ? values : []).filter(Boolean)));
}

function normalizeText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
}

function hashId(prefix, payload) {
    return `${prefix}-${crypto.createHash('sha256').update(String(payload || ''), 'utf8').digest('hex').slice(0, 16)}`;
}

function normalizeStringList(values) {
    return uniq((Array.isArray(values) ? values : []).map((value) => String(value || '').trim()).filter(Boolean));
}

function loadFaqCatalog(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) return [];
    const raw = readJsonIfExists(config.faqCatalogJsonPath);
    return Array.isArray(raw) ? raw : [];
}

function inferTopicFamilyFromFaqId(faqId, catalog) {
    const id = String(faqId || '').trim();
    if (!id) return '';
    const entry = (Array.isArray(catalog) ? catalog : []).find((item) => String(item && item.faq_id || '').trim() === id);
    if (entry && String(entry.conditional_mode || '').trim() === 'derived') {
        return id.split('_')[0] || id;
    }
    if (entry) return id;
    return id.split('_')[0] || id;
}

function inferTopicFamilyFaqs(catalog, topicFamily) {
    const family = String(topicFamily || '').trim();
    if (!family) return [];
    return (Array.isArray(catalog) ? catalog : []).filter((entry) => {
        const faqId = String(entry && entry.faq_id || '').trim();
        if (!faqId) return false;
        if (faqId === family) return true;
        return faqId.startsWith(`${family}_`);
    });
}

function tokenize(text) {
    return uniq(normalizeText(text).toLowerCase().split(/[^0-9a-zA-Zぁ-んァ-ヶ一-龠ー]+/).filter(Boolean));
}

function looksSameAnswer(currentAnswer, targetAnswer) {
    const current = normalizeText(currentAnswer);
    const target = normalizeText(targetAnswer);
    if (!current || !target) return false;
    if (current === target) return true;
    if (current.includes(target) || target.includes(current)) return true;
    const currentTokens = tokenize(current);
    const targetTokens = tokenize(target);
    if (!currentTokens.length || !targetTokens.length) return false;
    const overlap = currentTokens.filter((token) => targetTokens.includes(token)).length;
    const ratio = overlap / Math.max(targetTokens.length, 1);
    return ratio >= 0.8;
}

function buildSuggestedKey({ mainTopic, conditionTopic, targetFaq }) {
    const target = targetFaq && typeof targetFaq === 'object' ? targetFaq : null;
    const existingKeys = normalizeStringList(target && target.query_topic_keys);
    const main = String(mainTopic || '').trim();
    const condition = String(conditionTopic || '').trim();
    if (main && condition) {
        const derived = `${main}_${condition}`;
        if (!existingKeys.includes(derived)) return derived;
    }
    if (main && !existingKeys.includes(main)) return main;
    return '';
}

function firstNonEmpty(...values) {
    for (const value of values) {
        const text = String(value || '').trim();
        if (text) return text;
    }
    return '';
}

function classifyFaqReviewProposal({ facilityId, result }) {
    const catalog = loadFaqCatalog(facilityId);
    const faq = result && result.faq_tier1 && typeof result.faq_tier1 === 'object' ? result.faq_tier1 : {};
    const precheck = faq.precheck && typeof faq.precheck === 'object' ? faq.precheck : {};
    const directFitGate = faq.direct_fit_gate && typeof faq.direct_fit_gate === 'object' ? faq.direct_fit_gate : {};
    const conditionalGate = faq.conditional_gate && typeof faq.conditional_gate === 'object' ? faq.conditional_gate : {};

    const currentQuery = String(result && result.query || '').trim();
    if (!currentQuery) return { kind: 'skip', reason: 'missing_query' };

    const selectedFaqId = firstNonEmpty(precheck.selected_faq_id);
    const mainTopic = firstNonEmpty(
        Array.isArray(precheck.canonical_main_topic_keys) ? precheck.canonical_main_topic_keys[0] : '',
        Array.isArray(precheck.derived_canonical_main_topic_keys) ? precheck.derived_canonical_main_topic_keys[0] : '',
        Array.isArray(result && result.heuristic_topic_keys) ? result.heuristic_topic_keys[0] : ''
    );
    const conditionTopic = firstNonEmpty(conditionalGate.condition_topic);
    const topicFamily = firstNonEmpty(
        inferTopicFamilyFromFaqId(selectedFaqId, catalog),
        mainTopic
    );
    const topicFamilyFaqs = inferTopicFamilyFaqs(catalog, topicFamily);
    const targetFaq = selectedFaqId
        ? topicFamilyFaqs.find((item) => String(item && item.faq_id || '').trim() === selectedFaqId) || null
        : (topicFamilyFaqs.find((item) => String(item && item.faq_id || '').trim() === topicFamily) || topicFamilyFaqs[0] || null);
    const targetFaqId = String(targetFaq && targetFaq.faq_id || '').trim() || firstNonEmpty(selectedFaqId, topicFamily);
    const targetResolution = selectedFaqId
        ? 'selected_faq'
        : targetFaq
            ? 'topic_family_inferred'
            : 'main_topic_inferred';
    const directFit = directFitGate.direct_faq_fit === true
        ? true
        : directFitGate.direct_faq_fit === false
            ? false
            : null;
    const faqRoute = firstNonEmpty(
        faq.route,
        result && result.faq_tier1_route,
        result && result.route
    );
    const supportAssessment = firstNonEmpty(result && result.support_assessment);
    const supportStrengthType = firstNonEmpty(result && result.support_strength_type);
    const selectedAnswer = firstNonEmpty(precheck.selected_answer);

    if (!targetFaqId && !topicFamily) {
        return { kind: 'skip', reason: 'no_target_faq' };
    }

    // If Tier1 already selected this FAQ and the direct-fit gate approved it,
    // there is no FAQ maintenance issue to review.
    if (
        selectedFaqId
        && faqRoute === 'selector_1'
        && (
            directFit === true
            || supportAssessment === 'faq_tier1'
            || supportStrengthType === 'fixed_answer'
            || (selectedAnswer && looksSameAnswer(currentAnswer, selectedAnswer))
        )
    ) {
        return { kind: 'skip', reason: 'already_closed_by_faq_tier1' };
    }

    const suggestedKey = buildSuggestedKey({
        mainTopic: topicFamily || mainTopic,
        conditionTopic,
        targetFaq,
    });
    const currentAnswer = String(result && result.current_answer || '').trim();
    const faqAnswer = String(targetFaq && targetFaq.answer || '').trim();
    const sameAnswer = looksSameAnswer(currentAnswer, faqAnswer);

    if (directFit === false) {
        return {
            kind: 'document',
            proposal: {
                proposal_id: hashId('faq-doc', `${facilityId}|${currentQuery}|${targetFaqId || topicFamily}|document`),
                status: 'considering_issue',
                current_query: currentQuery,
                current_answer: currentAnswer,
                current_answer_source: 'runtime_answer',
                actual_selected_faq_id: selectedFaqId,
                target_faq_id: targetFaqId || topicFamily,
                target_resolution: targetResolution,
                topic_family: topicFamily || targetFaqId,
                condition_topic: conditionTopic,
                problem_statement: '',
                topic_family_faq_ids: topicFamilyFaqs.map((item) => item.faq_id),
            },
        };
    }

    if (targetFaq && suggestedKey && sameAnswer) {
        return {
            kind: 'key',
            proposal: {
                proposal_id: hashId('faq-key', `${facilityId}|${currentQuery}|${targetFaqId}|${suggestedKey}`),
                status: 'pending',
                current_query: currentQuery,
                current_answer: currentAnswer,
                current_answer_source: 'runtime_answer',
                actual_selected_faq_id: selectedFaqId,
                target_faq_id: targetFaqId,
                target_resolution: targetResolution,
                suggested_key: suggestedKey,
                main_topic: topicFamily || mainTopic,
                condition_topic: conditionTopic,
                derived_topic_key_candidate: conditionTopic && topicFamily ? `${topicFamily}_${conditionTopic}` : '',
                why_same_answer: '現行回答が既存FAQ文面と実質同一であり、文面追加ではなくキー追加で閉じられる可能性が高い。',
                why_missed: '既存FAQはあるが、現在の topic/key では selector から到達していない。',
                evidence_queries: [currentQuery],
            },
        };
    }

    if (targetFaqId || topicFamily) {
        return {
            kind: 'document',
            proposal: {
                proposal_id: hashId('faq-doc', `${facilityId}|${currentQuery}|${targetFaqId || topicFamily}|document`),
                status: 'considering_issue',
                current_query: currentQuery,
                current_answer: currentAnswer,
                current_answer_source: 'runtime_answer',
                actual_selected_faq_id: selectedFaqId,
                target_faq_id: targetFaqId || topicFamily,
                target_resolution: targetResolution,
                topic_family: topicFamily || targetFaqId,
                condition_topic: conditionTopic,
                problem_statement: '',
                topic_family_faq_ids: topicFamilyFaqs.map((item) => item.faq_id),
            },
        };
    }

    return { kind: 'skip', reason: 'unclassified' };
}

module.exports = {
    classifyFaqReviewProposal,
};
