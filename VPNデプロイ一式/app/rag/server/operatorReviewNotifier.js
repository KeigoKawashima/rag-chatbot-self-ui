const fs = require('node:fs');

const { getFacilityConfigById } = require('../config/facilityConfig.js');
const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');

function shortenText(text, maxLen = 700) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (s.length <= maxLen) return s;
    return `${s.slice(0, Math.max(0, maxLen - 3))}...`;
}

function uniq(values) {
    return Array.from(new Set((Array.isArray(values) ? values : []).filter(Boolean)));
}

function normalizeStringList(values) {
    return uniq(
        (Array.isArray(values) ? values : [])
            .map((value) => String(value || '').trim())
            .filter(Boolean)
    );
}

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

function loadNotificationEligibleTopics(facilityId) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config || !config.candidateTriageTsvPath) return null;
    try {
        const rows = parseTsv(fs.readFileSync(config.candidateTriageTsvPath, 'utf8'));
        const allowed = new Set();
        for (const row of rows) {
            const classification = String(row && row.classification || '').trim();
            const topic = String(row && row.topic || '').trim();
            if (!topic) continue;
            if (classification === 'KB未完成' || classification === 'KB不在') {
                allowed.add(topic);
            }
        }
        return allowed;
    } catch (_) {
        return null;
    }
}

function loadChunkspecText(facilityId) {
    const facility = getFacilityConfigById(facilityId);
    if (!facility || !facility.chunkspec_path) return '';
    try {
        return fs.readFileSync(facility.chunkspec_path, 'utf8');
    } catch (_) {
        return '';
    }
}

function extractChunkBlock(chunkspecText, chunkId) {
    const source = String(chunkspecText || '');
    const key = String(chunkId || '').trim();
    if (!source || !key) return '';
    const marker = `\n${key} |`;
    const start = source.indexOf(marker);
    if (start === -1) {
        if (source.startsWith(`${key} |`)) {
            const next = source.indexOf('\n────────────────────────────────────', key.length);
            return next === -1 ? source.trim() : source.slice(0, next).trim();
        }
        return '';
    }
    const blockStart = start + 1;
    const next = source.indexOf('\n────────────────────────────────────', blockStart + marker.length);
    return (next === -1 ? source.slice(blockStart) : source.slice(blockStart, next)).trim();
}

function buildTopicSections(batchStatus) {
    const items = Array.isArray(batchStatus && batchStatus.items) ? batchStatus.items : [];
    const grouped = new Map();
    for (const item of items) {
        const key = String(item.topic || '').trim() || '(unknown)';
        const bucket = grouped.get(key) || [];
        bucket.push(item);
        grouped.set(key, bucket);
    }
    return Array.from(grouped.entries()).map(([topic, topicItems]) => {
        const chunkIds = uniq(
            topicItems.flatMap((item) =>
                String(item.chunks || '')
                    .split(',')
                    .map((part) => part.trim())
                    .filter(Boolean)
            )
        );
        const currentKb = uniq(topicItems.map((item) => String(item.currentKb || '').trim()));
        const missing = uniq(topicItems.map((item) => String(item.missing || '').trim()));
        const verificationNeeded = uniq(topicItems.map((item) => String(item.verificationNeeded || '').trim()));
        const answers = topicItems
            .filter((item) => String(item.answer || '').trim())
            .map((item) => ({
                id: item.id,
                status: item.status,
                answer: String(item.answer || '').trim(),
                updatedAt: String(item.updatedAt || ''),
            }));
        return {
            topic,
            chunkIds,
            currentKb,
            missing,
            verificationNeeded,
            answers,
        };
    });
}

function buildChunkReviewEntries({ batchStatus, evaluation }) {
    const facilityId = String(batchStatus && batchStatus.facilityId || '').trim();
    const chunkspecText = loadChunkspecText(facilityId);
    const eligibleTopics = loadNotificationEligibleTopics(facilityId);
    const sections = buildTopicSections(batchStatus);
    const sectionByTopic = new Map(sections.map((section) => [String(section.topic || '').trim(), section]));
    const evaluationTopics = Array.isArray(evaluation && evaluation.topicEvaluations) ? evaluation.topicEvaluations : [];
    const entryMap = new Map();
    for (const topicEvaluation of evaluationTopics) {
        const topic = String(topicEvaluation && topicEvaluation.topic || '').trim();
        if (!topic) continue;
        if (eligibleTopics && !eligibleTopics.has(topic)) continue;
        const section = sectionByTopic.get(topic) || null;
        const chunkIds = normalizeStringList(topicEvaluation && topicEvaluation.chunkIds);
        for (const chunkId of chunkIds) {
            const existing = entryMap.get(chunkId) || {
                facilityId,
                chunkId,
                topics: [],
                chunkBlock: extractChunkBlock(chunkspecText, chunkId),
                currentKb: [],
                missing: [],
                verificationNeeded: [],
                answers: [],
                verdicts: [],
                replySummaries: [],
                resolvedMissingPoints: [],
                remainingMissingPoints: [],
                proposedChunkspecAdditions: [],
                followupQuestions: [],
                conflictNotes: [],
            };
            existing.topics = uniq([...existing.topics, topic]);
            existing.currentKb = uniq([...existing.currentKb, ...(Array.isArray(section && section.currentKb) ? section.currentKb : [])]);
            existing.missing = uniq([...existing.missing, ...(Array.isArray(section && section.missing) ? section.missing : [])]);
            existing.verificationNeeded = uniq([...existing.verificationNeeded, ...(Array.isArray(section && section.verificationNeeded) ? section.verificationNeeded : [])]);
            existing.answers = uniq([
                ...existing.answers.map((item) => JSON.stringify(item)),
                ...(Array.isArray(section && section.answers) ? section.answers : []).map((item) => JSON.stringify(item)),
            ]).map((item) => JSON.parse(item));
            existing.verdicts = uniq([...existing.verdicts, String(topicEvaluation && topicEvaluation.verdict || '').trim()]);
            if (String(topicEvaluation && topicEvaluation.replySummary || '').trim()) {
                existing.replySummaries = uniq([...existing.replySummaries, String(topicEvaluation.replySummary).trim()]);
            }
            existing.resolvedMissingPoints = uniq([...existing.resolvedMissingPoints, ...normalizeStringList(topicEvaluation && topicEvaluation.resolvedMissingPoints)]);
            existing.remainingMissingPoints = uniq([...existing.remainingMissingPoints, ...normalizeStringList(topicEvaluation && topicEvaluation.remainingMissingPoints)]);
            existing.proposedChunkspecAdditions = uniq([...existing.proposedChunkspecAdditions, ...normalizeStringList(topicEvaluation && topicEvaluation.proposedChunkspecAdditions)]);
            existing.followupQuestions = uniq([...existing.followupQuestions, ...normalizeStringList(topicEvaluation && topicEvaluation.followupQuestions)]);
            existing.conflictNotes = uniq([...existing.conflictNotes, ...normalizeStringList(topicEvaluation && topicEvaluation.conflictNotes)]);
            entryMap.set(chunkId, existing);
        }
    }
    return Array.from(entryMap.values()).map((entry) => ({
        ...entry,
        topic: entry.topics.join(' / '),
        verdict: entry.verdicts.includes('conflict')
            ? 'conflict'
            : entry.verdicts.includes('insufficient')
                ? 'insufficient'
                : entry.verdicts.includes('partial')
                    ? 'partial'
                    : entry.verdicts[0] || 'not_evaluated',
        replySummary: entry.replySummaries.join(' / '),
    }));
}

function buildOperatorReviewChunkSlackPayload({ batchStatus, chunkEntry, mentionUserId }) {
    const facilityId = String(batchStatus && batchStatus.facilityId || '').trim();
    const facility = getFacilityConfigById(facilityId);
    const title = facility && facility.display_name ? facility.display_name : facilityId;
    const mentionPrefix = mentionUserId ? `<@${mentionUserId}> ` : '';
    const currentKbLines = normalizeStringList(chunkEntry && chunkEntry.currentKb)
        .slice(0, 8)
        .map((item) => `- ${shortenText(item, 220)}`);
    const answerSummaryLines = (Array.isArray(chunkEntry && chunkEntry.answers) ? chunkEntry.answers : [])
        .slice(0, 3)
        .map((answer) => `- ${shortenText(String(answer && answer.answer || ''), 200)}`);
    const proposedLines = normalizeStringList(chunkEntry && chunkEntry.proposedChunkspecAdditions)
        .slice(0, 8)
        .map((item) => `- ${shortenText(item, 220)}`);
    const remainingLines = normalizeStringList(chunkEntry && chunkEntry.remainingMissingPoints)
        .slice(0, 8)
        .map((item) => `- ${shortenText(item, 220)}`);
    const followupLines = normalizeStringList(chunkEntry && chunkEntry.followupQuestions)
        .slice(0, 6)
        .map((item) => `- ${shortenText(item, 220)}`);

    return {
        text: `${mentionPrefix}運営確認バッチ通知 ${String(chunkEntry && chunkEntry.chunkId || '')}`,
        mrkdwn: true,
        blocks: [
            ...(mentionPrefix ? [{
                type: 'section',
                text: { type: 'mrkdwn', text: `${mentionPrefix}確認をお願いします。` },
            }] : []),
            {
                type: 'header',
                text: { type: 'plain_text', text: '運営確認バッチ通知', emoji: true },
            },
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: `*施設*\n${title}` },
                    { type: 'mrkdwn', text: `*trigger*\n${String(batchStatus && batchStatus.triggerReason || 'not_ready')}` },
                    { type: 'mrkdwn', text: `*topic*\n${String(chunkEntry && chunkEntry.topic || '(unknown)')}` },
                    { type: 'mrkdwn', text: `*chunk*\n${String(chunkEntry && chunkEntry.chunkId || '(unknown)')}` },
                ],
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text:
                        `*verdict / 要約*\n` +
                        `- verdict: ${String(chunkEntry && chunkEntry.verdict || 'not_evaluated')}\n` +
                        `- summary: ${shortenText(String(chunkEntry && chunkEntry.replySummary || ''), 320) || '(none)'}`,
                },
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text:
                        `*現在のKB*\n${currentKbLines.join('\n') || '- (none)'}` +
                        `\n\n*対象chunk本文*\n${shortenText(String(chunkEntry && chunkEntry.chunkBlock || ''), 900) || '(none)'}` +
                        `\n\n*今回追加された回答（抜粋）*\n${answerSummaryLines.join('\n') || '- (回答なし)'}`,
                },
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text:
                        `*追加候補*\n${proposedLines.join('\n') || '- (none)'}` +
                        `\n\n*未完成として残っている点*\n${remainingLines.join('\n') || '- (none)'}` +
                        `\n\n*追加質問候補*\n${followupLines.join('\n') || '- (none)'}`,
                },
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text:
                        '*判断依頼*\n' +
                        'このスレッドへの返信で `承認:` `差し戻し:` `追記:` `却下:` のいずれかを先頭に付けてください。\n' +
                        '- 承認: そのまま前進\n' +
                        '- 追記: 継続対話\n' +
                        '- 差し戻し: 方針再設計\n' +
                        '- 却下: 自動フロー停止',
                },
            },
        ],
    };
}

function buildAdminReviewSlackPayload({ facilityId, mentionUserId, chunkEntries }) {
    const facility = getFacilityConfigById(facilityId);
    const config = getOperatorReviewConfig(facilityId);
    const title = facility && facility.display_name ? facility.display_name : facilityId;
    const mentionPrefix = mentionUserId ? `<@${mentionUserId}> ` : '';
    const total = Array.isArray(chunkEntries) ? chunkEntries.length : 0;
    const topicLines = (Array.isArray(chunkEntries) ? chunkEntries : [])
        .slice(0, 10)
        .map((item) => `- ${String(item.chunkId || '')} / ${String(item.topic || '')}`);
    const moreCount = Math.max(0, total - topicLines.length);
    const adminReviewUrl = `https://rag.dreseo.com${String(config && config.adminReviewSourcePath || '')}index.html`;

    return {
        text: `${mentionPrefix}admin-review にレビュー対象が ${total} 件あります`,
        mrkdwn: true,
        blocks: [
            ...(mentionPrefix ? [{
                type: 'section',
                text: { type: 'mrkdwn', text: `${mentionPrefix}新しいレビュー対象があります。` },
            }] : []),
            {
                type: 'header',
                text: { type: 'plain_text', text: 'KB未完成レビュー通知', emoji: true },
            },
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: `*施設*\n${title}` },
                    { type: 'mrkdwn', text: `*レビュー対象件数*\n${String(total)}` },
                ],
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text:
                        '*確認先*\n' +
                        `<${adminReviewUrl}|admin-review を開く>\n` +
                        '*ログイン情報*\n' +
                        '- ID: `admin`\n' +
                        '- PASS: `11824649`',
                },
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text:
                        '*対象一覧（抜粋）*\n' +
                        `${topicLines.join('\n') || '- (none)'}` +
                        `${moreCount > 0 ? `\n- ...ほか ${moreCount} 件` : ''}`,
                },
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: 'この通知はバッチ単位です。詳細な承認・差し戻し・反映は Slack ではなく admin-review で行ってください。',
                },
            },
        ],
    };
}

function buildRegressionResultSlackPayload({ facilityId, mentionUserId, action, regressionPlan, regressionResult, regressionAnalysis }) {
    const facility = getFacilityConfigById(facilityId);
    const title = facility && facility.display_name ? facility.display_name : facilityId;
    const mentionPrefix = mentionUserId ? `<@${mentionUserId}> ` : '';
    const topicLines = (Array.isArray(regressionResult && regressionResult.topics) ? regressionResult.topics : []).map(
        (topic) =>
            `*${topic.topic}* ${topic.passed ? 'PASS' : 'FAIL'}\n` +
            topic.queries
                .map((query) => `- [${query.kind}] ${shortenText(query.query, 80)} => ${query.passed ? 'PASS' : `FAIL (${query.failureReason})`}`)
                .join('\n')
    );
    const nextStepText = regressionResult && regressionResult.passed
        ? '回帰は通過しました。反映する場合は `反映:` で返信してください。'
        : '回帰で失敗があります。`追記:` か `差し戻し:` で次の指示を返してください。';
    const factLines = (Array.isArray(regressionAnalysis && regressionAnalysis.facts) ? regressionAnalysis.facts : [])
        .slice(0, 3)
        .map((fact) => `- [${fact.id}] ${shortenText(fact.observation, 120)} / ${shortenText(fact.evidence, 160)}`);
    const hypothesisLines = (Array.isArray(regressionAnalysis && regressionAnalysis.hypotheses) ? regressionAnalysis.hypotheses : [])
        .slice(0, 3)
        .map((hypothesis) => `- [${hypothesis.id}] ${shortenText(hypothesis.hypothesis, 120)} / 検証: ${shortenText(hypothesis.verificationMethod, 100)}`);
    return {
        text: `${mentionPrefix}${title} 承認後回帰結果`,
        mrkdwn: true,
        blocks: [
            {
                type: 'header',
                text: { type: 'plain_text', text: '承認後回帰結果', emoji: true },
            },
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: `*施設*\n${title}` },
                    { type: 'mrkdwn', text: `*action*\n${action}` },
                    { type: 'mrkdwn', text: `*plan topics*\n${String((regressionPlan && regressionPlan.topics || []).length)}` },
                    { type: 'mrkdwn', text: `*overall*\n${regressionResult && regressionResult.passed ? 'PASS' : 'FAIL'}` },
                ],
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: topicLines.join('\n\n') || '(no topics)',
                },
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text:
                        `*分析要約*\n${shortenText(String(regressionAnalysis && regressionAnalysis.summary || ''), 500) || '(none)'}` +
                        `\n\n*事実*\n${factLines.join('\n') || '- (none)'}` +
                        `\n\n*仮説*\n${hypothesisLines.join('\n') || '- (none)'}`,
                },
            },
            {
                type: 'section',
                text: { type: 'mrkdwn', text: nextStepText },
            },
        ],
    };
}

function buildExecutionResultSlackPayload({ facilityId, mentionUserId, action, executionState }) {
    const facility = getFacilityConfigById(facilityId);
    const title = facility && facility.display_name ? facility.display_name : facilityId;
    const mentionPrefix = mentionUserId ? `<@${mentionUserId}> ` : '';
    const appliedLines = Array.isArray(executionState && executionState.applyResult && executionState.applyResult.applied)
        ? executionState.applyResult.applied.flatMap((item) => item.appliedLines || [])
        : [];
    return {
        text: `${mentionPrefix}${title} 実行結果`,
        mrkdwn: true,
        blocks: [
            {
                type: 'header',
                text: { type: 'plain_text', text: '実行結果', emoji: true },
            },
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: `*施設*\n${title}` },
                    { type: 'mrkdwn', text: `*action*\n${action}` },
                    { type: 'mrkdwn', text: `*status*\n${String(executionState && executionState.status || '')}` },
                    { type: 'mrkdwn', text: `*executedAt*\n${String(executionState && executionState.executedAt || '')}` },
                ],
            },
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `*反映内容*\n- ${shortenText(appliedLines.join('\n- '), 1400) || '(none)'}`,
                },
            },
        ],
    };
}

module.exports = {
    buildChunkReviewEntries,
    buildOperatorReviewChunkSlackPayload,
    buildAdminReviewSlackPayload,
    buildRegressionResultSlackPayload,
    buildExecutionResultSlackPayload,
};
