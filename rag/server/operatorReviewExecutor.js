const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const { answerQuery } = require('../src/answerer/answerer.js');
const { callOpenAIForJson } = require('../src/answerer/openaiJsonClient.js');
const { getFacilityConfigById } = require('../config/facilityConfig.js');
const { getOperatorReviewQuestions } = require('./operatorReviewStore.js');

const execFileAsync = promisify(execFile);
const UNKNOWN_ANSWER_RE = /(この場では確認できません|不明です|分かりません|わかりません)/;
const SEPARATOR_LINE = '────────────────────────────────────';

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

function normalizeHit(hit) {
    const item = hit && typeof hit === 'object' ? hit : {};
    const chunkId = String(
        item.chunk_id ||
        item.chunkId ||
        (item.meta && (item.meta.chunk_id || item.meta.chunkId)) ||
        ''
    ).trim();
    const title = String(
        item.title ||
        (item.meta && item.meta.title) ||
        item.label ||
        ''
    ).trim();
    const excerpt = String(
        item.text ||
        item.chunk_text ||
        item.snippet ||
        item.excerpt ||
        ''
    ).replace(/\s+/g, ' ').trim();
    const score = Number(item.score);
    const rerankScore = Number(item.rerankScore || item.rerank_score);
    return {
        chunkId,
        title,
        score: Number.isFinite(score) ? score : null,
        rerankScore: Number.isFinite(rerankScore) ? rerankScore : null,
        excerpt: excerpt ? excerpt.slice(0, 240) : '',
    };
}

function buildRegressionDebug(result) {
    const debugRetrieval = result && result.debug_retrieval && typeof result.debug_retrieval === 'object'
        ? result.debug_retrieval
        : {};
    const latestContract = debugRetrieval.prompt_input_contract_latest && typeof debugRetrieval.prompt_input_contract_latest === 'object'
        ? debugRetrieval.prompt_input_contract_latest
        : {};
    const phaseTiming = result && result.phase_timing && typeof result.phase_timing === 'object'
        ? result.phase_timing
        : {};
    return {
        decisionReasons: Array.isArray(result && result.decision_reasons) ? result.decision_reasons.map(String) : [],
        clarificationStreak: Number(result && result.clarification_streak),
        retrievalQuery: String(
            latestContract.coverage_query ||
            latestContract.generation_query ||
            debugRetrieval.normalized_query ||
            ''
        ).trim(),
        candidateChunkIds: normalizeStringList(debugRetrieval.candidate_chunk_ids),
        topHits: Array.isArray(debugRetrieval.hits) ? debugRetrieval.hits.slice(0, 5).map(normalizeHit) : [],
        phaseTiming,
        coverageDebug: result && result.coverage_debug && typeof result.coverage_debug === 'object'
            ? result.coverage_debug
            : {},
    };
}

function buildTopicChunkMap(batchStatus) {
    const items = Array.isArray(batchStatus && batchStatus.items) ? batchStatus.items : [];
    const grouped = new Map();
    for (const item of items) {
        const topic = String(item.topic || '').trim();
        if (!topic) continue;
        const bucket = grouped.get(topic) || [];
        bucket.push(item);
        grouped.set(topic, bucket);
    }
    return grouped;
}

async function generateSpotChecks({ facilityId, topic, proposedChunkspecAdditions }) {
    const additions = normalizeStringList(proposedChunkspecAdditions);
    if (additions.length === 0) return [];
    const raw = await callOpenAIForJson({
        systemPrompt: [
            'あなたは貸別荘FAQ/RAGの回帰テスト設計器です。',
            'topic と追加予定事実をもとに、1〜2件の単発テスト用ユーザー質問だけを JSON で返してください。',
            '質問は短く自然であること。',
            '回答文や説明は禁止です。',
        ].join('\n'),
        userPrompt: JSON.stringify(
            {
                facilityId,
                topic,
                additions,
                outputFormat: {
                    spotChecks: ['string'],
                },
            },
            null,
            2
        ),
        maxTokens: 300,
        temperature: 0,
    });
    return normalizeStringList(raw && raw.spotChecks);
}

async function buildRegressionPlan({ facilityId, batchStatus, evaluation }) {
    const snapshot = getOperatorReviewQuestions(facilityId);
    const questions = Array.isArray(snapshot && snapshot.questions) ? snapshot.questions : [];
    const topicChunkMap = buildTopicChunkMap(batchStatus);
    const topicEvaluations = Array.isArray(evaluation && evaluation.topicEvaluations) ? evaluation.topicEvaluations : [];
    const plan = [];

    for (const topicEvaluation of topicEvaluations) {
        const topic = String(topicEvaluation && topicEvaluation.topic || '').trim();
        if (!topic) continue;
        const existingQueries = normalizeStringList(
            questions
                .filter((item) => String(item.topic || '').trim() === topic)
                .map((item) => item.verificationNeeded)
        );
        const spotChecks = await generateSpotChecks({
            facilityId,
            topic,
            proposedChunkspecAdditions: topicEvaluation.proposedChunkspecAdditions,
        });
        const items = topicChunkMap.get(topic) || [];
        const targetChunkIds = uniq(
            items.flatMap((item) =>
                String(item.chunks || '')
                    .split(',')
                    .map((part) => part.trim())
                    .filter(Boolean)
            )
        );
        const queries = [];
        for (const query of existingQueries) {
            queries.push({ kind: 'existing', query });
        }
        for (const query of spotChecks) {
            if (existingQueries.includes(query)) continue;
            queries.push({ kind: 'spotCheck', query });
        }
        plan.push({
            topic,
            targetChunkIds,
            queries,
        });
    }

    return {
        facilityId,
        generatedAt: new Date().toISOString(),
        topics: plan,
    };
}

async function runTargetedRegressionPlan({ facilityId, plan }) {
    const facility = getFacilityConfigById(facilityId);
    if (!facility) {
        throw new Error('Unknown facilityId');
    }
    const topicResults = [];
    for (const topicPlan of Array.isArray(plan && plan.topics) ? plan.topics : []) {
        const queryResults = [];
        for (const queryItem of topicPlan.queries) {
            const result = await answerQuery(queryItem.query, {
                facility_context: facility,
                indexPath: facility.index_path,
                debug: true,
            });
            const usedChunkIds = Array.isArray(result && result.used_chunks)
                ? result.used_chunks.map((item) => String(item && item.chunk_id ? item.chunk_id : '').trim()).filter(Boolean)
                : [];
            const hitTargetChunk =
                topicPlan.targetChunkIds.length === 0 ||
                topicPlan.targetChunkIds.some((chunkId) => usedChunkIds.includes(chunkId));
            const answered = String(result && result.decision_type || '') === 'answer';
            const notUnknown = !UNKNOWN_ANSWER_RE.test(String(result && result.answer || ''));
            const passed = answered && notUnknown && hitTargetChunk;
            queryResults.push({
                kind: queryItem.kind,
                query: queryItem.query,
                passed,
                decisionType: String(result && result.decision_type || ''),
                answer: String(result && result.answer || ''),
                usedChunkIds,
                debug: buildRegressionDebug(result),
                failureReason: passed
                    ? ''
                    : !answered
                        ? 'decision_not_answer'
                        : !notUnknown
                            ? 'answer_still_unknown'
                            : !hitTargetChunk
                                ? 'target_chunk_not_used'
                                : 'unknown',
            });
        }
        topicResults.push({
            topic: topicPlan.topic,
            targetChunkIds: topicPlan.targetChunkIds,
            queries: queryResults,
            passed: queryResults.every((item) => item.passed),
        });
    }
    return {
        facilityId,
        generatedAt: new Date().toISOString(),
        topics: topicResults,
        passed: topicResults.every((item) => item.passed),
    };
}

function extractChunkBlockRange(chunkspecText, chunkId) {
    const source = String(chunkspecText || '');
    const key = String(chunkId || '').trim();
    if (!source || !key) return null;
    const marker = `\n${key} |`;
    let start = source.indexOf(marker);
    if (start === -1) {
        if (source.startsWith(`${key} |`)) {
            start = 0;
        } else {
            return null;
        }
    } else {
        start += 1;
    }
    const next = source.indexOf(`\n${SEPARATOR_LINE}`, start + key.length);
    const end = next === -1 ? source.length : next;
    return {
        start,
        end,
        text: source.slice(start, end),
    };
}

function applyChunkAdditions(chunkspecText, chunkId, additions) {
    const range = extractChunkBlockRange(chunkspecText, chunkId);
    if (!range) {
        throw new Error(`Chunk block not found: ${chunkId}`);
    }
    const uniqueAdditions = normalizeStringList(additions);
    if (uniqueAdditions.length === 0) {
        return { text: chunkspecText, appliedLines: [] };
    }
    const existingLines = new Set(
        range.text
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
    );
    const newBulletLines = uniqueAdditions
        .map((item) => `- ${item}`)
        .filter((line) => !existingLines.has(line));
    if (newBulletLines.length === 0) {
        return { text: chunkspecText, appliedLines: [] };
    }
    const updatedBlock = `${range.text.trimEnd()}\n${newBulletLines.join('\n')}\n`;
    const nextText = `${chunkspecText.slice(0, range.start)}${updatedBlock}${chunkspecText.slice(range.end)}`;
    return {
        text: nextText,
        appliedLines: newBulletLines,
    };
}

function buildApplyPlan({ batchStatus, evaluation }) {
    const topicChunkMap = buildTopicChunkMap(batchStatus);
    const topicEvaluations = Array.isArray(evaluation && evaluation.topicEvaluations) ? evaluation.topicEvaluations : [];
    const plan = [];
    for (const topicEvaluation of topicEvaluations) {
        const topic = String(topicEvaluation && topicEvaluation.topic || '').trim();
        const items = topicChunkMap.get(topic) || [];
        const targetChunkIds = uniq(
            items.flatMap((item) =>
                String(item.chunks || '')
                    .split(',')
                    .map((part) => part.trim())
                    .filter(Boolean)
            )
        );
        const targetChunkId = String(targetChunkIds[0] || '').trim();
        const additions = normalizeStringList(topicEvaluation.proposedChunkspecAdditions);
        if (!topic || !targetChunkId || additions.length === 0) continue;
        plan.push({
            topic,
            targetChunkId,
            additions,
        });
    }
    return plan;
}

function buildChunkApplyPlan({ batchStatus, evaluation, targetChunkId }) {
    const target = String(targetChunkId || '').trim();
    if (!target) return [];
    const topicChunkMap = buildTopicChunkMap(batchStatus);
    const topicEvaluations = Array.isArray(evaluation && evaluation.topicEvaluations) ? evaluation.topicEvaluations : [];
    const plan = [];
    for (const topicEvaluation of topicEvaluations) {
        const topic = String(topicEvaluation && topicEvaluation.topic || '').trim();
        const additions = normalizeStringList(topicEvaluation && topicEvaluation.proposedChunkspecAdditions);
        if (!topic || additions.length === 0) continue;
        const items = topicChunkMap.get(topic) || [];
        const targetChunkIds = uniq(
            items.flatMap((item) =>
                String(item.chunks || '')
                    .split(',')
                    .map((part) => part.trim())
                    .filter(Boolean)
            )
        );
        if (!targetChunkIds.includes(target)) continue;
        plan.push({
            topic,
            targetChunkId: target,
            additions,
        });
    }
    return plan;
}

async function applyEvaluationToChunkspec({ facilityId, batchStatus, evaluation, executionDir }) {
    const facility = getFacilityConfigById(facilityId);
    if (!facility || !facility.chunkspec_path) {
        throw new Error('Facility chunkspec path not found');
    }
    const originalText = fs.readFileSync(facility.chunkspec_path, 'utf8');
    const backupPath = path.join(
        executionDir,
        `${facilityId}.chunkspec.backup.${new Date().toISOString().replace(/[:.]/g, '-')}.md`
    );
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.writeFileSync(backupPath, originalText, 'utf8');

    const applyPlan = buildApplyPlan({ batchStatus, evaluation });
    let nextText = originalText;
    const applied = [];
    for (const item of applyPlan) {
        const result = applyChunkAdditions(nextText, item.targetChunkId, item.additions);
        nextText = result.text;
        applied.push({
            topic: item.topic,
            chunkId: item.targetChunkId,
            appliedLines: result.appliedLines,
        });
    }
    fs.writeFileSync(facility.chunkspec_path, nextText, 'utf8');
    return {
        facilityId,
        chunkspecPath: facility.chunkspec_path,
        backupPath,
        applied,
    };
}

async function applyChunkEvaluationToChunkspec({ facilityId, batchStatus, evaluation, executionDir, targetChunkId }) {
    const facility = getFacilityConfigById(facilityId);
    if (!facility || !facility.chunkspec_path) {
        throw new Error('Facility chunkspec path not found');
    }
    const originalText = fs.readFileSync(facility.chunkspec_path, 'utf8');
    const backupPath = path.join(
        executionDir,
        `${facilityId}.${String(targetChunkId || 'chunk')}.chunkspec.backup.${new Date().toISOString().replace(/[:.]/g, '-')}.md`
    );
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.writeFileSync(backupPath, originalText, 'utf8');

    const applyPlan = buildChunkApplyPlan({ batchStatus, evaluation, targetChunkId });
    let nextText = originalText;
    const applied = [];
    for (const item of applyPlan) {
        const result = applyChunkAdditions(nextText, item.targetChunkId, item.additions);
        nextText = result.text;
        applied.push({
            topic: item.topic,
            chunkId: item.targetChunkId,
            appliedLines: result.appliedLines,
        });
    }
    fs.writeFileSync(facility.chunkspec_path, nextText, 'utf8');
    return {
        facilityId,
        chunkspecPath: facility.chunkspec_path,
        backupPath,
        applied,
    };
}

async function runNodeScript(args, cwd) {
    const { stdout, stderr } = await execFileAsync(process.execPath, args, {
        cwd,
        env: process.env,
        maxBuffer: 10 * 1024 * 1024,
    });
    return {
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
    };
}

async function regenerateFacilityArtifacts({ facilityId, cwd }) {
    const prepare = await runNodeScript(['rag/scripts/prepare_dataset.mjs', '--facility', facilityId], cwd);
    const build = await runNodeScript(['rag/scripts/build_index.mjs', '--facility', facilityId], cwd);
    return {
        facilityId,
        prepared: prepare,
        built: build,
    };
}

module.exports = {
    buildRegressionPlan,
    buildChunkApplyPlan,
    runTargetedRegressionPlan,
    applyChunkAdditions,
    applyEvaluationToChunkspec,
    applyChunkEvaluationToChunkspec,
    regenerateFacilityArtifacts,
};
