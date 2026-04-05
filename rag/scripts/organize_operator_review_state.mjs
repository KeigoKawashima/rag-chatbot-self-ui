import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd(), 'scripts/_logs/operator_review');
const COMPLETED_ROOT = path.resolve(process.cwd(), 'scripts/_logs/operator_review_completed');
const ARCHIVE_ROOT = path.resolve(process.cwd(), 'scripts/_logs/operator_review_archive');

function parseArgs(argv) {
    const args = {
        facility: 'HKN001GNSN',
        activeNamespace: 'recovery-20260405-historical-codex',
        archiveLabel: '',
        dryRun: false,
    };
    for (let i = 2; i < argv.length; i += 1) {
        const token = argv[i];
        if (token === '--facility') args.facility = String(argv[i + 1] || '').trim(), i += 1;
        else if (token === '--active-namespace') args.activeNamespace = String(argv[i + 1] || '').trim(), i += 1;
        else if (token === '--archive-label') args.archiveLabel = String(argv[i + 1] || '').trim(), i += 1;
        else if (token === '--dry-run') args.dryRun = true;
    }
    return args;
}

function readJson(filePath) {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, payload) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
}

function ensureDir(dirPath) {
    fs.mkdirSync(dirPath, { recursive: true });
}

function listNamespaceDirs(rootDir) {
    if (!fs.existsSync(rootDir)) return [];
    return fs.readdirSync(rootDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
}

function timestampLabel() {
    const now = new Date();
    const y = String(now.getFullYear());
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${y}${m}${d}-${hh}${mm}${ss}`;
}

function moveDir(src, dest, dryRun) {
    if (dryRun) return;
    ensureDir(path.dirname(dest));
    fs.renameSync(src, dest);
}

function buildCompletedSummary(executionState) {
    const rows = Object.entries(executionState && executionState.chunks && typeof executionState.chunks === 'object'
        ? executionState.chunks
        : {})
        .map(([id, row]) => ({ id, ...(row && typeof row === 'object' ? row : {}) }))
        .filter((row) => ['stopped', 'applied'].includes(String(row.status || '').trim()));
    const counts = {};
    for (const row of rows) {
        const key = String(row.status || '').trim() || 'unknown';
        counts[key] = (counts[key] || 0) + 1;
    }
    return {
        total: rows.length,
        counts,
        rows,
    };
}

function main() {
    const args = parseArgs(process.argv);
    const activeDir = path.join(ROOT, args.activeNamespace);
    if (!fs.existsSync(activeDir)) {
        throw new Error(`Active namespace not found: ${activeDir}`);
    }

    const archiveLabel = args.archiveLabel || `archive-${timestampLabel()}`;
    const archiveDir = path.join(ARCHIVE_ROOT, archiveLabel);
    const namespaces = listNamespaceDirs(ROOT);
    const staleNamespaces = namespaces.filter((name) => name !== args.activeNamespace);

    const executionPath = path.join(activeDir, `${args.facility}.execution.json`);
    if (!fs.existsSync(executionPath)) {
        throw new Error(`Execution state not found: ${executionPath}`);
    }
    const completedSummary = buildCompletedSummary(readJson(executionPath));
    const completedPath = path.join(COMPLETED_ROOT, args.activeNamespace, `${args.facility}.completed-summary.json`);

    if (!args.dryRun) {
        writeJson(completedPath, {
            facilityId: args.facility,
            activeNamespace: args.activeNamespace,
            generatedAt: new Date().toISOString(),
            ...completedSummary,
        });
    }

    for (const name of staleNamespaces) {
        const src = path.join(ROOT, name);
        const dest = path.join(archiveDir, name);
        moveDir(src, dest, args.dryRun);
    }

    const summary = {
        facilityId: args.facility,
        activeNamespace: args.activeNamespace,
        activeDir,
        completedPath,
        archiveDir,
        archivedNamespaces: staleNamespaces,
        completedCounts: completedSummary.counts,
        completedTotal: completedSummary.total,
        dryRun: args.dryRun,
    };
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main();
