#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
    const args = {};
    for (let i = 2; i < argv.length; i += 1) {
        const token = String(argv[i] || '').trim();
        if (!token.startsWith('--')) continue;
        const key = token.slice(2);
        const next = String(argv[i + 1] || '').trim();
        if (!next || next.startsWith('--')) {
            args[key] = '1';
            continue;
        }
        args[key] = next;
        i += 1;
    }
    return args;
}

function readJson(filePath) {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, value) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function nowIso() {
    return new Date().toISOString();
}

function mapActionFromStatus(status) {
    const normalized = String(status || '').trim();
    if (normalized === 'awaiting_operator_review') return '運営確認へ回す';
    if (normalized === 'awaiting_apply') return 'KB確定でapplyへ送る';
    if (normalized === 'considering_issue') return '継続検討';
    if (normalized === 'stopped') return '却下';
    return '';
}

function shouldAutorouteToOperator(decision) {
    return String(decision && decision.adminDecision || '').trim() === '事実を運営へ確認する'
        && String(decision && decision.adminNote || '').includes('auto-routed to operator KB review queue');
}

function buildKnownRecoveredConsideringIssueSessions() {
    return {
        a3201b78330d: {
            'kb-considering-a4dbc3b8-f165-462b-8f9c-5665c49928fa': {
                sessionId: 'kb-considering-a4dbc3b8-f165-462b-8f9c-5665c49928fa',
                createdAt: '2026-04-04T22:13:47.657Z',
                updatedAt: '2026-04-04T22:13:47.657Z',
                messages: [],
            },
            'kb-considering-ad3aa101-f7df-416d-9ea4-eb73bf2217d6': {
                sessionId: 'kb-considering-ad3aa101-f7df-416d-9ea4-eb73bf2217d6',
                createdAt: '2026-04-03T06:56:37.042Z',
                updatedAt: '2026-04-03T07:01:45.806Z',
                messages: [
                    {
                        id: 'recovered-msg-a320-1',
                        role: 'user',
                        content: '返信確認3',
                        createdAt: '2026-04-03T06:56:37.042Z',
                    },
                    {
                        id: 'recovered-msg-a320-2',
                        role: 'assistant',
                        content: 'Codex が確認中です。数十秒かかる場合があります。',
                        createdAt: '2026-04-03T06:56:37.074Z',
                    },
                    {
                        id: 'recovered-msg-a320-3',
                        role: 'assistant',
                        content: '調査を実行できませんでした: empty_assistant_response',
                        createdAt: '2026-04-03T06:59:06.676Z',
                    },
                    {
                        id: 'recovered-msg-a320-4',
                        role: 'assistant',
                        content: '調査を実行できませんでした: empty_assistant_response',
                        createdAt: '2026-04-03T06:59:37.129Z',
                    },
                    {
                        id: 'recovered-msg-a320-5',
                        role: 'user',
                        content: '返信確認4',
                        createdAt: '2026-04-03T07:00:30.560Z',
                    },
                    {
                        id: 'recovered-msg-a320-6',
                        role: 'assistant',
                        content: 'Codex が確認中です。数十秒かかる場合があります。',
                        createdAt: '2026-04-03T07:00:30.578Z',
                    },
                    {
                        id: 'recovered-msg-a320-7',
                        role: 'user',
                        content: '返信確認5',
                        createdAt: '2026-04-03T07:01:45.800Z',
                    },
                    {
                        id: 'recovered-msg-a320-8',
                        role: 'assistant',
                        content: 'Codex が確認中です。数十秒かかる場合があります。',
                        createdAt: '2026-04-03T07:01:45.806Z',
                    },
                ],
            },
        },
        '32310699e895': {
            'kb-considering-d58d0ae4-2e47-4a4e-a478-1fa19a7fe65a': {
                sessionId: 'kb-considering-d58d0ae4-2e47-4a4e-a478-1fa19a7fe65a',
                createdAt: '2026-04-03T05:08:07.981Z',
                updatedAt: '2026-04-03T05:08:07.981Z',
                messages: [],
            },
        },
    };
}

function buildKnownHistoricalExecutionSnapshot() {
    return {
        '5c514202808a': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T02:12:30.367Z' },
        '53fa931d0a4f': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:06:59.997Z' },
        d11dae212cbf: { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:34:09.479Z' },
        '7e4dff4401b1': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:34:31.268Z' },
        '522331dd9f71': { action: '却下', status: 'stopped', note: '全部ok', queuedAt: '2026-04-03T04:34:54.423Z' },
        a3201b78330d: { action: '差し戻し', status: 'considering_issue', note: 'ベビーチェアが温泉論点に混入は不自然。\nベビー論点として独立させるなりしないといけない。', queuedAt: '2026-04-03T04:35:49.270Z' },
        '9a5b078ca291': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:36:01.705Z' },
        '58202c2ceca4': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:36:30.009Z' },
        '180b3366630f': { action: '追記', status: 'considering_issue', note: '基本的に問題ないのだが、運営向けにはchildではなく子どもと書くべき', queuedAt: '2026-04-03T04:37:28.402Z' },
        '7a15c7025c63': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:37:46.484Z' },
        '8099f3d84c20': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:37:54.194Z' },
        b8c185c828c6: { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:38:37.351Z' },
        '32310699e895': { action: '差し戻し', status: 'considering_issue', note: 'エレベーターなしで閉じてok', queuedAt: '2026-04-03T04:38:55.357Z' },
        d2d6515d19d8: { action: '差し戻し', status: 'considering_issue', note: 'なしでok', queuedAt: '2026-04-03T04:39:10.772Z' },
        '0159ea4e1417': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:39:49.899Z' },
        '5379b9d798b7': { action: '運営確認へ回す', status: 'awaiting_operator_review', note: '', queuedAt: '2026-04-03T04:40:04.595Z' },
    };
}

function maybeAttachRecoveredSessions({ includeKnownCodexSessions, kbReviewItems }) {
    if (!includeKnownCodexSessions) return;
    const recoveredSessionsByChunkId = buildKnownRecoveredConsideringIssueSessions();
    for (const [chunkId, sessions] of Object.entries(recoveredSessionsByChunkId)) {
        if (!kbReviewItems[chunkId]) continue;
        const item = kbReviewItems[chunkId];
        const existingSessions = item.considering_issue_sessions && typeof item.considering_issue_sessions === 'object'
            ? item.considering_issue_sessions
            : {};
        item.considering_issue_sessions = {
            ...existingSessions,
            ...sessions,
        };
        item.admin_note = String(item.admin_note || '').includes('Codex session recovered')
            ? item.admin_note
            : `${String(item.admin_note || '').trim() || 'recovered considering_issue seed'} | Codex session recovered from ~/.codex/sessions`;
        item.updatedAt = nowIso();
    }
}

const args = parseArgs(process.argv);
const facilityId = String(args.facility || 'HKN001GNSN').trim();
const namespace = String(args.namespace || 'recovery-20260405').trim();
const mode = String(args.mode || 'recovery-json').trim();
const includeKnownCodexSessions = String(args['include-known-codex-sessions'] || '').trim() === '1';
const recoveryJsonPath = path.resolve(
    process.cwd(),
    args.input || 'rag/docs/backoffice_admin_review_recovery_2026-04-05.json'
);

if (!namespace) {
    throw new Error('Missing --namespace');
}

const { getOperatorReviewConfig } = await import('../config/operatorReviewConfig.js');
const baseConfig = getOperatorReviewConfig(facilityId);
if (!baseConfig) {
    throw new Error(`Unknown facilityId: ${facilityId}`);
}

process.env.OPERATOR_REVIEW_STATE_NAMESPACE = namespace;

const config = getOperatorReviewConfig(facilityId);
if (!config) {
    throw new Error(`Unknown facilityId: ${facilityId}`);
}

const sourceTriagePath = baseConfig.adminTriageJsonPath;
const triageState = readJson(sourceTriagePath);
writeJson(config.adminTriageJsonPath, triageState);

const nowIsoValue = nowIso();
const executionChunks = {};
const approvalChunks = {};
const kbReviewItems = {};
let sourceRowCount = 0;

if (mode === 'recovery-json') {
    const recoveryRows = readJson(recoveryJsonPath);
    if (!Array.isArray(recoveryRows)) {
        throw new Error(`Recovery input is not an array: ${recoveryJsonPath}`);
    }
    sourceRowCount = recoveryRows.length;

    for (const row of recoveryRows) {
        const chunkId = String(row && row.id || '').trim();
        const reviewStatus = String(row && row.reviewStatus || '').trim();
        if (!chunkId || !reviewStatus || reviewStatus === 'pending_review') continue;

        const action = String(row && row.lastAction || '').trim() || mapActionFromStatus(reviewStatus);
        const note = String(row && row.note || '').trim();

        executionChunks[chunkId] = {
            facilityId,
            chunkId,
            action,
            executedAt: nowIsoValue,
            status: reviewStatus,
            note,
            queueSource: 'recovery-rehydrate',
        };

        if (action) {
            approvalChunks[chunkId] = {
                facilityId,
                chunkId,
                channel: 'recovery-rehydrate',
                threadTs: `recovery-${chunkId}`,
                lastProcessedReplyTs: nowIsoValue,
                action,
                approvalPrompt: note,
                rawText: `${action}: ${note}`.trim(),
                processedAt: nowIsoValue,
                recoveredByScript: true,
            };
        }

        if (reviewStatus === 'considering_issue') {
            kbReviewItems[chunkId] = {
                chunkId,
                problem_statement: '',
                admin_note: note || 'recovered considering_issue seed',
                createdAt: nowIsoValue,
                updatedAt: nowIsoValue,
                considering_issue_sessions: {},
                apply_review: {
                    custom_query: '',
                    selected_modes: [],
                    updatedAt: nowIsoValue,
                    messages: [],
                    latest_result: null,
                },
            };
        }
    }
} else if (mode === 'autorouted-operator') {
    const liveExecutionPath = baseConfig.executionStateJsonPath;
    const liveKbReviewPath = baseConfig.kbReviewStateJsonPath;
    const liveExecution = fs.existsSync(liveExecutionPath) ? readJson(liveExecutionPath) : {};
    const liveExecutionChunks = liveExecution.chunks && typeof liveExecution.chunks === 'object'
        ? liveExecution.chunks
        : {};
    const liveKbReview = fs.existsSync(liveKbReviewPath) ? readJson(liveKbReviewPath) : {};
    const liveKbReviewItems = liveKbReview.items && typeof liveKbReview.items === 'object'
        ? liveKbReview.items
        : {};

    for (const [chunkId, decision] of Object.entries(triageState.decisionsById || {})) {
        if (!shouldAutorouteToOperator(decision)) continue;
        sourceRowCount += 1;
        const liveExecutionChunk = liveExecutionChunks[chunkId] && typeof liveExecutionChunks[chunkId] === 'object'
            ? liveExecutionChunks[chunkId]
            : {};
        const liveStatus = String(liveExecutionChunk.status || '').trim();
        const reviewStatus = liveStatus === 'considering_issue' ? 'considering_issue' : 'awaiting_operator_review';
        const action = reviewStatus === 'considering_issue' ? '継続検討' : '運営確認へ回す';
        const note = reviewStatus === 'considering_issue'
            ? String(liveExecutionChunk.note || '').trim() || 'heartbeat seeded 2026-04-03'
            : String(decision.adminNote || '').trim();

        executionChunks[chunkId] = {
            facilityId,
            chunkId,
            action,
            executedAt: nowIsoValue,
            status: reviewStatus,
            note,
            queueSource: 'recovery-autorouted-operator',
        };

        if (reviewStatus === 'considering_issue') {
            kbReviewItems[chunkId] = liveKbReviewItems[chunkId] && typeof liveKbReviewItems[chunkId] === 'object'
                ? liveKbReviewItems[chunkId]
                : {
                    chunkId,
                    problem_statement: '',
                    admin_note: note || 'recovered considering_issue seed',
                    createdAt: nowIsoValue,
                    updatedAt: nowIsoValue,
                    considering_issue_sessions: {},
                    apply_review: {
                        custom_query: '',
                        selected_modes: [],
                        updatedAt: nowIsoValue,
                        messages: [],
                        latest_result: null,
                    },
                };
        }
    }
} else if (mode === 'historical-codex-snapshot') {
    const knownSnapshot = buildKnownHistoricalExecutionSnapshot();
    sourceRowCount = Object.keys(knownSnapshot).length;
    for (const [chunkId, snapshot] of Object.entries(knownSnapshot)) {
        executionChunks[chunkId] = {
            facilityId,
            chunkId,
            action: snapshot.action,
            executedAt: nowIsoValue,
            queuedAt: snapshot.queuedAt,
            status: snapshot.status,
            note: snapshot.note,
            queueSource: 'recovery-historical-codex-snapshot',
        };

        if (snapshot.status === 'considering_issue') {
            kbReviewItems[chunkId] = {
                chunkId,
                problem_statement: chunkId === 'a3201b78330d'
                    ? 'この内容を確認すること自体は必要。ただし「温泉詳細」として聞くのはおかしい。'
                    : chunkId === '32310699e895'
                        ? 'エレベーターなしで閉じてよいかを確認する。'
                        : chunkId === '180b3366630f'
                            ? '子ども向け貸出品の確認自体は必要。運営向け文面では child ではなく子ども表記に寄せる。'
                            : chunkId === 'd2d6515d19d8'
                                ? 'コーヒーメーカーは無しで閉じてよいかを確認する。'
                        : '',
                admin_note: snapshot.note || 'recovered considering_issue seed',
                createdAt: nowIsoValue,
                updatedAt: nowIsoValue,
                considering_issue_sessions: chunkId === '32310699e895'
                    ? {
                        'kb-considering-d58d0ae4-2e47-4a4e-a478-1fa19a7fe65a': {
                            sessionId: 'kb-considering-d58d0ae4-2e47-4a4e-a478-1fa19a7fe65a',
                            createdAt: '2026-04-03T05:08:07.981Z',
                            updatedAt: '2026-04-03T05:08:07.981Z',
                            messages: [],
                        },
                    }
                    : {},
                apply_review: {
                    custom_query: '',
                    selected_modes: [],
                    updatedAt: nowIsoValue,
                    messages: [],
                    latest_result: null,
                },
            };
        }
    }
} else {
    throw new Error(`Unsupported --mode: ${mode}`);
}

maybeAttachRecoveredSessions({ includeKnownCodexSessions, kbReviewItems });

writeJson(config.executionStateJsonPath, {
    facilityId,
    queuedAt: '',
    executedAt: nowIsoValue,
    chunks: executionChunks,
    results: [],
});

writeJson(config.approvalStateJsonPath, {
    facilityId,
    processedAt: nowIsoValue,
    chunks: approvalChunks,
});

writeJson(config.kbReviewStateJsonPath, {
    facilityId,
    updatedAt: nowIsoValue,
    items: kbReviewItems,
});

console.log(JSON.stringify({
    ok: true,
    facilityId,
    namespace,
    mode,
    triagePath: config.adminTriageJsonPath,
    executionPath: config.executionStateJsonPath,
    approvalPath: config.approvalStateJsonPath,
    kbReviewPath: config.kbReviewStateJsonPath,
    counts: {
        sourceRows: sourceRowCount,
        executionChunks: Object.keys(executionChunks).length,
        approvalChunks: Object.keys(approvalChunks).length,
        kbReviewItems: Object.keys(kbReviewItems).length,
    },
    includeKnownCodexSessions,
}, null, 2));
