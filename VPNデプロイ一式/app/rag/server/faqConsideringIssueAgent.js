const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const FAQ_CONSIDERING_ISSUE_MODEL = process.env.FAQ_CONSIDERING_ISSUE_MODEL || 'gpt-5.4-mini';
const FAQ_CONSIDERING_ISSUE_CODEX_CMD = process.env.FAQ_CONSIDERING_ISSUE_CODEX_CMD || 'codex';
const FAQ_CONSIDERING_ISSUE_TIMEOUT_MS = Math.max(
    30_000,
    Number(process.env.FAQ_CONSIDERING_ISSUE_TIMEOUT_MS || 180_000) || 180_000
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

function buildPrompt({ proposal, messages }) {
    const transcript = (Array.isArray(messages) ? messages : [])
        .slice(-20)
        .map((message) => `${message.role === 'assistant' ? 'assistant' : 'user'}: ${String(message.content || '').trim()}`)
        .join('\n');
    const topicFaqs = Array.isArray(proposal && proposal.topicFamilyFaqs)
        ? proposal.topicFamilyFaqs.map((item) => ({
            faq_id: String(item && item.faq_id || '').trim(),
            answer: String(item && item.answer || '').trim(),
            query_topic_keys: Array.isArray(item && item.query_topic_keys) ? item.query_topic_keys : [],
        }))
        : [];
    return [
        'あなたは FAQ document considering_issue 面の管理者アシスタントです。',
        '役割は、事実確認、ログ確認、回帰テスト、仮説の整理、problem_statement の叩き台修正です。',
        '必要ならワークスペース内のログやコードやテストを調べてください。',
        '回答は日本語で簡潔にしてください。',
        '固定情報を勝手に書き換えず、problem_statement の改善提案や追加確認事項を明確にしてください。',
        'この画面で管理者が更新できるのは problem_statement のみです。',
        JSON.stringify({
            proposal_id: String(proposal && proposal.proposal_id || ''),
            current_query: String(proposal && proposal.current_query || ''),
            current_answer: String(proposal && proposal.current_answer || ''),
            target_faq_id: String(proposal && proposal.target_faq_id || ''),
            topic_family: String(proposal && proposal.topic_family || ''),
            condition_topic: String(proposal && proposal.condition_topic || ''),
            problem_statement: String(proposal && proposal.problem_statement || ''),
            topicFamilyFaqs: topicFaqs,
            conversation: transcript,
        }, null, 2),
    ].join('\n');
}

async function runFaqConsideringIssueAgent({ proposal, messages }) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'faq-considering-issue-'));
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
            command: FAQ_CONSIDERING_ISSUE_CODEX_CMD,
            args: [
                'exec',
                '--skip-git-repo-check',
                '--full-auto',
                '--cd',
                workspaceRoot,
                '--model',
                FAQ_CONSIDERING_ISSUE_MODEL,
                '--output-last-message',
                outputPath,
                '-',
            ],
            cwd: workspaceRoot,
            timeoutMs: FAQ_CONSIDERING_ISSUE_TIMEOUT_MS,
            input: buildPrompt({ proposal, messages }),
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
        return {
            ok: true,
            content,
            meta: {
                model: FAQ_CONSIDERING_ISSUE_MODEL,
                command: FAQ_CONSIDERING_ISSUE_CODEX_CMD,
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
    runFaqConsideringIssueAgent,
};
