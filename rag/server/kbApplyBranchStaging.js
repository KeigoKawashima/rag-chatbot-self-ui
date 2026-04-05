const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const { applyChunkAdditions, regenerateFacilityArtifacts } = require('./operatorReviewExecutor.js');

const execFileAsync = promisify(execFile);

function nowStamp() {
    return new Date().toISOString().replace(/[:.]/g, '-');
}

async function run(command, args, cwd) {
    const result = await execFileAsync(command, args, {
        cwd,
        maxBuffer: 10 * 1024 * 1024,
    });
    return {
        stdout: String(result.stdout || ''),
        stderr: String(result.stderr || ''),
    };
}

async function detectGitRoot(cwd) {
    try {
        const result = await run('git', ['rev-parse', '--show-toplevel'], cwd);
        return String(result.stdout || '').trim() || null;
    } catch (_) {
        return null;
    }
}

async function hasResolvableHead(repoRoot) {
    try {
        const result = await run('git', ['rev-parse', '--verify', 'HEAD'], repoRoot);
        return Boolean(String(result.stdout || '').trim());
    } catch (_) {
        return false;
    }
}

function ensureIgnoreLines(repoRoot) {
    const filePath = path.join(repoRoot, '.gitignore');
    const lines = [
        'scripts/_logs/',
        '.backoffice-worktrees/',
        'node_modules/',
        '.env',
        'rag/.env',
        'rag/docs/backoffice_followups/',
    ];
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    const current = new Set(existing.split(/\r?\n/));
    let next = existing;
    for (const line of lines) {
        if (!current.has(line)) {
            next = `${next}${next.endsWith('\n') || next.length === 0 ? '' : '\n'}${line}\n`;
        }
    }
    if (next !== existing) {
        fs.writeFileSync(filePath, next, 'utf8');
    }
}

async function bootstrapGitRepo(repoRoot) {
    const gitRoot = await detectGitRoot(repoRoot);
    if (gitRoot) {
        ensureIgnoreLines(gitRoot);
        if (!(await hasResolvableHead(gitRoot))) {
            await run('git', ['config', 'user.name', 'Backoffice Apply'], gitRoot);
            await run('git', ['config', 'user.email', 'backoffice@local'], gitRoot);
            await run('git', ['add', '.'], gitRoot);
            try {
                await run('git', ['commit', '-m', 'baseline deployment snapshot'], gitRoot);
            } catch (_) {
                // allow empty or already-committed state
            }
        }
        return gitRoot;
    }
    await run('git', ['init', '-b', 'main'], repoRoot);
    await run('git', ['config', 'user.name', 'Backoffice Apply'], repoRoot);
    await run('git', ['config', 'user.email', 'backoffice@local'], repoRoot);
    ensureIgnoreLines(repoRoot);
    await run('git', ['add', '.'], repoRoot);
    try {
        await run('git', ['commit', '-m', 'baseline deployment snapshot'], repoRoot);
    } catch (_) {
        // allow empty or already-committed state
    }
    return repoRoot;
}

function sanitizeSegment(value) {
    return String(value || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

async function getBaseRef(repoRoot) {
    try {
        const result = await run('git', ['rev-parse', '--verify', 'main'], repoRoot);
        if (String(result.stdout || '').trim()) return 'main';
    } catch (_) {
        // ignore
    }
    try {
        const result = await run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], repoRoot);
        return String(result.stdout || '').trim() || 'HEAD';
    } catch (_) {
        return 'HEAD';
    }
}

async function ensureWorktree({ repoRoot, branchName, worktreePath, baseRef }) {
    try {
        await run('git', ['worktree', 'remove', '--force', worktreePath], repoRoot);
    } catch (_) {
        // ignore
    }
    fs.rmSync(worktreePath, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
    await run('git', ['worktree', 'add', '--force', '-B', branchName, worktreePath, baseRef], repoRoot);
    await run('git', ['config', 'user.name', 'Backoffice Apply'], worktreePath);
    await run('git', ['config', 'user.email', 'backoffice@local'], worktreePath);
}

async function commitWorktreeChanges(worktreePath, facilityId, chunkId) {
    const tracked = [
        `rag/data/processed/${facilityId}.chunkspec.md`,
        `rag/data/processed/${facilityId}.dataset.jsonl`,
        `rag/index/${facilityId}.index.json`,
    ];
    await run('git', ['add', ...tracked], worktreePath);
    try {
        await run('git', ['commit', '-m', `stage kb apply ${chunkId} for ${facilityId}`], worktreePath);
    } catch (_) {
        // no diff
    }
    const branch = String((await run('git', ['branch', '--show-current'], worktreePath)).stdout || '').trim();
    const commitSha = String((await run('git', ['rev-parse', 'HEAD'], worktreePath)).stdout || '').trim();
    const changedFiles = String((await run('git', ['diff', '--name-only', `${commitSha}^!`], worktreePath)).stdout || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    const diffSummary = String((await run('git', ['show', '--stat', '--oneline', '--format=%h %s', '--no-patch', commitSha], worktreePath)).stdout || '').trim();
    return { branch, commitSha, changedFiles, diffSummary };
}

async function stageKbApplyOnBranch({
    cwd,
    facilityId,
    chunkId,
    targetChunkId,
    additions,
}) {
    const repoRoot = await bootstrapGitRepo(cwd);
    const baseRef = await getBaseRef(repoRoot);
    const branchName = `codex/apply-${sanitizeSegment(facilityId)}-${sanitizeSegment(chunkId)}`;
    const worktreePath = path.join(repoRoot, '.backoffice-worktrees', sanitizeSegment(facilityId), sanitizeSegment(chunkId));
    await ensureWorktree({ repoRoot, branchName, worktreePath, baseRef });

    const chunkspecPath = path.join(worktreePath, 'rag', 'data', 'processed', `${facilityId}.chunkspec.md`);
    const originalText = fs.readFileSync(chunkspecPath, 'utf8');
    const patched = applyChunkAdditions(originalText, targetChunkId, additions);
    fs.writeFileSync(chunkspecPath, patched.text, 'utf8');

    const regenerateResult = await regenerateFacilityArtifacts({
        facilityId,
        cwd: worktreePath,
    });
    const commitResult = await commitWorktreeChanges(worktreePath, facilityId, chunkId);
    return {
        mode: 'branch_worktree',
        repoRoot,
        baseRef,
        branchName,
        worktreePath,
        targetChunkId,
        appliedLines: Array.isArray(patched.appliedLines) ? patched.appliedLines : [],
        indexPath: path.join(worktreePath, 'rag', 'index', `${facilityId}.index.json`),
        regenerateResult,
        commitResult,
        stagedAt: nowStamp(),
    };
}

module.exports = {
    stageKbApplyOnBranch,
};
