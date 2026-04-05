const fs = require('node:fs');

const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');

function normalizeWhitespace(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
}

function loadOfficialSiteEvidence(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    const evidencePath = config && config.officialSiteEvidencePath ? config.officialSiteEvidencePath : '';
    if (!evidencePath) return '';
    try {
        return fs.readFileSync(evidencePath, 'utf8');
    } catch (_) {
        return '';
    }
}

function buildKeywordCandidates(topicGroup) {
    const rawParts = [
        String(topicGroup && topicGroup.topic || ''),
        ...(Array.isArray(topicGroup && topicGroup.missing) ? topicGroup.missing : []),
        ...(Array.isArray(topicGroup && topicGroup.verificationNeeded) ? topicGroup.verificationNeeded : []),
    ];
    const keywords = new Set();
    for (const part of rawParts) {
        const normalized = normalizeWhitespace(part);
        if (!normalized) continue;
        const splitParts = normalized.split(/[、,\/\s()（）・]+/).map((item) => item.trim()).filter(Boolean);
        for (const token of splitParts) {
            if (token.length >= 2) keywords.add(token);
        }
        if (normalized.length >= 2) keywords.add(normalized);
    }
    return Array.from(keywords);
}

function uniq(values) {
    return Array.from(new Set((Array.isArray(values) ? values : []).filter(Boolean)));
}

function extractOfficialSitePassages(facilityId, topicGroup, limit = 6) {
    const text = loadOfficialSiteEvidence(facilityId);
    if (!text) return [];
    const keywords = buildKeywordCandidates(topicGroup);
    if (keywords.length === 0) return [];
    const paragraphs = String(text)
        .split(/\n{2,}/)
        .map((part) => normalizeWhitespace(part))
        .filter(Boolean);
    const scored = [];
    for (const paragraph of paragraphs) {
        let score = 0;
        for (const keyword of keywords) {
            if (paragraph.includes(keyword)) {
                score += Math.max(1, Math.min(keyword.length, 12));
            }
        }
        if (score <= 0) continue;
        scored.push({ paragraph, score });
    }
    scored.sort((a, b) => b.score - a.score || a.paragraph.length - b.paragraph.length);
    return uniq(scored.slice(0, limit).map((item) => item.paragraph));
}

module.exports = {
    loadOfficialSiteEvidence,
    extractOfficialSitePassages,
};
