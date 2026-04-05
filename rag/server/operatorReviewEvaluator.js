const fs = require('node:fs');

const { getFacilityConfigById } = require('../config/facilityConfig.js');
const { callOpenAIForJson } = require('../src/answerer/openaiJsonClient.js');
const { extractOfficialSitePassages } = require('./officialSiteEvidence.js');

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

function buildTopicGroups(batchStatus) {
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
        return {
            topic,
            chunkIds,
            currentKb: normalizeStringList(topicItems.map((item) => item.currentKb)),
            risks: normalizeStringList(topicItems.map((item) => item.risk)),
            missing: normalizeStringList(topicItems.map((item) => item.missing)),
            verificationNeeded: normalizeStringList(topicItems.map((item) => item.verificationNeeded)),
            answers: topicItems
                .filter((item) => String(item.answer || '').trim())
                .map((item) => ({
                    id: item.id,
                    status: item.status,
                    answer: String(item.answer || '').trim(),
                    updatedAt: String(item.updatedAt || ''),
                })),
        };
    });
}

function buildEvaluationPrompt({ facilityId, topicGroup, chunkBlocks, reviewMode = '', reviewDirective = '' }) {
    const facility = getFacilityConfigById(facilityId);
    const facilityName = facility && facility.display_name ? facility.display_name : facilityId;
    const officialSiteEvidence = loadOfficialSiteEvidence(facilityId);
    return {
        systemPrompt: [
            'あなたは貸別荘RAGのKB更新評価器です。',
            '目的は、運営回答が chunkspec に反映可能な粒度まで十分かを評価することです。',
            'まず chunkspec と公式サイト根拠の両方を確認し、公式サイト根拠だけで未完成が埋まるかを先に判断してください。',
            '事実にない補完は禁止です。',
            '与えられたKB断片、公式サイト根拠、運営回答だけを根拠に判断してください。',
            '出力は必ず JSON で返してください。',
            'verdict は sufficient / partial / insufficient / conflict のいずれかにしてください。',
            'partial は情報が増えたが KB未完成が解消しない場合です。',
            'insufficient はほぼ反映不能、conflict は既存KBと矛盾または確認不能です。',
            'proposedChunkspecAdditions は、そのまま chunkspec ドラフトへ入れられる短い事実文にしてください。',
            'followupQuestions は、残った未完成点を潰すための短い質問文にしてください。',
            'replySummary は Slack 通知に載せる短い要約です。',
            '公式サイト根拠から埋められる場合は、その根拠文を websiteRelevantEvidence に短く抜き出してください。',
            reviewMode ? `レビュー種別: ${reviewMode}` : '',
            reviewDirective ? `追加指示: ${reviewDirective}` : '',
        ].join('\n'),
        userPrompt: JSON.stringify({
            facilityId,
            facilityName,
            topic: topicGroup.topic,
            currentKb: topicGroup.currentKb,
            risks: topicGroup.risks,
            missing: topicGroup.missing,
            verificationNeeded: topicGroup.verificationNeeded,
            chunkIds: topicGroup.chunkIds,
            chunkBlocks,
            officialSiteEvidence,
            operatorAnswers: topicGroup.answers,
            outputFormat: {
                verdict: 'sufficient|partial|insufficient|conflict',
                replySummary: 'short string',
                websiteRelevantEvidence: ['string'],
                resolvedMissingPoints: ['string'],
                remainingMissingPoints: ['string'],
                proposedChunkspecAdditions: ['string'],
                followupQuestions: ['string'],
                conflictNotes: ['string'],
            },
        }, null, 2),
    };
}

function buildEvidenceExtractionPrompt({ facilityId, topicGroup, chunkBlocks }) {
    const facility = getFacilityConfigById(facilityId);
    const facilityName = facility && facility.display_name ? facility.display_name : facilityId;
    const officialSitePassages = extractOfficialSitePassages(facilityId, topicGroup);
    return {
        systemPrompt: [
            'あなたは貸別荘RAGの根拠抽出器です。',
            'chunkspec・運営回答の2ソースから、missing を埋めるのに直接使える事実だけを抽出してください。',
            '補完・推測・言い換えは禁止です。',
            'chunkspecEvidence には chunkspec 本文に明示されている事実だけを入れてください。',
            'operatorEvidence には運営回答に明示されている事実だけを入れてください。',
            'stillMissingAfterAllEvidence は、与えられた公式サイト抜粋・chunkspec・運営回答を見ても埋まらない missing を入れてください。',
            '出力は必ず JSON で返してください。',
        ].join('\n'),
        userPrompt: JSON.stringify({
            facilityId,
            facilityName,
            topic: topicGroup.topic,
            missing: topicGroup.missing,
            verificationNeeded: topicGroup.verificationNeeded,
            chunkIds: topicGroup.chunkIds,
            officialSitePassages,
            chunkBlocks,
            operatorAnswers: topicGroup.answers,
            outputFormat: {
                chunkspecEvidence: ['string'],
                operatorEvidence: ['string'],
                stillMissingAfterAllEvidence: ['string'],
            },
        }, null, 2),
    };
}

function buildDecisionPrompt({
    facilityId,
    topicGroup,
    extractedEvidence,
    reviewMode = '',
    reviewDirective = '',
}) {
    const facility = getFacilityConfigById(facilityId);
    const facilityName = facility && facility.display_name ? facility.display_name : facilityId;
    return {
        systemPrompt: [
            'あなたは貸別荘RAGのKB更新評価器です。',
            '与えられた根拠抽出結果だけを使って verdict を決めてください。',
            '補完は禁止です。',
            '公式サイト根拠だけで missing が埋まるなら、運営追加質問は作らないでください。',
            'followupQuestions は stillMissingAfterAllEvidence が残る場合だけ作ってください。',
            'proposedChunkspecAdditions は、そのまま chunkspec ドラフトへ入れられる短い事実文にしてください。',
            'proposedChunkspecAdditions は root source が分かるよう sourceTaggedAdditions に分けてください。',
            'verdict は sufficient / partial / insufficient / conflict のいずれかです。',
            '出力は必ず JSON で返してください。',
            reviewMode ? `レビュー種別: ${reviewMode}` : '',
            reviewDirective ? `追加指示: ${reviewDirective}` : '',
        ].join('\n'),
        userPrompt: JSON.stringify({
            facilityId,
            facilityName,
            topic: topicGroup.topic,
            risks: topicGroup.risks,
            missing: topicGroup.missing,
            verificationNeeded: topicGroup.verificationNeeded,
            extractedEvidence,
            outputFormat: {
                verdict: 'sufficient|partial|insufficient|conflict',
                replySummary: 'short string',
                resolvedMissingPoints: ['string'],
                remainingMissingPoints: ['string'],
                proposedChunkspecAdditions: ['string'],
                sourceTaggedAdditions: [
                    {
                        text: 'string',
                        source: 'website|chunkspec|operator',
                    },
                ],
                followupQuestions: ['string'],
                conflictNotes: ['string'],
            },
        }, null, 2),
    };
}

function normalizeEvidenceJson(raw) {
    return {
        websiteEvidence: [],
        chunkspecEvidence: normalizeStringList(raw && raw.chunkspecEvidence),
        operatorEvidence: normalizeStringList(raw && raw.operatorEvidence),
        stillMissingAfterWebsite: [],
        stillMissingAfterAllEvidence: normalizeStringList(raw && raw.stillMissingAfterAllEvidence),
    };
}

function normalizeEvaluationJson(raw, topicGroup, extractedEvidence) {
    const verdict = String(raw && raw.verdict || '').trim();
    const safeVerdict = ['sufficient', 'partial', 'insufficient', 'conflict'].includes(verdict)
        ? verdict
        : 'insufficient';
    const sourceTaggedAdditions = Array.isArray(raw && raw.sourceTaggedAdditions)
        ? raw.sourceTaggedAdditions
            .map((item) => ({
                text: String(item && item.text || '').trim(),
                source: String(item && item.source || '').trim(),
            }))
            .filter((item) => item.text && ['website', 'chunkspec', 'operator'].includes(item.source))
        : [];
    return {
        topic: topicGroup.topic,
        chunkIds: normalizeStringList(topicGroup.chunkIds),
        verdict: safeVerdict,
        replySummary: String(raw && raw.replySummary || '').trim(),
        websiteRelevantEvidence: normalizeStringList(extractedEvidence && extractedEvidence.websiteEvidence),
        chunkspecRelevantEvidence: normalizeStringList(extractedEvidence && extractedEvidence.chunkspecEvidence),
        operatorRelevantEvidence: normalizeStringList(extractedEvidence && extractedEvidence.operatorEvidence),
        stillMissingAfterWebsite: normalizeStringList(extractedEvidence && extractedEvidence.stillMissingAfterWebsite),
        resolvedMissingPoints: normalizeStringList(raw && raw.resolvedMissingPoints),
        remainingMissingPoints: normalizeStringList(raw && raw.remainingMissingPoints),
        proposedChunkspecAdditions: normalizeStringList(raw && raw.proposedChunkspecAdditions),
        sourceTaggedAdditions,
        followupQuestions: normalizeStringList(raw && raw.followupQuestions),
        conflictNotes: normalizeStringList(raw && raw.conflictNotes),
    };
}

function buildDraftMarkdown({ facilityId, generatedAt, topicEvaluations }) {
    const lines = [
        `# ${facilityId} operator review draft`,
        '',
        `generatedAt: ${generatedAt}`,
        '',
    ];
    for (const evaluation of topicEvaluations) {
        lines.push(`## ${evaluation.topic}`);
        lines.push('');
        lines.push(`- verdict: ${evaluation.verdict}`);
        if (evaluation.replySummary) {
            lines.push(`- summary: ${evaluation.replySummary}`);
        }
        if (evaluation.websiteRelevantEvidence.length) {
            lines.push('- websiteRelevantEvidence:');
            for (const item of evaluation.websiteRelevantEvidence) lines.push(`  - ${item}`);
        }
        if (evaluation.chunkspecRelevantEvidence && evaluation.chunkspecRelevantEvidence.length) {
            lines.push('- chunkspecRelevantEvidence:');
            for (const item of evaluation.chunkspecRelevantEvidence) lines.push(`  - ${item}`);
        }
        if (evaluation.operatorRelevantEvidence && evaluation.operatorRelevantEvidence.length) {
            lines.push('- operatorRelevantEvidence:');
            for (const item of evaluation.operatorRelevantEvidence) lines.push(`  - ${item}`);
        }
        if (evaluation.stillMissingAfterWebsite && evaluation.stillMissingAfterWebsite.length) {
            lines.push('- stillMissingAfterWebsite:');
            for (const item of evaluation.stillMissingAfterWebsite) lines.push(`  - ${item}`);
        }
        if (evaluation.resolvedMissingPoints.length) {
            lines.push('- resolvedMissingPoints:');
            for (const item of evaluation.resolvedMissingPoints) lines.push(`  - ${item}`);
        }
        if (evaluation.remainingMissingPoints.length) {
            lines.push('- remainingMissingPoints:');
            for (const item of evaluation.remainingMissingPoints) lines.push(`  - ${item}`);
        }
        if (evaluation.proposedChunkspecAdditions.length) {
            lines.push('- proposedChunkspecAdditions:');
            for (const item of evaluation.proposedChunkspecAdditions) lines.push(`  - ${item}`);
        }
        if (evaluation.sourceTaggedAdditions && evaluation.sourceTaggedAdditions.length) {
            lines.push('- sourceTaggedAdditions:');
            for (const item of evaluation.sourceTaggedAdditions) lines.push(`  - [${item.source}] ${item.text}`);
        }
        if (evaluation.followupQuestions.length) {
            lines.push('- followupQuestions:');
            for (const item of evaluation.followupQuestions) lines.push(`  - ${item}`);
        }
        if (evaluation.conflictNotes.length) {
            lines.push('- conflictNotes:');
            for (const item of evaluation.conflictNotes) lines.push(`  - ${item}`);
        }
        lines.push('');
    }
    return lines.join('\n').trim() + '\n';
}

async function evaluateOperatorReviewBatch({ facilityId, batchStatus, reviewMode = '', reviewDirective = '' }) {
    const chunkspecText = loadChunkspecText(facilityId);
    const topicGroups = buildTopicGroups(batchStatus);
    const topicEvaluations = [];
    for (const topicGroup of topicGroups) {
        const chunkBlocks = topicGroup.chunkIds.map((chunkId) => ({
            chunkId,
            text: extractChunkBlock(chunkspecText, chunkId),
        }));
        const officialSitePassages = extractOfficialSitePassages(facilityId, topicGroup);
        const extractionPrompts = buildEvidenceExtractionPrompt({
            facilityId,
            topicGroup,
            chunkBlocks,
        });
        const extractedEvidence = normalizeEvidenceJson(await callOpenAIForJson({
            systemPrompt: extractionPrompts.systemPrompt,
            userPrompt: extractionPrompts.userPrompt,
            maxTokens: 1200,
            temperature: 0,
        }));
        extractedEvidence.websiteEvidence = officialSitePassages;
        extractedEvidence.stillMissingAfterWebsite = normalizeStringList(
            extractedEvidence.stillMissingAfterAllEvidence.filter(Boolean)
        );
        const prompts = buildDecisionPrompt({
            facilityId,
            topicGroup,
            extractedEvidence,
            reviewMode,
            reviewDirective,
        });
        const raw = await callOpenAIForJson({
            systemPrompt: prompts.systemPrompt,
            userPrompt: prompts.userPrompt,
            maxTokens: 1200,
            temperature: 0,
        });
        topicEvaluations.push(normalizeEvaluationJson(raw, topicGroup, extractedEvidence));
    }
    const generatedAt = new Date().toISOString();
    const followupRows = [];
    for (const evaluation of topicEvaluations) {
        if (!['partial', 'insufficient', 'conflict'].includes(evaluation.verdict)) continue;
        for (const question of evaluation.followupQuestions) {
            followupRows.push({
                topic: evaluation.topic,
                chunks: '',
                currentKb: '',
                risk: '',
                missing: evaluation.remainingMissingPoints.join(', '),
                verificationNeeded: question,
            });
        }
    }
    return {
        facilityId,
        generatedAt,
        batch: {
            answeredCount: Number(batchStatus && batchStatus.answeredCount || 0),
            triggerReason: String(batchStatus && batchStatus.triggerReason || ''),
            topics: normalizeStringList(batchStatus && batchStatus.topics),
            newAnswerIds: Array.isArray(batchStatus && batchStatus.newAnswerIds)
                ? batchStatus.newAnswerIds.map(String)
                : [],
        },
        topicEvaluations,
        followupRows,
        draftMarkdown: buildDraftMarkdown({
            facilityId,
            generatedAt,
            topicEvaluations,
        }),
    };
}

module.exports = {
    evaluateOperatorReviewBatch,
};
