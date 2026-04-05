const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const KB_APPLY_REVIEW_MODEL = process.env.KB_APPLY_REVIEW_MODEL || process.env.KB_CONSIDERING_ISSUE_MODEL || 'gpt-5.4-mini';
const KB_APPLY_REVIEW_CODEX_CMD = process.env.KB_APPLY_REVIEW_CODEX_CMD || process.env.KB_CONSIDERING_ISSUE_CODEX_CMD || 'codex';
const KB_APPLY_REVIEW_TIMEOUT_MS = Math.max(
    30_000,
    Number(process.env.KB_APPLY_REVIEW_TIMEOUT_MS || 180_000) || 180_000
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
        process.env.KB_APPLY_REVIEW_CODEX_HOME,
        process.env.KB_CONSIDERING_ISSUE_CODEX_HOME,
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

function buildConversation(messages) {
    return (Array.isArray(messages) ? messages : [])
        .filter((message) => String(message && message.content || '').trim())
        .slice(-12)
        .map((message) => `${message.role === 'assistant' ? 'assistant' : 'user'}: ${compactText(message.content, 280)}`)
        .join('\n');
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

function buildPrompt({ item, latestResult, messages }) {
    return [
        'あなたは KB apply review 面の管理者アシスタントです。',
        '役割は、回帰ログの妥当性を点検し、何がおかしいか、次に何をするべきかを短く具体的に整理することです。',
        '管理者確定の文面がある場合、それを仮最新KBの前提として扱ってください。',
        'クエリ提案や分析が前提と矛盾している場合は、その矛盾を明示してください。',
        '回答は日本語で簡潔にしてください。',
        JSON.stringify({
            topic: String(item && item.topic || ''),
            currentKb: String(item && item.currentKb || ''),
            missing: String(item && item.missing || ''),
            verificationNeeded: String(item && item.verificationNeeded || ''),
            sourceChunkIds: String(item && item.sourceChunkIds || ''),
            executionNote: String(item && item.execution && item.execution.note || ''),
            applySource: String(item && item.execution && item.execution.applySource || ''),
            latestResult,
            conversation: buildConversation(messages),
        }, null, 2),
    ].join('\n');
}

async function runKbApplyReviewAgent({ item, latestResult, messages }) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-apply-review-'));
    const outputPath = path.join(tempDir, 'last-message.txt');
    const codexHome = resolveCodexHome();
    const workspaceRoot = path.resolve(__dirname, '../..');
    try {
        if (!codexHome || !hasCodexAuth(codexHome)) {
            return { ok: false, error: 'codex_auth_unavailable' };
        }
        const result = await runCodexExec({
            command: KB_APPLY_REVIEW_CODEX_CMD,
            args: [
                'exec',
                '--skip-git-repo-check',
                '--full-auto',
                '--cd',
                workspaceRoot,
                '--model',
                KB_APPLY_REVIEW_MODEL,
                '--output-last-message',
                outputPath,
                '-',
            ],
            cwd: workspaceRoot,
            timeoutMs: KB_APPLY_REVIEW_TIMEOUT_MS,
            input: buildPrompt({ item, latestResult, messages }),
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
            return { ok: false, error: 'empty_assistant_response' };
        }
        return {
            ok: true,
            content,
            meta: {
                model: KB_APPLY_REVIEW_MODEL,
                command: KB_APPLY_REVIEW_CODEX_CMD,
            },
        };
    } catch (error) {
        return { ok: false, error: error && error.message ? String(error.message) : 'codex_exec_failed' };
    } finally {
        try {
            fs.rmSync(tempDir, { recursive: true, force: true });
        } catch (_) {
            // ignore
        }
    }
}

module.exports = {
    runKbApplyReviewAgent,
};
