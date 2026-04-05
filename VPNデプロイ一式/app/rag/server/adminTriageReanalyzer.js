const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TRIAGE_REANALYZE_MODEL = process.env.ADMIN_TRIAGE_REANALYZE_MODEL || 'gpt-5.4-mini';
const TRIAGE_REANALYZE_CODEX_CMD = process.env.ADMIN_TRIAGE_REANALYZE_CODEX_CMD || 'codex';
const TRIAGE_REANALYZE_TIMEOUT_MS = Math.max(
    15_000,
    Number(process.env.ADMIN_TRIAGE_REANALYZE_TIMEOUT_MS || 45_000) || 45_000
);
function hasCodexAuth(candidateHome) {
    const home = String(candidateHome || '').trim();
    if (!home) return false;
    try {
        return fs.existsSync(path.join(home, 'auth.json'));
    } catch (_) {
        return false;
    }
}

function resolveCodexHome() {
    const configured = [
        process.env.ADMIN_TRIAGE_CODEX_HOME,
        process.env.CODEX_HOME,
        path.resolve(process.cwd(), 'scripts/_codex'),
        path.resolve(os.homedir(), '.codex'),
    ].filter(Boolean);
    const withAuth = configured.find((candidate) => hasCodexAuth(candidate));
    return withAuth || configured[0];
}

const TRIAGE_CODEX_HOME = resolveCodexHome();
const TRIAGE_OUTPUT_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: [
        'suggestedDecision',
        'suggestedReason',
        'caseSummary',
        'recommendedAction',
    ],
    properties: {
        suggestedDecision: {
            type: 'string',
            enum: ['事実を運営へ確認する', 'チャンク自体の内容を検討すべき', '低価値・不要', '方針検討'],
        },
        suggestedReason: { type: 'string' },
        caseSummary: { type: 'string' },
        recommendedAction: { type: 'string' },
        secondaryActions: {
            type: 'array',
            items: { type: 'string' },
        },
        kbEdits: {
            type: 'array',
            items: { type: 'string' },
        },
        operatorQuestions: {
            type: 'array',
            items: { type: 'string' },
        },
        openIssues: {
            type: 'array',
            items: { type: 'string' },
        },
        suggestedMissing: { type: 'string' },
        suggestedVerificationNeeded: { type: 'string' },
        suggestedNote: { type: 'string' },
    },
};

const TRIAGE_DECISION_GUIDE = [
    '出口:',
    '- 事実を運営へ確認する = 既存根拠では閉じず、事実確認が必要',
    '- チャンク自体の内容を検討すべき = まず chunk 設計や責務分離を直す',
    '- 低価値・不要 = 予約前判断や旅行体験に効かない',
    '- 方針検討 = まだ設計判断が足りない',
].join('\n');

const TRIAGE_RELEVANCE_GUIDE = [
    '判断軸:',
    '1. 旅行体験や宿泊価値に効くか',
    '2. 誤答や誤期待を招くか',
    '3. 固定事実として保持価値があるか',
    '4. FAQ設計論点とKB事実不足を混ぜない',
].join('\n');

function normalizeText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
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
        try {
            return JSON.parse(text.slice(start, end + 1));
        } catch (_) {
            return null;
        }
    }
    return null;
}

function getCodexWorkspaceRoot() {
    return path.resolve('/var/tmp', 'admin-triage-codex-workspace');
}

function buildPrompt(question) {
    const currentProposal = String(question.reconsiderationStatus || '') === 'suggested'
        ? {
            suggestedDecision: String(question.suggestedDecision || ''),
            caseSummary: String(question.caseSummary || ''),
            recommendedAction: String(question.recommendedAction || ''),
            secondaryActions: Array.isArray(question.secondaryActions) ? question.secondaryActions : [],
            kbEdits: Array.isArray(question.kbEdits) ? question.kbEdits : [],
            operatorQuestions: Array.isArray(question.operatorQuestions) ? question.operatorQuestions : [],
            openIssues: Array.isArray(question.openIssues) ? question.openIssues : [],
            suggestedReason: String(question.suggestedReason || ''),
            suggestedMissing: String(question.suggestedMissing || ''),
            suggestedVerificationNeeded: String(question.suggestedVerificationNeeded || ''),
            suggestedNote: String(question.suggestedNote || ''),
        }
        : {};
    const currentState = {
        adminDecision: String(question.adminDecision || ''),
        adminNote: String(question.adminNote || ''),
        reconsiderationStatus: String(question.reconsiderationStatus || ''),
        currentProposal,
    };
    return [
        '次のケースについて proposal を更新してください。',
        '人間の直接入力がある場合は最優先で尊重してください。',
        'adminNote に明示的な方針や結論が書かれている場合、それを一般論で上書きしないでください。',
        '特に「不要」「聞く価値なし」「KBで詳細を持たない」「エスカレーションに寄せる」のような指示は強い制約として扱ってください。',
        TRIAGE_DECISION_GUIDE,
        TRIAGE_RELEVANCE_GUIDE,
        '最終出力はJSONオブジェクトのみ。',
        'suggestedDecision は必ず次の4値のどれかにしてください: 事実を運営へ確認する / チャンク自体の内容を検討すべき / 低価値・不要 / 方針検討',
        '必須キー: suggestedDecision, suggestedReason, caseSummary, recommendedAction',
        '任意キー: secondaryActions, kbEdits, operatorQuestions, openIssues, suggestedMissing, suggestedVerificationNeeded, suggestedNote',
        'recommendedAction は主アクションを1文で書く。',
        'secondaryActions は主アクションの次にやることだけを書く。',
        'kbEdits は chunk 修正案を短文で書く。',
        'operatorQuestions は本当に必要な時だけ入れる。',
        'openIssues は残課題だけを書く。',
        'adminNote が最終方針に見える場合は、その方針に沿って suggestedDecision を選んでください。',
        'たとえば、KBで詳細を持たないなら、運営確認へ流す前にチャンク再設計や問い合わせ誘導の整理を優先してください。',
        JSON.stringify({
            caseId: String(question.id || ''),
            topic: String(question.topic || ''),
            chunks: String(question.chunks || ''),
            chunkBlock: String(question.chunkBlock || ''),
            currentKb: String(question.currentKb || ''),
            risk: String(question.risk || ''),
            missing: String(question.missing || ''),
            verificationNeeded: String(question.verificationNeeded || ''),
            currentState,
        }, null, 2),
    ].join('\n');
}

async function execCodexOnce({ prompt, useSchema = true, model = TRIAGE_REANALYZE_MODEL }) {
    const workspaceRoot = getCodexWorkspaceRoot();
    fs.mkdirSync(workspaceRoot, { recursive: true });
    fs.mkdirSync(TRIAGE_CODEX_HOME, { recursive: true });
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-triage-codex-'));
    const outputPath = path.join(tempRoot, 'last-message.txt');
    const schemaPath = path.join(tempRoot, 'schema.json');
    fs.writeFileSync(schemaPath, JSON.stringify(TRIAGE_OUTPUT_SCHEMA, null, 2), 'utf8');
    try {
        const args = [
            'exec',
            '--skip-git-repo-check',
            '--sandbox',
            'workspace-write',
            '--cd',
            workspaceRoot,
            '--model',
            model,
        ];
        if (useSchema) {
            args.push('--output-schema', schemaPath);
        }
        args.push('--output-last-message', outputPath, '-');
        const result = spawnSync(
            TRIAGE_REANALYZE_CODEX_CMD,
            args,
            {
                cwd: workspaceRoot,
                timeout: TRIAGE_REANALYZE_TIMEOUT_MS,
                maxBuffer: 10 * 1024 * 1024,
                input: prompt,
                encoding: 'utf8',
                env: {
                    ...process.env,
                    HOME: TRIAGE_CODEX_HOME,
                    CODEX_HOME: TRIAGE_CODEX_HOME,
                    XDG_CONFIG_HOME: TRIAGE_CODEX_HOME,
                    XDG_CACHE_HOME: path.join(TRIAGE_CODEX_HOME, 'cache'),
                    XDG_STATE_HOME: path.join(TRIAGE_CODEX_HOME, 'state'),
                    TMPDIR: '/var/tmp',
                },
            }
        );
        if (result.error) {
            throw result.error;
        }
        if (typeof result.status === 'number' && result.status !== 0) {
            const error = new Error(`codex_exit_${result.status}`);
            error.stdout = String(result.stdout || '').trim();
            error.stderr = String(result.stderr || '').trim();
            error.outputText = fs.existsSync(outputPath)
                ? String(fs.readFileSync(outputPath, 'utf8') || '').trim()
                : '';
            throw error;
        }
        return {
            outputText: fs.existsSync(outputPath)
                ? String(fs.readFileSync(outputPath, 'utf8') || '').trim()
                : '',
            stdout: String(result && result.stdout || '').trim(),
            stderr: String(result && result.stderr || '').trim(),
        };
    } catch (error) {
        const stdout = String(error && error.stdout || '').trim();
        const stderr = String(error && error.stderr || '').trim();
        const detail = [stderr, stdout].filter(Boolean).join(' | ');
        if (detail) {
            error.message = `${error.message}: ${detail}`;
        }
        error.outputText = fs.existsSync(outputPath)
            ? String(fs.readFileSync(outputPath, 'utf8') || '').trim()
            : '';
        error.stdout = stdout;
        error.stderr = stderr;
        throw error;
    } finally {
        try {
            fs.rmSync(tempRoot, { recursive: true, force: true });
        } catch (_) {
            // ignore cleanup failures
        }
    }
}

async function callCodexForJson(prompt) {
    const attempts = [
        {
            model: TRIAGE_REANALYZE_MODEL,
            useSchema: false,
            prompt,
        },
    ];
    let lastError = null;
    for (const attempt of attempts) {
        try {
            const result = await execCodexOnce({
                prompt: attempt.prompt || prompt,
                useSchema: Boolean(attempt.useSchema),
                model: attempt.model || TRIAGE_REANALYZE_MODEL,
            });
            const parsed =
                tryParseJsonText(result.outputText) ||
                tryParseJsonText(result.stdout) ||
                tryParseJsonText(result.stderr);
            if (parsed) return parsed;
            const error = new Error('triage_codex_output_missing');
            error.outputText = result.outputText;
            error.stdout = result.stdout;
            error.stderr = result.stderr;
            lastError = error;
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError || new Error('triage_codex_output_missing');
}

function normalizeSuggestion(raw) {
    const decision = normalizeText(raw && raw.suggestedDecision);
    const allowed = new Set(['事実を運営へ確認する', 'チャンク自体の内容を検討すべき', '低価値・不要', '方針検討']);
    const normalizeList = (values) => Array.isArray(values)
        ? values.map((value) => normalizeText(value)).filter(Boolean)
        : [];
    return {
        suggestedDecision: allowed.has(decision) ? decision : '方針検討',
        suggestedReason: normalizeText(raw && raw.suggestedReason),
        caseSummary: normalizeText(raw && raw.caseSummary),
        recommendedAction: normalizeText(raw && raw.recommendedAction),
        secondaryActions: normalizeList(raw && raw.secondaryActions),
        kbEdits: normalizeList(raw && raw.kbEdits),
        operatorQuestions: normalizeList(raw && raw.operatorQuestions),
        openIssues: normalizeList(raw && raw.openIssues),
        suggestedMissing: normalizeText(raw && raw.suggestedMissing),
        suggestedVerificationNeeded: normalizeText(raw && raw.suggestedVerificationNeeded),
        suggestedNote: normalizeText(raw && raw.suggestedNote),
    };
}

async function reanalyzeAdminTriageQuestion(question) {
    const prompt = buildPrompt(question);
    const raw = await callCodexForJson(prompt);
    return normalizeSuggestion(raw);
}

module.exports = {
    reanalyzeAdminTriageQuestion,
};
