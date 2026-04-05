const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const KB_CONSIDERING_ISSUE_MODEL = process.env.KB_CONSIDERING_ISSUE_MODEL || process.env.FAQ_CONSIDERING_ISSUE_MODEL || 'gpt-5.4-mini';
const KB_CONSIDERING_ISSUE_CODEX_CMD = process.env.KB_CONSIDERING_ISSUE_CODEX_CMD || process.env.FAQ_CONSIDERING_ISSUE_CODEX_CMD || 'codex';
const KB_CONSIDERING_ISSUE_TIMEOUT_MS = Math.max(
    30_000,
    Number(process.env.KB_CONSIDERING_ISSUE_TIMEOUT_MS || 180_000) || 180_000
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
        process.env.KB_CONSIDERING_ISSUE_CODEX_HOME,
        process.env.FAQ_CONSIDERING_ISSUE_CODEX_HOME,
        process.env.CODEX_HOME,
        path.resolve(process.cwd(), 'scripts/_codex'),
        path.resolve(os.homedir(), '.codex'),
    ].filter(Boolean);
    const withAuth = configured.find((candidate) => hasCodexAuth(candidate));
    return withAuth || '';
}

function tryParseAssistantText(outputPath, stdout) {
    try {
        const text = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8').trim() : '';
        if (text) return text;
    } catch (_) {
        // ignore
    }
    return String(stdout || '').trim();
}

function compactText(value, limit = 1200) {
    const text = String(value || '').trim().replace(/\s+/g, ' ');
    if (!text) return '';
    return text.length > limit ? `${text.slice(0, limit)}...` : text;
}

function buildCompactConversation(messages) {
    return (Array.isArray(messages) ? messages : [])
        .filter((message) => {
            const content = String(message && message.content || '').trim();
            if (!content) return false;
            if (/^返信確認\d*$/.test(content)) return false;
            if (content === 'Codex が確認中です。数十秒かかる場合があります。') return false;
            if (content.startsWith('調査を実行できませんでした:')) return false;
            if (content.startsWith('この環境では内部アシスタントを自動起動していません。')) return false;
            return true;
        })
        .slice(-3)
        .map((message) => `${message.role === 'assistant' ? 'assistant' : 'user'}: ${compactText(message.content, 280)}`)
        .join('\n');
}

function getLatestRelevantUserMessage(messages) {
    const filtered = (Array.isArray(messages) ? messages : []).filter((message) => {
        if (String(message && message.role || '') !== 'user') return false;
        const content = String(message && message.content || '').trim();
        if (!content) return false;
        if (/^返信確認\d*$/.test(content)) return false;
        return true;
    });
    const latest = filtered.at(-1);
    return latest ? compactText(latest.content, 220) : '';
}

function extractJsonObject(text) {
    const value = String(text || '').trim();
    if (!value) return null;
    try {
        return JSON.parse(value);
    } catch (_) {
        // continue
    }
    const start = value.indexOf('{');
    const end = value.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
        return JSON.parse(value.slice(start, end + 1));
    } catch (_) {
        return null;
    }
}

function normalizeProposal(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const scope = compactText(raw.scope, 200);
    const recommendation = compactText(raw.recommendation, 120);
    const problemStatementDraft = compactText(raw.problem_statement_draft || raw.problemStatementDraft, 400);
    const operatorDraft = compactText(raw.operator_draft || raw.operatorDraft, 400);
    const recreateTaskDraftRaw = raw.recreate_task_draft || raw.recreateTaskDraft;
    const recreateTaskDraft = recreateTaskDraftRaw && typeof recreateTaskDraftRaw === 'object'
        ? {
            topic: compactText(recreateTaskDraftRaw.topic, 120),
            chunks: compactText(recreateTaskDraftRaw.chunks, 120),
            currentKb: compactText(recreateTaskDraftRaw.current_kb || recreateTaskDraftRaw.currentKb, 240),
            missing: compactText(recreateTaskDraftRaw.missing, 240),
            verificationNeeded: compactText(recreateTaskDraftRaw.verification_needed || recreateTaskDraftRaw.verificationNeeded, 280),
            risk: compactText(recreateTaskDraftRaw.risk, 240),
        }
        : null;
    const hasRecreateDraft = recreateTaskDraft && Object.values(recreateTaskDraft).some(Boolean);
    if (!scope && !recommendation && !problemStatementDraft && !operatorDraft && !hasRecreateDraft) return null;
    return {
        scope,
        recommendation,
        problemStatementDraft,
        operatorDraft,
        recreateTaskDraft: hasRecreateDraft ? recreateTaskDraft : null,
    };
}

function renderProposalAsText(proposal) {
    if (!proposal) return '';
    const parts = [];
    if (proposal.scope) parts.push(`スコープ: ${proposal.scope}`);
    if (proposal.recommendation) parts.push(`推奨: ${proposal.recommendation}`);
    if (proposal.problemStatementDraft) parts.push(`problem statement 草案: ${proposal.problemStatementDraft}`);
    if (proposal.operatorDraft) parts.push(`operator送信用草案: ${proposal.operatorDraft}`);
    if (proposal.recreateTaskDraft) {
        parts.push(`新タスク草案: ${JSON.stringify(proposal.recreateTaskDraft)}`);
    }
    return parts.join('\n');
}

function runCodexExec({ command, args, cwd, env, input, timeoutMs }) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            cwd,
            env,
            stdio: ['pipe', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            child.kill('SIGKILL');
            reject(new Error(`codex_exec_timeout_${timeoutMs}ms`));
        }, timeoutMs);
        child.stdout.on('data', (chunk) => {
            stdout += chunk.toString('utf8');
        });
        child.stderr.on('data', (chunk) => {
            stderr += chunk.toString('utf8');
        });
        child.on('error', (error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(error);
        });
        child.on('close', (code) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (code !== 0) {
                const message = String(stderr || stdout || `codex_exit_${code}`).trim();
                reject(new Error(message || `codex_exit_${code}`));
                return;
            }
            resolve({ stdout, stderr });
        });
        child.stdin.end(String(input || ''));
    });
}

function buildPrompt({ item, record, messages }) {
    const latestUserMessage = getLatestRelevantUserMessage(messages);
    return [
        'あなたは KB review considering_issue 面の管理者アシスタントです。',
        '役割は、論点の切り分けと problem_statement の改善提案です。',
        '同一タスクの修正では閉じない場合は、現タスクを閉じて新タスクへ置換する前提で提案してください。',
        'コード調査やログ探索はせず、この入力だけで判断してください。',
        '必ず JSON のみを返してください。説明文は不要です。',
        'JSON schema: {"scope":"何をどう切り分けるか","recommendation":"keep_review|send_to_operator|send_to_apply|reject|close_and_recreate","problem_statement_draft":"管理者がそのまま反映できる草案","operator_draft":"operator に送るならそのまま使える草案","recreate_task_draft":{"topic":"新タスクの主題","chunks":"ソースchunk id comma-separated","current_kb":"固定情報として残す事実","missing":"不足情報","verification_needed":"確認したいこと","risk":"誤答リスク"}}',
        'recommendation が close_and_recreate のときは recreate_task_draft を必須で埋めてください。',
        'operator 確認が不要で、管理者認識だけで KB 反映候補へ進めてよい場合は recommendation=send_to_apply を返してください。',
        `topic: ${compactText(item && item.topic, 120)}`,
        `source_chunks: ${compactText(item && item.sourceChunkIds, 120)}`,
        `verification_needed: ${compactText(item && item.verificationNeeded, 180)}`,
        `problem_statement: ${compactText(record && record.problem_statement, 180)}`,
        latestUserMessage ? `latest_user_message: ${latestUserMessage}` : 'latest_user_message: (none)',
    ].join('\n');
}

async function runKbConsideringIssueAgent({ item, record, messages }) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-considering-issue-'));
    const outputPath = path.join(tempDir, 'last-message.txt');
    const codexHome = resolveCodexHome();
    const workspaceRoot = path.resolve(__dirname, '../..');
    try {
        if (!codexHome || !hasCodexAuth(codexHome)) {
            return {
                ok: false,
                error: 'codex_auth_unavailable',
            };
        }
        fs.mkdirSync(codexHome, { recursive: true });
        const result = await runCodexExec({
            command: KB_CONSIDERING_ISSUE_CODEX_CMD,
            args: [
                'exec',
                '--skip-git-repo-check',
                '--full-auto',
                '--cd',
                workspaceRoot,
                '--model',
                KB_CONSIDERING_ISSUE_MODEL,
                '--output-last-message',
                outputPath,
                '-',
            ],
            cwd: workspaceRoot,
            timeoutMs: KB_CONSIDERING_ISSUE_TIMEOUT_MS,
            input: buildPrompt({ item, record, messages }),
            env: {
                ...process.env,
                HOME: codexHome,
                CODEX_HOME: codexHome,
                XDG_CONFIG_HOME: codexHome,
                XDG_CACHE_HOME: path.join(codexHome, 'cache'),
                XDG_STATE_HOME: path.join(codexHome, 'state'),
                TMPDIR: '/var/tmp',
            },
        });
        const content = tryParseAssistantText(outputPath, result && result.stdout);
        if (!String(content || '').trim()) {
            return {
                ok: false,
                error: 'empty_assistant_response',
            };
        }
        const proposal = normalizeProposal(extractJsonObject(content));
        return {
            ok: true,
            content: proposal ? renderProposalAsText(proposal) : content,
            proposal,
            meta: {
                model: KB_CONSIDERING_ISSUE_MODEL,
                command: KB_CONSIDERING_ISSUE_CODEX_CMD,
            },
        };
    } catch (error) {
        return {
            ok: false,
            error: error && error.message ? String(error.message) : 'codex_exec_failed',
        };
    } finally {
        try {
            fs.rmSync(tempDir, { recursive: true, force: true });
        } catch (_) {
            // ignore
        }
    }
}

module.exports = {
    runKbConsideringIssueAgent,
};
