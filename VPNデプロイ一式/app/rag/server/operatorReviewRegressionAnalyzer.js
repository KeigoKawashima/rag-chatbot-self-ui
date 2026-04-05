const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const { callOpenAIForJson } = require('../src/answerer/openaiJsonClient.js');
const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');

const execFileAsync = promisify(execFile);
const REGRESSION_ANALYSIS_MODEL = process.env.OPERATOR_REVIEW_ANALYSIS_MODEL || 'gpt-5.4';
const REGRESSION_ANALYSIS_FALLBACK_MODEL =
    process.env.OPERATOR_REVIEW_ANALYSIS_FALLBACK_MODEL ||
    process.env.ANSWER_MODEL ||
    process.env.OPENAI_MODEL ||
    'gpt-4.1-mini';
const REGRESSION_ANALYSIS_CODEX_CMD = process.env.OPERATOR_REVIEW_ANALYSIS_CODEX_CMD || 'codex';
const REGRESSION_ANALYSIS_TIMEOUT_MS = Math.max(
    30_000,
    Number(process.env.OPERATOR_REVIEW_ANALYSIS_TIMEOUT_MS || 180_000) || 180_000
);
const REGRESSION_ANALYSIS_STDIO_PREVIEW_LEN = Math.max(
    400,
    Number(process.env.OPERATOR_REVIEW_ANALYSIS_STDIO_PREVIEW_LEN || 4000) || 4000
);

function shorten(text, maxLen = 600) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (s.length <= maxLen) return s;
    return `${s.slice(0, Math.max(0, maxLen - 3))}...`;
}

function limitList(values, maxLen = 5) {
    return (Array.isArray(values) ? values : []).slice(0, maxLen);
}

function flattenTopicContext(batchStatus, evaluation, regressionResult) {
    const batchItems = Array.isArray(batchStatus && batchStatus.items) ? batchStatus.items : [];
    const evaluationTopics = Array.isArray(evaluation && evaluation.topicEvaluations) ? evaluation.topicEvaluations : [];
    const regressionTopics = Array.isArray(regressionResult && regressionResult.topics) ? regressionResult.topics : [];
    const evalMap = new Map(evaluationTopics.map((item) => [String(item.topic || '').trim(), item]));
    const batchMap = new Map();
    for (const item of batchItems) {
        const topic = String(item.topic || '').trim();
        if (!topic) continue;
        const bucket = batchMap.get(topic) || [];
        bucket.push(item);
        batchMap.set(topic, bucket);
    }
    return regressionTopics.map((topicResult) => {
        const topic = String(topicResult.topic || '').trim();
        const evalTopic = evalMap.get(topic) || {};
        const batchTopicItems = batchMap.get(topic) || [];
        return {
            topic,
            verdict: String(evalTopic.verdict || ''),
            replySummary: String(evalTopic.replySummary || ''),
            remainingMissingPoints: Array.isArray(evalTopic.remainingMissingPoints) ? evalTopic.remainingMissingPoints : [],
            proposedChunkspecAdditions: Array.isArray(evalTopic.proposedChunkspecAdditions) ? evalTopic.proposedChunkspecAdditions : [],
            followupQuestions: Array.isArray(evalTopic.followupQuestions) ? evalTopic.followupQuestions : [],
            currentKb: batchTopicItems.map((item) => String(item.currentKb || '').trim()).filter(Boolean),
            missing: batchTopicItems.map((item) => String(item.missing || '').trim()).filter(Boolean),
            verificationNeeded: batchTopicItems.map((item) => String(item.verificationNeeded || '').trim()).filter(Boolean),
            queries: Array.isArray(topicResult.queries) ? topicResult.queries : [],
        };
    });
}

function buildAnalysisPrompt({ facilityId, batchStatus, evaluation, regressionPlan, regressionResult }) {
    const topics = flattenTopicContext(batchStatus, evaluation, regressionResult).map((item) => ({
        topic: item.topic,
        verdict: item.verdict,
        replySummary: shorten(item.replySummary, 220),
        currentKb: limitList(item.currentKb, 3).map((entry) => shorten(entry, 220)),
        missing: limitList(item.missing, 3).map((entry) => shorten(entry, 180)),
        verificationNeeded: limitList(item.verificationNeeded, 3).map((entry) => shorten(entry, 180)),
        proposedChunkspecAdditions: limitList(item.proposedChunkspecAdditions, 4).map((entry) => shorten(entry, 220)),
        followupQuestions: limitList(item.followupQuestions, 4).map((entry) => shorten(entry, 180)),
        regressionQueries: item.queries.map((query) => ({
            kind: query.kind,
            query: query.query,
            passed: query.passed,
            failureReason: query.failureReason,
            decisionType: query.decisionType,
            answer: shorten(query.answer, 320),
            usedChunkIds: query.usedChunkIds,
            debug: {
                decisionReasons: Array.isArray(query.debug && query.debug.decisionReasons) ? query.debug.decisionReasons : [],
                retrievalQuery: String(query.debug && query.debug.retrievalQuery || '').trim(),
                candidateChunkIds: Array.isArray(query.debug && query.debug.candidateChunkIds) ? query.debug.candidateChunkIds : [],
                topHits: Array.isArray(query.debug && query.debug.topHits)
                    ? query.debug.topHits.map((hit) => ({
                        chunkId: String(hit && hit.chunkId || '').trim(),
                        title: String(hit && hit.title || '').trim(),
                        excerpt: shorten(String(hit && hit.excerpt || '').trim(), 120),
                    }))
                    : [],
            },
        })),
    }));
    return JSON.stringify(
        {
            facilityId,
            triggerReason: String(batchStatus && batchStatus.triggerReason || ''),
            topics,
        },
        null,
        2
    );
}

function getCodexWorkspaceRoot() {
    return path.resolve(os.tmpdir(), 'operator-review-codex-workspace');
}

function buildCodexSystemPrompt() {
    return [
        'あなたはRAG回帰分析器です。',
        '出力はJSON Schemaに厳密準拠してください。',
        'あなたが分析に使える材料は、topicごとのKB断片、未完成点、提案追加文、回帰テスト結果だけです。',
        '余計な一般論は書かず、与えられた材料から直接言えることだけを使ってください。',
        'まず各topicについて、質問・回答・使われたchunk・retrieval query・top hitから、何が起きたかを見てください。',
        'その上で、事実と仮説を分離してください。',
        '事実にはログやKBで直接確認できる内容だけを書いてください。',
        '仮説には必ず検証方法と反証条件を付けてください。',
        '施策は、どの責務を直すべきかが分かる粒度で書いてください。',
        '責務は kb / query normalization / retrieval / contract / adjudication / formatting から選んでください。',
        'summary は日本語で簡潔に、今回の失敗の本丸がどこか分かるように書いてください。',
        '最終回答はJSONのみで返してください。Markdownや説明文は不要です。',
        'JSONの形は次に固定します: {"summary":"string","facts":[{"id":"F1","observation":"string","evidence":"string","responsibility":"kb|query normalization|retrieval|contract|adjudication|formatting"}],"hypotheses":[{"id":"H1","hypothesis":"string","verificationMethod":"string","falsificationCondition":"string","responsibility":"kb|query normalization|retrieval|contract|adjudication|formatting"}],"actions":[{"responsibility":"kb|query normalization|retrieval|contract|adjudication|formatting","change":"string","expectedIndicator":"string","sideEffectMonitor":"string"}]}',
    ].join('\n');
}

async function callCodexForJson({ prompt }) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'operator-review-codex-'));
    const promptPath = path.join(tempDir, 'prompt.txt');
    const outputPath = path.join(tempDir, 'output.json');
    const workspaceRoot = getCodexWorkspaceRoot();
    fs.writeFileSync(promptPath, prompt, 'utf8');
    fs.mkdirSync(workspaceRoot, { recursive: true });
    try {
        const result = await execFileAsync(
            REGRESSION_ANALYSIS_CODEX_CMD,
            [
                'exec',
                '--skip-git-repo-check',
                '--sandbox',
                'read-only',
                '--cd',
                workspaceRoot,
                '--model',
                REGRESSION_ANALYSIS_MODEL,
                '--output-last-message',
                outputPath,
                '-',
            ],
            {
                cwd: workspaceRoot,
                timeout: REGRESSION_ANALYSIS_TIMEOUT_MS,
                maxBuffer: 10 * 1024 * 1024,
                input: prompt,
            }
        );
        const stdout = String(result && result.stdout || '').trim();
        const stderr = String(result && result.stderr || '').trim();
        const rawText = fs.existsSync(outputPath)
            ? fs.readFileSync(outputPath, 'utf8').trim()
            : '';
        const parsed = tryParseJsonText(rawText) || tryParseJsonText(stdout);
        if (!parsed) {
            throw new Error(`codex_output_missing${stderr ? ` stderr=${stderr}` : ''}${stdout ? ` stdout=${stdout}` : ''}`);
        }
        return {
            raw: parsed,
            meta: {
                method: 'codex-cli',
                model: REGRESSION_ANALYSIS_MODEL,
                command: REGRESSION_ANALYSIS_CODEX_CMD,
                stdoutPreview: clipPreview(stdout),
                stderrPreview: clipPreview(stderr),
            },
        };
    } catch (error) {
        const stdout = String(error && error.stdout || '').trim();
        const stderr = String(error && error.stderr || '').trim();
        const wrapped = new Error(error && error.message ? String(error.message) : 'codex_exec_failed');
        wrapped.stdoutPreview = clipPreview(stdout);
        wrapped.stderrPreview = clipPreview(stderr);
        wrapped.code = error && error.code ? String(error.code) : '';
        wrapped.killed = Boolean(error && error.killed);
        wrapped.signal = error && error.signal ? String(error.signal) : '';
        throw wrapped;
    } finally {
        try {
            fs.rmSync(tempDir, { recursive: true, force: true });
        } catch (_) {
            // ignore cleanup failures
        }
    }
}

function normalizeList(items, mapper) {
    return (Array.isArray(items) ? items : [])
        .map((item) => mapper(item))
        .filter(Boolean);
}

function tryParseJsonText(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch (_) {
        // continue
    }
    const fenced = text.match(/```json\s*([\s\S]*?)\s*```/i);
    if (fenced) {
        try {
            return JSON.parse(fenced[1].trim());
        } catch (_) {
            // continue
        }
    }
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
        const sliced = text.slice(start, end + 1);
        try {
            return JSON.parse(sliced);
        } catch (_) {
            return null;
        }
    }
    return null;
}

function normalizeAnalysis(raw) {
    const facts = normalizeList(raw && raw.facts, (item) => {
        const observation = String(item && item.observation || '').trim();
        const evidence = String(item && item.evidence || '').trim();
        const responsibility = String(item && item.responsibility || '').trim();
        if (!observation || !evidence || !responsibility) return null;
        return {
            id: String(item && item.id || '').trim() || 'F?',
            observation,
            evidence,
            responsibility,
        };
    });
    const hypotheses = normalizeList(raw && raw.hypotheses, (item) => {
        const hypothesis = String(item && item.hypothesis || '').trim();
        const verificationMethod = String(item && item.verificationMethod || '').trim();
        const falsificationCondition = String(item && item.falsificationCondition || '').trim();
        const responsibility = String(item && item.responsibility || '').trim();
        if (!hypothesis || !verificationMethod || !falsificationCondition || !responsibility) return null;
        return {
            id: String(item && item.id || '').trim() || 'H?',
            hypothesis,
            verificationMethod,
            falsificationCondition,
            responsibility,
        };
    });
    const actions = normalizeList(raw && raw.actions, (item) => {
        const responsibility = String(item && item.responsibility || '').trim();
        const change = String(item && item.change || '').trim();
        const expectedIndicator = String(item && item.expectedIndicator || '').trim();
        const sideEffectMonitor = String(item && item.sideEffectMonitor || '').trim();
        if (!responsibility || !change || !expectedIndicator || !sideEffectMonitor) return null;
        return {
            responsibility,
            change,
            expectedIndicator,
            sideEffectMonitor,
        };
    });
    return {
        generatedAt: new Date().toISOString(),
        model: REGRESSION_ANALYSIS_MODEL,
        summary: String(raw && raw.summary || '').trim(),
        facts,
        hypotheses,
        actions,
    };
}

function buildAnalysisMarkdown({ facilityId, analysis }) {
    const lines = [
        `# Operator Review Regression Analysis`,
        ``,
        `- facilityId: ${facilityId}`,
        `- generatedAt: ${analysis.generatedAt}`,
        `- model: ${analysis.model}`,
        ``,
        `## Summary`,
        analysis.summary || '(empty)',
        ``,
        `## Facts`,
    ];
    for (const fact of analysis.facts) {
        lines.push(`- [${fact.id}] ${fact.observation} / ${fact.evidence} / ${fact.responsibility}`);
    }
    if (analysis.facts.length === 0) lines.push('- (none)');
    lines.push('', '## Hypotheses');
    for (const hypothesis of analysis.hypotheses) {
        lines.push(
            `- [${hypothesis.id}] ${hypothesis.hypothesis} / 検証方法: ${hypothesis.verificationMethod} / 反証条件: ${hypothesis.falsificationCondition} / ${hypothesis.responsibility}`
        );
    }
    if (analysis.hypotheses.length === 0) lines.push('- (none)');
    lines.push('', '## Actions');
    for (const action of analysis.actions) {
        lines.push(
            `- [${action.responsibility}] ${action.change} / 期待改善指標: ${action.expectedIndicator} / 副作用監視: ${action.sideEffectMonitor}`
        );
    }
    if (analysis.actions.length === 0) lines.push('- (none)');
    lines.push('');
    return `${lines.join('\n')}\n`;
}

function clipPreview(text, maxLen = REGRESSION_ANALYSIS_STDIO_PREVIEW_LEN) {
    const value = String(text || '');
    if (value.length <= maxLen) return value;
    return `${value.slice(0, Math.max(0, maxLen - 3))}...`;
}

function writeRunLog(facilityId, runLog) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config || !config.regressionAnalysisRunLogPath) return null;
    fs.mkdirSync(path.dirname(config.regressionAnalysisRunLogPath), { recursive: true });
    fs.writeFileSync(config.regressionAnalysisRunLogPath, `${JSON.stringify(runLog, null, 2)}\n`, 'utf8');
    return config.regressionAnalysisRunLogPath;
}

async function analyzeRegressionResult({ facilityId, batchStatus, evaluation, regressionPlan, regressionResult }) {
    const errors = [];
    const prompt = `${buildCodexSystemPrompt()}\n\n${buildAnalysisPrompt({ facilityId, batchStatus, evaluation, regressionPlan, regressionResult })}`;
    const runLog = {
        facilityId,
        generatedAt: new Date().toISOString(),
        requestedModel: REGRESSION_ANALYSIS_MODEL,
        fallbackModel: REGRESSION_ANALYSIS_FALLBACK_MODEL,
        timeoutMs: REGRESSION_ANALYSIS_TIMEOUT_MS,
        promptPreview: clipPreview(prompt, 5000),
        attempts: [],
    };
    try {
        const startedAt = Date.now();
        const result = await callCodexForJson({ prompt });
        runLog.attempts.push({
            method: 'codex-cli',
            model: REGRESSION_ANALYSIS_MODEL,
            startedAt: new Date(startedAt).toISOString(),
            finishedAt: new Date().toISOString(),
            elapsedMs: Date.now() - startedAt,
            ok: true,
            meta: result.meta,
        });
        const analysis = normalizeAnalysis(result.raw);
        analysis.requestedModel = REGRESSION_ANALYSIS_MODEL;
        analysis.model = result.meta.model;
        analysis.method = result.meta.method;
        analysis.command = result.meta.command;
        analysis.runLogPath = writeRunLog(facilityId, runLog);
        return analysis;
    } catch (error) {
        const message = error && error.message ? String(error.message) : 'analysis_failed';
        errors.push({
            model: REGRESSION_ANALYSIS_MODEL,
            method: 'codex-cli',
            message,
        });
        runLog.attempts.push({
            method: 'codex-cli',
            model: REGRESSION_ANALYSIS_MODEL,
            ok: false,
            error: message,
            code: error && error.code ? String(error.code) : '',
            signal: error && error.signal ? String(error.signal) : '',
            killed: Boolean(error && error.killed),
            stdoutPreview: clipPreview(error && error.stdoutPreview),
            stderrPreview: clipPreview(error && error.stderrPreview),
        });
    }
    try {
        const startedAt = Date.now();
        const raw = await callOpenAIForJson({
            model: REGRESSION_ANALYSIS_FALLBACK_MODEL,
            systemPrompt: buildCodexSystemPrompt(),
            userPrompt: buildAnalysisPrompt({ facilityId, batchStatus, evaluation, regressionPlan, regressionResult }),
            maxTokens: 1800,
            temperature: 0,
        });
        runLog.attempts.push({
            method: 'openai-fallback',
            model: REGRESSION_ANALYSIS_FALLBACK_MODEL,
            startedAt: new Date(startedAt).toISOString(),
            finishedAt: new Date().toISOString(),
            elapsedMs: Date.now() - startedAt,
            ok: true,
        });
        const analysis = normalizeAnalysis(raw);
        analysis.requestedModel = REGRESSION_ANALYSIS_MODEL;
        analysis.model = REGRESSION_ANALYSIS_FALLBACK_MODEL;
        analysis.method = 'openai-fallback';
        analysis.modelFallbackErrors = errors;
        analysis.runLogPath = writeRunLog(facilityId, runLog);
        return analysis;
    } catch (error) {
        const message = error && error.message ? String(error.message) : 'analysis_failed';
        errors.push({
            model: REGRESSION_ANALYSIS_FALLBACK_MODEL,
            method: 'openai-fallback',
            message,
        });
        runLog.attempts.push({
            method: 'openai-fallback',
            model: REGRESSION_ANALYSIS_FALLBACK_MODEL,
            ok: false,
            error: message,
        });
    }
    const chained = errors.map((item) => `${item.model}: ${item.message}`).join(' | ');
    writeRunLog(facilityId, runLog);
    throw new Error(chained || 'Failed to analyze regression result');
}

function writeRegressionAnalysisOutputs(facilityId, analysis) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config) {
        throw new Error(`Unknown operator review config for facilityId=${facilityId}`);
    }
    const jsonPath = config.regressionAnalysisJsonPath;
    const mdPath = config.regressionAnalysisMdPath;
    fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
    fs.writeFileSync(jsonPath, `${JSON.stringify(analysis, null, 2)}\n`, 'utf8');
    fs.writeFileSync(mdPath, buildAnalysisMarkdown({ facilityId, analysis }), 'utf8');
    return {
        jsonPath,
        mdPath,
    };
}

module.exports = {
    analyzeRegressionResult,
    writeRegressionAnalysisOutputs,
};
