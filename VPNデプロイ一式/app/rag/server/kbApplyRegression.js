const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { answerQuery } = require('../src/answerer/answerer.js');
const { callOpenAIForJson } = require('../src/answerer/openaiJsonClient.js');
const { buildIndex } = require('../src/retriever/indexBuilder.js');
const { writeDatasetFromChunkspec } = require('../src/kb/chunkspecDataset.js');
const { getFacilityConfigById } = require('../config/facilityConfig.js');
const { applyChunkAdditions } = require('./operatorReviewExecutor.js');
const { stageKbApplyOnBranch } = require('./kbApplyBranchStaging.js');

const UNKNOWN_ANSWER_RE = /(この場では確認できません|不明です|分かりません|わかりません)/;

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

function shorten(value, max = 280) {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    if (text.length <= max) return text;
    return `${text.slice(0, Math.max(0, max - 3))}...`;
}

function loadChunkspecCandidates(facilityId) {
    const facility = getFacilityConfigById(facilityId);
    if (!facility || !facility.chunkspec_path) return [];
    try {
        const text = fs.readFileSync(facility.chunkspec_path, 'utf8');
        return text
            .split(/\n────────────────────────────────────\n/g)
            .map((block) => String(block || '').trim())
            .filter(Boolean)
            .map((block) => {
                const lines = block.split(/\r?\n/).filter(Boolean);
                return {
                    chunkId: String(lines[0] || '').split('|')[0].trim(),
                    preview: lines.slice(0, 4).join(' ').slice(0, 240),
                };
            })
            .filter((item) => item.chunkId)
            .slice(0, 40);
    } catch (_) {
        return [];
    }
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
    return {
        chunkId,
        title,
        excerpt: excerpt ? excerpt.slice(0, 200) : '',
    };
}

function buildRegressionDebug(result) {
    const debugRetrieval = result && result.debug_retrieval && typeof result.debug_retrieval === 'object'
        ? result.debug_retrieval
        : {};
    const latestContract = debugRetrieval.prompt_input_contract_latest && typeof debugRetrieval.prompt_input_contract_latest === 'object'
        ? debugRetrieval.prompt_input_contract_latest
        : {};
    return {
        retrievalQuery: String(
            latestContract.coverage_query ||
            latestContract.generation_query ||
            debugRetrieval.normalized_query ||
            ''
        ).trim(),
        candidateChunkIds: normalizeStringList(debugRetrieval.candidate_chunk_ids),
        topHits: Array.isArray(debugRetrieval.hits) ? debugRetrieval.hits.slice(0, 5).map(normalizeHit) : [],
    };
}

function buildCauseQueries(item) {
    const execution = item && item.execution && typeof item.execution === 'object' ? item.execution : {};
    const regressionPlan = execution.regressionPlan && typeof execution.regressionPlan === 'object'
        ? execution.regressionPlan
        : {};
    const sourceChunkIds = String(item && item.sourceChunkIds || '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
    const topicPlans = Array.isArray(regressionPlan.topics) ? regressionPlan.topics : [];
    const plannedQueries = topicPlans
        .filter((topicPlan) =>
            Array.isArray(topicPlan && topicPlan.targetChunkIds) &&
            topicPlan.targetChunkIds.some((chunkId) => sourceChunkIds.includes(String(chunkId || '').trim()))
        )
        .flatMap((topicPlan) => Array.isArray(topicPlan.queries) ? topicPlan.queries.map((entry) => entry && entry.query) : []);
    const fallback = [
        String(item && item.verificationNeeded || '').trim(),
        String(item && item.topic || '').trim(),
    ];
    return normalizeStringList([...plannedQueries, ...fallback]).slice(0, 3);
}

function buildVirtualKbState({ item, adminDraft, drafts }) {
    const execution = item && item.execution && typeof item.execution === 'object' ? item.execution : {};
    const targetChunkId = String(
        drafts && drafts.targetChunkId ||
        execution.targetChunkId ||
        ''
    ).trim();
    const proposedChunkspecAdditions = normalizeStringList([
        ...(Array.isArray(drafts && drafts.proposedChunkspecAdditions) ? drafts.proposedChunkspecAdditions : []),
        ...(Array.isArray(execution.proposedChunkspecAdditions) ? execution.proposedChunkspecAdditions : []),
    ]);
    return {
        applySource: String(execution.applySource || '').trim() || 'admin_confirmed',
        adminDraft: String(adminDraft || execution.note || '').trim(),
        targetChunkId,
        proposedChunkspecAdditions,
        currentKb: String(item && item.currentKb || '').trim(),
        missing: String(item && item.missing || '').trim(),
        verificationNeeded: String(item && item.verificationNeeded || '').trim(),
    };
}

function buildConversationSeed({ item, virtualKbState, causeQueries, customQuery }) {
    const primaryUserQuery = normalizeStringList([
        ...(Array.isArray(causeQueries) ? causeQueries : []),
        String(customQuery || '').trim(),
        String(item && item.verificationNeeded || '').trim(),
        String(item && item.topic || '').trim(),
    ])[0];
    const assistantAnswer = normalizeStringList([
        String(virtualKbState && virtualKbState.adminDraft || '').trim(),
        ...(Array.isArray(virtualKbState && virtualKbState.proposedChunkspecAdditions)
            ? virtualKbState.proposedChunkspecAdditions
            : []),
    ]).join('\n');
    if (!primaryUserQuery || !assistantAnswer) return [];
    return [
        {
            role: 'user',
            query: primaryUserQuery,
        },
        {
            role: 'assistant',
            answer: shorten(assistantAnswer, 400),
        },
    ];
}

async function generateKbApplyDrafts({ facilityId, item, adminDraft, needAiQueries, conversationSeed }) {
    const chunkCandidates = loadChunkspecCandidates(facilityId);
    const execution = item && item.execution && typeof item.execution === 'object' ? item.execution : {};
    const raw = await callOpenAIForJson({
        systemPrompt: [
            'あなたは貸別荘KB apply reviewの補助器です。',
            '管理者が確定した文面と、仮最新KBとして追記予定の文を前提に、最小限で有効な確認クエリと反映先を JSON で返してください。',
            '仮最新KBと矛盾する query は提案しないでください。',
            'conversationSeed がある場合、aiSuggestedQueries はその会話の次に聞く follow-up query として提案してください。',
            'follow-up query は、前の会話で既に確定した前提を繰り返さず、その次に必要な最小確認だけにしてください。',
            '存在しないと確定している対象について、種類・ブランド・使い方など到達不能な下位属性質問は提案しないでください。',
            '返す JSON:',
            '1. aiSuggestedQueries: この問題に効く最小件数の追加確認クエリ。',
            '2. proposedChunkspecAdditions: chunkspec に追記するための事実文。箇条書き本文だけ。',
            '3. targetChunkId: 追記先として最も自然な chunkId を1つ。',
            '事実が弱い場合は空配列にしてください。新しい事実の創作は禁止です。',
        ].join('\n'),
        userPrompt: JSON.stringify({
            facilityId,
            topic: String(item && item.topic || '').trim(),
            currentKb: String(item && item.currentKb || '').trim(),
            missing: String(item && item.missing || '').trim(),
            verificationNeeded: String(item && item.verificationNeeded || '').trim(),
            sourceChunkIds: String(item && item.sourceChunkIds || '').trim(),
            chunkBlock: String(item && item.chunkBlock || '').trim(),
            adminDraft: String(adminDraft || '').trim(),
            existingExecutionNote: String(execution.note || '').trim(),
            existingTargetChunkId: String(execution.targetChunkId || '').trim(),
            existingProposedChunkspecAdditions: Array.isArray(execution.proposedChunkspecAdditions)
                ? execution.proposedChunkspecAdditions
                : [],
            conversationSeed: Array.isArray(conversationSeed) ? conversationSeed : [],
            chunkCandidates,
            request: {
                aiSuggestedQueries: Boolean(needAiQueries),
                proposedChunkspecAdditions: true,
                targetChunkId: true,
            },
            outputFormat: {
                aiSuggestedQueries: ['string'],
                proposedChunkspecAdditions: ['string'],
                targetChunkId: 'string',
            },
        }, null, 2),
        maxTokens: 700,
        temperature: 0,
    });
    return {
        aiSuggestedQueries: needAiQueries ? normalizeStringList(raw && raw.aiSuggestedQueries).slice(0, 3) : [],
        targetChunkId: String(raw && raw.targetChunkId || '').trim(),
        proposedChunkspecAdditions: normalizeStringList(raw && raw.proposedChunkspecAdditions).slice(0, 5),
    };
}

function createVirtualArtifactsDir(facilityId) {
    return fs.mkdtempSync(path.join(os.tmpdir(), `kb-apply-${facilityId}-`));
}

async function buildVirtualRegressionArtifacts({ facilityId, chunkId, virtualKbState }) {
    const facility = getFacilityConfigById(facilityId);
    if (!facility || !facility.chunkspec_path) {
        throw new Error('Facility chunkspec path not found');
    }
    if (!virtualKbState.targetChunkId || virtualKbState.proposedChunkspecAdditions.length === 0) {
        return {
            mode: 'live_index',
            indexPath: facility.index_path,
            targetChunkId: virtualKbState.targetChunkId,
            appliedLines: [],
        };
    }
    try {
        const branchStage = await stageKbApplyOnBranch({
            cwd: process.cwd(),
            facilityId,
            chunkId,
            targetChunkId: virtualKbState.targetChunkId,
            additions: virtualKbState.proposedChunkspecAdditions,
        });
        return {
            mode: 'branch_worktree',
            indexPath: branchStage.indexPath,
            targetChunkId: branchStage.targetChunkId,
            appliedLines: Array.isArray(branchStage.appliedLines) ? branchStage.appliedLines : [],
            branchStage,
        };
    } catch (_) {
        // Fall through to tmp-based artifacts when branch staging is unavailable.
    }
    const tempDir = createVirtualArtifactsDir(facilityId);
    const tempChunkspecPath = path.join(tempDir, `${facilityId}.chunkspec.md`);
    const tempDatasetPath = path.join(tempDir, `${facilityId}.dataset.jsonl`);
    const tempIndexPath = path.join(tempDir, `${facilityId}.index.json`);
    const originalText = fs.readFileSync(facility.chunkspec_path, 'utf8');
    const patched = applyChunkAdditions(originalText, virtualKbState.targetChunkId, virtualKbState.proposedChunkspecAdditions);
    fs.writeFileSync(tempChunkspecPath, patched.text, 'utf8');
    const datasetResult = writeDatasetFromChunkspec({
        facilityId,
        inputPath: tempChunkspecPath,
        outputPath: tempDatasetPath,
    });
    const indexResult = await buildIndex({
        facilityId,
        inputPath: tempDatasetPath,
        outputPath: tempIndexPath,
    });
    return {
        mode: 'virtual_latest_kb',
        tempDir,
        indexPath: tempIndexPath,
        targetChunkId: virtualKbState.targetChunkId,
        appliedLines: Array.isArray(patched.appliedLines) ? patched.appliedLines : [],
        datasetResult,
        indexResult,
    };
}

function cleanupVirtualRegressionArtifacts(artifacts) {
    try {
        if (artifacts && artifacts.tempDir) {
            fs.rmSync(artifacts.tempDir, { recursive: true, force: true });
        }
    } catch (_) {
        // ignore
    }
}

async function summarizeKbApplyRegression({ facilityId, item, result, virtualKbState, artifactMode }) {
    const raw = await callOpenAIForJson({
        systemPrompt: [
            'あなたはKB apply reviewの回帰結果要約器です。',
            '管理者が確定した文面と、仮最新KBを前提に、管理者向けの短い要約を JSON で返してください。',
            'admin確定案件では、未反映の現行KBとの差ではなく、仮最新KBでの通り方と残留リスクを中心に評価してください。',
            '事実と仮説を分け、提案は短くしてください。',
        ].join('\n'),
        userPrompt: JSON.stringify({
            facilityId,
            topic: String(item && item.topic || '').trim(),
            applySource: virtualKbState.applySource,
            adminDraft: virtualKbState.adminDraft,
            virtualKbState,
            regressionMode: artifactMode,
            selectedModes: result.selectedModes,
            queries: result.queries.map((query) => ({
                kind: query.kind,
                query: query.query,
                passed: query.passed,
                decisionType: query.decisionType,
                answer: query.answer,
                failureReason: query.failureReason,
                usedChunkIds: query.usedChunkIds,
                retrievalQuery: query.debug && query.debug.retrievalQuery,
                topHits: query.debug && query.debug.topHits,
            })),
            outputFormat: {
                summary: 'string',
                facts: ['string'],
                hypotheses: ['string'],
                treatments: ['string'],
                recommendation: 'ready_to_apply|needs_more_work',
            },
        }, null, 2),
        maxTokens: 900,
        temperature: 0,
    });
    return {
        summary: String(raw && raw.summary || '').trim(),
        facts: normalizeStringList(raw && raw.facts),
        hypotheses: normalizeStringList(raw && raw.hypotheses),
        treatments: normalizeStringList(raw && raw.treatments),
        recommendation: String(raw && raw.recommendation || '').trim() || 'needs_more_work',
    };
}

function buildUserMessage({ selectedModes, queries, artifactMode, conversationSeed }) {
    const modeMap = {
        cause: '原因クエリ',
        custom: '指定クエリ',
        ai: 'AI提案クエリ',
    };
    const modes = selectedModes.map((mode) => modeMap[mode] || mode).join(' / ');
    const scope = artifactMode === 'live_index'
        ? '現行KBで回帰テストを実施'
        : '仮最新KBで回帰テストを実施';
    const lines = [`${scope}: ${modes}`];
    if (Array.isArray(conversationSeed) && conversationSeed.length > 0) {
        lines.push('AI提案クエリは会話履歴つき follow-up として評価');
    }
    for (const entry of queries) {
        lines.push(`- [${entry.kind}] ${entry.query}`);
    }
    return lines.join('\n');
}

function buildAssistantMessage(result) {
    const lines = [];
    if (result.summary) lines.push(result.summary);
    if (result.virtualRegression && result.virtualRegression.mode) {
        lines.push('');
        lines.push(`回帰実行対象: ${result.virtualRegression.mode === 'live_index' ? '現行KB' : '仮最新KB'}`);
        if (result.virtualRegression.targetChunkId) {
            lines.push(`対象chunk: ${result.virtualRegression.targetChunkId}`);
        }
        if (result.virtualRegression.branchName) {
            lines.push(`作業ブランチ: ${result.virtualRegression.branchName}`);
        }
    }
    if (Array.isArray(result.conversationSeed) && result.conversationSeed.length > 0) {
        lines.push('AI提案クエリの前提: 会話履歴あり');
    }
    if (result.queries.length) {
        lines.push('');
        lines.push('クエリ結果');
        for (const entry of result.queries) {
            lines.push(`- [${entry.kind}] ${entry.query} => ${entry.passed ? 'PASS' : `FAIL (${entry.failureReason || 'unknown'})`}`);
        }
    }
    if (result.facts.length) {
        lines.push('');
        lines.push('事実');
        for (const fact of result.facts) lines.push(`- ${fact}`);
    }
    if (result.hypotheses.length) {
        lines.push('');
        lines.push('仮説');
        for (const item of result.hypotheses) lines.push(`- ${item}`);
    }
    if (result.treatments.length) {
        lines.push('');
        lines.push('施策候補');
        for (const item of result.treatments) lines.push(`- ${item}`);
    }
    return lines.join('\n').trim();
}

async function runKbApplyRegression({ facilityId, item, selectedModes, customQuery }) {
    const facility = getFacilityConfigById(facilityId);
    if (!facility) throw new Error('Unknown facilityId');
    const normalizedModes = normalizeStringList(selectedModes);
    const causeQueries = normalizedModes.includes('cause') ? buildCauseQueries(item) : [];
    if (normalizedModes.includes('custom') && !String(customQuery || '').trim()) {
        throw new Error('指定クエリを選択した場合はクエリ入力が必要です');
    }

    const adminDraft = String(item && item.execution && item.execution.note || '').trim();
    const seedForDrafts = buildConversationSeed({
        item,
        virtualKbState: {
            adminDraft,
            proposedChunkspecAdditions: Array.isArray(item && item.execution && item.execution.proposedChunkspecAdditions)
                ? item.execution.proposedChunkspecAdditions
                : [],
        },
        causeQueries,
        customQuery,
    });
    const drafts = await generateKbApplyDrafts({
        facilityId,
        item,
        adminDraft,
        needAiQueries: normalizedModes.includes('ai'),
        conversationSeed: seedForDrafts,
    });
    const virtualKbState = buildVirtualKbState({
        item,
        adminDraft,
        drafts,
    });
    const conversationSeed = buildConversationSeed({
        item,
        virtualKbState,
        causeQueries,
        customQuery,
    });
    const aiSuggestedQueries = normalizedModes.includes('ai') ? drafts.aiSuggestedQueries : [];
    const queries = [];
    for (const query of causeQueries) queries.push({ kind: 'cause', query });
    if (normalizedModes.includes('custom')) queries.push({ kind: 'custom', query: String(customQuery || '').trim() });
    for (const query of aiSuggestedQueries) queries.push({ kind: 'ai', query });
    const uniqueQueries = [];
    const seen = new Set();
    for (const entry of queries) {
        const key = `${entry.kind}:${entry.query}`;
        if (!entry.query || seen.has(key)) continue;
        seen.add(key);
        uniqueQueries.push(entry);
    }
    if (uniqueQueries.length === 0) {
        throw new Error('回帰テスト対象クエリがありません');
    }

    const virtualArtifacts = await buildVirtualRegressionArtifacts({
        facilityId,
        chunkId: String(item && item.chunkId || '').trim(),
        virtualKbState,
    });
    try {
        const queryResults = [];
        for (const queryItem of uniqueQueries) {
            const answer = await answerQuery(queryItem.query, {
                facility_context: facility,
                indexPath: virtualArtifacts.indexPath,
                conversation_meta: queryItem.kind === 'ai' && conversationSeed.length > 0
                    ? { history: conversationSeed }
                    : {},
                debug: true,
            });
            const usedChunkIds = Array.isArray(answer && answer.used_chunks)
                ? answer.used_chunks.map((item) => String(item && item.chunk_id || '').trim()).filter(Boolean)
                : [];
            const answered = String(answer && answer.decision_type || '') === 'answer';
            const notUnknown = !UNKNOWN_ANSWER_RE.test(String(answer && answer.answer || ''));
            queryResults.push({
                kind: queryItem.kind,
                query: queryItem.query,
                passed: answered && notUnknown,
                decisionType: String(answer && answer.decision_type || '').trim(),
                answer: String(answer && answer.answer || '').trim(),
                usedChunkIds,
                failureReason: answered ? (notUnknown ? '' : 'answer_still_unknown') : 'decision_not_answer',
                debug: buildRegressionDebug(answer),
            });
        }

        const baseResult = {
            executedAt: new Date().toISOString(),
            selectedModes: normalizedModes,
            customQuery: String(customQuery || '').trim(),
            causeQueries,
            aiSuggestedQueries,
            conversationSeed,
            targetChunkId: virtualKbState.targetChunkId,
            proposedChunkspecAdditions: virtualKbState.proposedChunkspecAdditions,
            queries: queryResults,
            passed: queryResults.every((entry) => entry.passed),
            virtualRegression: {
                mode: virtualArtifacts.mode,
                targetChunkId: virtualArtifacts.targetChunkId,
                appliedLines: Array.isArray(virtualArtifacts.appliedLines) ? virtualArtifacts.appliedLines : [],
                branchName: String(virtualArtifacts.branchStage && virtualArtifacts.branchStage.branchName || '').trim(),
                worktreePath: String(virtualArtifacts.branchStage && virtualArtifacts.branchStage.worktreePath || '').trim(),
                commitSha: String(virtualArtifacts.branchStage && virtualArtifacts.branchStage.commitResult && virtualArtifacts.branchStage.commitResult.commitSha || '').trim(),
                diffSummary: String(virtualArtifacts.branchStage && virtualArtifacts.branchStage.commitResult && virtualArtifacts.branchStage.commitResult.diffSummary || '').trim(),
                changedFiles: Array.isArray(virtualArtifacts.branchStage && virtualArtifacts.branchStage.commitResult && virtualArtifacts.branchStage.commitResult.changedFiles)
                    ? virtualArtifacts.branchStage.commitResult.changedFiles
                    : [],
                stagedAt: String(virtualArtifacts.branchStage && virtualArtifacts.branchStage.stagedAt || '').trim(),
            },
        };
        const summary = await summarizeKbApplyRegression({
            facilityId,
            item,
            result: baseResult,
            virtualKbState,
            artifactMode: virtualArtifacts.mode,
        });
        const fullResult = {
            ...baseResult,
            summary: summary.summary,
            facts: summary.facts,
            hypotheses: summary.hypotheses,
            treatments: summary.treatments,
            recommendation: summary.recommendation,
        };
        return {
            result: fullResult,
            userMessage: buildUserMessage({
                selectedModes: normalizedModes,
                queries: uniqueQueries,
                artifactMode: virtualArtifacts.mode,
                conversationSeed,
            }),
            assistantMessage: buildAssistantMessage(fullResult),
        };
    } finally {
        cleanupVirtualRegressionArtifacts(virtualArtifacts);
    }
}

module.exports = {
    runKbApplyRegression,
};
