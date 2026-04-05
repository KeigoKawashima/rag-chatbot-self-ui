const config = window.__ADMIN_APPLY__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    summaryText: document.getElementById('summary-text'),
    countTotal: document.getElementById('count-total'),
    countAwaiting: document.getElementById('count-awaiting'),
    countFailed: document.getElementById('count-failed'),
    countStopped: document.getElementById('count-stopped'),
    caseList: document.getElementById('case-list'),
    caseListMeta: document.getElementById('case-list-meta'),
    reviewCard: document.getElementById('review-card'),
    doneCard: document.getElementById('done-card'),
    emptyCopy: document.getElementById('empty-copy'),
    chunkId: document.getElementById('chunk-id'),
    topicText: document.getElementById('topic-text'),
    proposalMeta: document.getElementById('proposal-meta'),
    caseSummary: document.getElementById('case-summary'),
    recommendedAction: document.getElementById('recommended-action'),
    secondaryActions: document.getElementById('secondary-actions'),
    kbEdits: document.getElementById('kb-edits'),
    operatorQuestions: document.getElementById('operator-questions'),
    openIssues: document.getElementById('open-issues'),
    proposalReasons: document.getElementById('proposal-reasons'),
    chunkBlock: document.getElementById('chunk-block'),
    proposedAdditions: document.getElementById('proposed-additions'),
    regressionSummary: document.getElementById('regression-summary'),
    regressionFailures: document.getElementById('regression-failures'),
    regressionFacts: document.getElementById('regression-facts'),
    regressionHypotheses: document.getElementById('regression-hypotheses'),
    regressionTreatments: document.getElementById('regression-treatments'),
    branchStageMeta: document.getElementById('branch-stage-meta'),
    reviewStatus: document.getElementById('review-status'),
    modeCause: document.getElementById('mode-cause'),
    modeCustom: document.getElementById('mode-custom'),
    modeAi: document.getElementById('mode-ai'),
    customQueryInput: document.getElementById('custom-query-input'),
    regressionLog: document.getElementById('regression-log'),
    applyChatInput: document.getElementById('apply-chat-input'),
    applyChatSendBtn: document.getElementById('apply-chat-send-btn'),
    extractFollowupBtn: document.getElementById('extract-followup-btn'),
    actionSelect: document.getElementById('action-select'),
    confirmBtn: document.getElementById('confirm-btn'),
    skipBtn: document.getElementById('skip-btn'),
    refreshBtn: document.getElementById('refresh-btn'),
    finishBtn: document.getElementById('finish-btn'),
    statusText: document.getElementById('status-text'),
    tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
};

const adminHomeUrl = '/yado-chat/noel/gensen/admin/';

let chunks = [];
let filterMode = 'active';
let filteredChunks = [];
let selectedChunkId = '';

function setStatus(text, state = 'idle') {
    elements.statusText.textContent = text;
    elements.statusText.dataset.state = state;
}

function setActionStatus(action, phase) {
    const normalized = String(action || '').trim();
    if (!normalized) {
        setStatus('待機中です。', 'idle');
        return;
    }
    if (phase === 'running') {
        if (normalized === '回帰テストを実施') {
            setStatus('回帰テストを開始しました。サーバーでクエリ実行と要約を進めています。', 'running');
            return;
        }
        if (normalized === 'ブランチへ積む' || normalized === '反映') {
            setStatus('ブランチ積込を開始しました。仮最新KBの差分を作業ブランチへ保存しています。', 'running');
            return;
        }
        if (normalized === '再検討へ戻す') {
            setStatus('再検討へ戻す処理を進めています。', 'running');
            return;
        }
        if (normalized === '派生論点を切り出す') {
            setStatus('派生論点を JSONL に切り出しています。元の apply タスクは継続します。', 'running');
            return;
        }
        if (normalized === '却下') {
            setStatus('却下処理を進めています。', 'running');
            return;
        }
    }
    if (phase === 'done') {
        if (normalized === 'Codexに相談') {
            setStatus('Codex の所見を反映しました。回帰ログを更新しています。', 'done');
            return;
        }
        if (normalized === '回帰テストを実施') {
            setStatus('回帰テストが完了しました。回帰ログを更新しています。', 'done');
            return;
        }
        if (normalized === '派生論点を切り出す') {
            setStatus('派生論点を切り出しました。apply 一覧を更新しています。', 'done');
            return;
        }
        setStatus(`${normalized} が完了しました。`, 'done');
        return;
    }
    if (phase === 'codex_waiting') {
        setStatus('相談内容は送信済みです。Codex が回帰ログを確認しています。', 'running');
        return;
    }
    if (phase === 'error') {
        if (normalized === 'Codexに相談') {
            setStatus('Codex 相談に失敗しました。通信状態か入力内容を確認してください。', 'error');
            return;
        }
        if (normalized === '回帰テストを実施') {
            setStatus('回帰テストに失敗しました。通信状態か入力内容を確認してください。', 'error');
            return;
        }
        if (normalized === '派生論点を切り出す') {
            setStatus('派生論点の切り出しに失敗しました。', 'error');
            return;
        }
        setStatus(`${normalized} に失敗しました。`, 'error');
        return;
    }
    setStatus('待機中です。', 'idle');
}

function setBusy(isBusy) {
    elements.actionSelect.disabled = isBusy;
    elements.confirmBtn.disabled = isBusy;
    elements.skipBtn.disabled = isBusy;
    elements.refreshBtn.disabled = isBusy;
    elements.finishBtn.disabled = isBusy;
    elements.modeCause.disabled = isBusy;
    elements.modeCustom.disabled = isBusy;
    elements.modeAi.disabled = isBusy;
    elements.customQueryInput.disabled = isBusy;
    elements.applyChatInput.disabled = isBusy;
    elements.applyChatSendBtn.disabled = isBusy;
    elements.extractFollowupBtn.disabled = isBusy;
    elements.tabButtons.forEach((button) => {
        button.disabled = isBusy;
    });
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    return payload;
}

function joinLines(value) {
    if (Array.isArray(value)) {
        return value
            .map((item) => (typeof item === 'string' ? item : JSON.stringify(item, null, 2)))
            .filter(Boolean)
            .join('\n');
    }
    return String(value || '');
}

function escapeHtml(value) {
    return String(value || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function renderSimpleMarkdown(value) {
    const lines = String(value || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let paragraph = [];
    let list = [];

    const flushParagraph = () => {
        if (!paragraph.length) return;
        blocks.push(`<p>${paragraph.map((line) => escapeHtml(line)).join('<br>')}</p>`);
        paragraph = [];
    };
    const flushList = () => {
        if (!list.length) return;
        blocks.push(`<ul>${list.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`);
        list = [];
    };

    for (const rawLine of lines) {
        const line = String(rawLine || '');
        const bullet = line.match(/^\s*-\s+(.*)$/);
        if (bullet) {
            flushParagraph();
            list.push(bullet[1]);
            continue;
        }
        if (!line.trim()) {
            flushParagraph();
            flushList();
            continue;
        }
        flushList();
        paragraph.push(line);
    }
    flushParagraph();
    flushList();
    return blocks.join('') || `<p>${escapeHtml(String(value || ''))}</p>`;
}

function formatProposalMeta(item) {
    const revision = Number(item && item.proposalRevision) || 0;
    const updatedAt = String(item && item.proposalUpdatedAt || '').trim();
    if (!revision && !updatedAt) return '記載なし';
    const parts = [];
    if (revision) parts.push(`第${revision}版`);
    if (updatedAt) parts.push(updatedAt);
    return parts.join(' / ');
}

function getStatusLabel(item) {
    const status = String(item && item.reviewStatus || '').trim();
    if (status === 'regression_failed') return '回帰失敗';
    if (status === 'staged_on_branch') return '積込済み';
    return '積込可能';
}

function formatChatTimestamp(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ja-JP', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date);
}

function renderRegressionLog(messages) {
    const items = Array.isArray(messages) ? messages : [];
    if (!items.length) {
        elements.regressionLog.innerHTML = '<p class="chat-empty">まだ回帰ログはありません。</p>';
        return;
    }
    const getRoleClass = (role) => {
        const normalized = String(role || '').trim();
        if (normalized === 'assistant') return 'assistant';
        if (normalized === 'operator') return 'operator';
        return 'user';
    };
    const getRoleLabel = (role) => {
        const normalized = String(role || '').trim();
        if (normalized === 'assistant') return 'Codex';
        if (normalized === 'operator') return 'operator';
        return '管理者';
    };
    elements.regressionLog.innerHTML = items.map((message) => `
        <article class="chat-message ${getRoleClass(message.role)}">
            <div class="chat-meta">
                <div class="chat-role">${getRoleLabel(message.role)}</div>
                <div class="chat-time">${formatChatTimestamp(message.createdAt)}</div>
            </div>
            <div class="chat-content">${renderSimpleMarkdown(message.content)}</div>
        </article>
    `).join('');
    elements.regressionLog.scrollTop = elements.regressionLog.scrollHeight;
}

function getFilteredChunks(items, mode) {
    if (mode === 'all') return items;
    if (mode === 'awaiting_apply') return items.filter((item) => String(item.reviewStatus || '') === 'awaiting_apply');
    if (mode === 'regression_failed') return items.filter((item) => String(item.reviewStatus || '') === 'regression_failed');
    return items.filter((item) => ['awaiting_apply', 'regression_failed'].includes(String(item.reviewStatus || '')));
}

function renderSummary(payload) {
    const total = chunks.length;
    const awaiting = chunks.filter((item) => String(item.reviewStatus || '') === 'awaiting_apply').length;
    const failed = chunks.filter((item) => String(item.reviewStatus || '') === 'regression_failed').length;
    const staged = chunks.filter((item) => String(item.reviewStatus || '') === 'staged_on_branch').length;
    elements.pageTitle.textContent = payload.title || 'Admin KB Apply';
    elements.countTotal.textContent = String(total);
    elements.countAwaiting.textContent = String(awaiting);
    elements.countFailed.textContent = String(failed);
    elements.countStopped.textContent = String(staged);
    elements.summaryText.textContent = `積込可能 ${awaiting}件 / 回帰失敗 ${failed}件 / 積込済み ${staged}件`;
}

function renderCaseList() {
    filteredChunks = getFilteredChunks(chunks, filterMode);
    elements.tabButtons.forEach((button) => {
        button.classList.toggle('active', button.dataset.filter === filterMode);
    });
    if (!filteredChunks.length) {
        elements.caseList.innerHTML = '';
        elements.caseListMeta.textContent = '0件';
        elements.progress.textContent = '0 / 0';
        elements.reviewCard.hidden = true;
        elements.doneCard.hidden = false;
        elements.emptyCopy.textContent = 'この条件に合うケースはありません。';
        return;
    }
    if (!filteredChunks.some((item) => String(item.chunkId || '') === selectedChunkId)) {
        selectedChunkId = String(filteredChunks[0].chunkId || '');
    }
    elements.caseListMeta.textContent = `${filteredChunks.length}件`;
    elements.caseList.innerHTML = filteredChunks.map((item) => {
        const summary = item.caseSummary || item.regressionSummary || item.topic || '要確認';
        return `
            <article class="case-item${String(item.chunkId || '') === selectedChunkId ? ' active' : ''}" data-id="${String(item.chunkId || '').replaceAll('"', '&quot;')}">
                <div class="case-item-header">
                    <h3 class="case-item-title">${item.chunkId || ''}</h3>
                    <span class="case-badge">${getStatusLabel(item)}</span>
                </div>
                <p class="case-item-meta">${item.topic || ''}</p>
                <p class="case-item-meta">${summary}</p>
            </article>
        `;
    }).join('');
    Array.from(elements.caseList.querySelectorAll('.case-item')).forEach((node) => {
        node.addEventListener('click', () => {
            selectedChunkId = String(node.dataset.id || '');
            renderSelection();
        });
    });
    renderSelection();
}

function renderSelection() {
    const item = filteredChunks.find((entry) => String(entry.chunkId || '') === selectedChunkId);
    Array.from(elements.caseList.querySelectorAll('.case-item')).forEach((node) => {
        node.classList.toggle('active', String(node.dataset.id || '') === selectedChunkId);
    });
    if (!item) {
        elements.reviewCard.hidden = true;
        elements.doneCard.hidden = false;
        elements.progress.textContent = '0 / 0';
        return;
    }
    const index = filteredChunks.findIndex((entry) => String(entry.chunkId || '') === selectedChunkId);
    elements.progress.textContent = `${index + 1} / ${filteredChunks.length}`;
    elements.reviewCard.hidden = false;
    elements.doneCard.hidden = true;
    elements.chunkId.textContent = item.chunkId || `chunk ${index + 1}`;
    elements.topicText.textContent = item.topic || '';
    elements.proposalMeta.textContent = formatProposalMeta(item);
    elements.caseSummary.textContent = item.caseSummary || '記載なし';
    elements.recommendedAction.textContent = item.recommendedAction || '記載なし';
    elements.secondaryActions.textContent = joinLines(item.secondaryActions) || 'なし';
    elements.kbEdits.textContent = joinLines(item.kbEdits) || 'なし';
    elements.operatorQuestions.textContent = joinLines(item.operatorQuestions) || 'なし';
    elements.openIssues.textContent = joinLines(item.openIssues) || 'なし';
    elements.proposalReasons.textContent = joinLines(item.proposalReasons) || 'なし';
    elements.chunkBlock.textContent = item.chunkBlock || '記載なし';
    elements.proposedAdditions.textContent = joinLines(item.proposedChunkspecAdditions) || 'なし';
    elements.regressionSummary.textContent = item.regressionSummary || (item.regressionPassed ? '回帰テスト通過' : '回帰テスト失敗');
    elements.regressionFailures.textContent = joinLines(item.regressionFailures) || 'なし';
    elements.regressionFacts.textContent = joinLines(item.regressionFacts) || 'なし';
    elements.regressionHypotheses.textContent = joinLines(item.regressionHypotheses) || 'なし';
    elements.regressionTreatments.textContent = joinLines(item.regressionTreatments) || 'なし';
    elements.branchStageMeta.textContent = item.branchName
        ? `${item.branchName}${item.stagedCommitSha ? ` / ${item.stagedCommitSha.slice(0, 7)}` : ''}${item.stagedDiffSummary ? ` / ${item.stagedDiffSummary}` : ''}`
        : '未作成';
    elements.reviewStatus.textContent = item.reviewStatus || 'unknown';
    elements.modeCause.checked = Array.isArray(item.applySelectedModes) ? item.applySelectedModes.includes('cause') : false;
    elements.modeCustom.checked = Array.isArray(item.applySelectedModes) ? item.applySelectedModes.includes('custom') : false;
    elements.modeAi.checked = Array.isArray(item.applySelectedModes) ? item.applySelectedModes.includes('ai') : false;
    elements.customQueryInput.value = item.applyCustomQuery || '';
    renderRegressionLog(item.applyReviewMessages);
    elements.applyChatInput.value = '';
    elements.actionSelect.value = '';
    const reflectOption = Array.from(elements.actionSelect.options).find((option) => option.value === 'ブランチへ積む');
    if (reflectOption) reflectOption.disabled = String(item.reviewStatus || '') !== 'awaiting_apply';
    setStatus(`現在状態: ${item.reviewStatus || 'unknown'}`);
}

async function sendApplyChatMessage() {
    const item = filteredChunks.find((entry) => String(entry.chunkId || '') === selectedChunkId);
    if (!item) return;
    const message = elements.applyChatInput.value.trim();
    if (!message) {
        setStatus('相談内容を入力してください。', 'error');
        return;
    }
    setBusy(true);
    setActionStatus('Codexに相談', 'codex_waiting');
    try {
        const payload = await fetchJson(`${apiBase}/message`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                chunkId: item.chunkId,
                message,
            }),
        });
        chunks = Array.isArray(payload.review && payload.review.chunks) ? payload.review.chunks : [];
        renderSummary(payload.review || {});
        renderCaseList();
        elements.applyChatInput.value = '';
        setActionStatus('Codexに相談', 'done');
    } catch (error) {
        setActionStatus('Codexに相談', 'error');
        if (error && error.message) {
            elements.statusText.textContent = error.message;
        }
    } finally {
        setBusy(false);
    }
}

async function loadChunks() {
    setBusy(true);
    setStatus('反映前レビューを読み込んでいます。', 'running');
    try {
        const payload = await fetchJson(`${apiBase}/chunks`);
        chunks = Array.isArray(payload.chunks) ? payload.chunks : [];
        renderSummary(payload);
        renderCaseList();
        if (chunks.length === 0) {
            setStatus('反映前レビュー対象はありません。', 'idle');
        } else {
            setStatus('待機中です。ケースを選んで処理を実行してください。', 'idle');
        }
    } catch (error) {
        setStatus(error.message || '反映前レビューの読み込みに失敗しました。', 'error');
    } finally {
        setBusy(false);
    }
}

async function executeAction(forcedAction = '') {
    const item = filteredChunks.find((entry) => String(entry.chunkId || '') === selectedChunkId);
    if (!item) return;
    const action = String(forcedAction || elements.actionSelect.value || '').trim();
    if (!action) {
        setStatus('処理を選択してください。');
        return;
    }
    setBusy(true);
    setActionStatus(action, 'running');
    try {
        const selectedModes = [];
        if (elements.modeCause.checked) selectedModes.push('cause');
        if (elements.modeCustom.checked) selectedModes.push('custom');
        if (elements.modeAi.checked) selectedModes.push('ai');
        if (action === '回帰テストを実施') {
            if (!selectedModes.length) {
                setStatus('回帰テストのパターンを1つ以上選択してください。', 'error');
                return;
            }
            if (selectedModes.includes('custom') && !elements.customQueryInput.value.trim()) {
                setStatus('指定クエリを選択した場合はクエリ入力が必要です。', 'error');
                return;
            }
        }
        const noteValue = elements.applyChatInput.value.trim();
        const payload = await fetchJson(`${apiBase}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                chunkId: item.chunkId,
                action,
                note: noteValue,
                selectedModes,
                customQuery: elements.customQueryInput.value.trim(),
            }),
        });
        if (action === '再検討へ戻す') {
            const nextUrl = new URL('/yado-chat/noel/gensen/admin/kb/review/considering_issue/', window.location.origin);
            nextUrl.searchParams.set('chunkId', item.chunkId);
            if (elements.applyChatInput.value.trim()) nextUrl.searchParams.set('note', elements.applyChatInput.value.trim());
            window.location.href = nextUrl.toString();
            return;
        }
        setActionStatus(payload.action || action, 'done');
        chunks = Array.isArray(payload.review && payload.review.chunks) ? payload.review.chunks : [];
        renderSummary(payload.review || {});
        renderCaseList();
        if (action === '派生論点を切り出す' && payload.result && payload.result.followupId) {
            setStatus(`派生論点を切り出しました。followup id: ${payload.result.followupId}`, 'done');
        } else if ((payload.action || action) === 'ブランチへ積む' && payload.result && payload.result.applyResult) {
            const branchName = String(payload.result.applyResult.branchName || '').trim();
            const commitSha = String(payload.result.applyResult.commitSha || '').trim();
            setStatus(`ブランチへ積みました。${branchName}${commitSha ? ` / ${commitSha.slice(0, 7)}` : ''}`, 'done');
        }
    } catch (error) {
        setActionStatus(action, 'error');
        if (error && error.message) {
            elements.statusText.textContent = error.message;
        }
    } finally {
        setBusy(false);
    }
}

elements.confirmBtn.addEventListener('click', () => {
    void executeAction();
});

elements.applyChatSendBtn.addEventListener('click', () => {
    void sendApplyChatMessage();
});

elements.extractFollowupBtn.addEventListener('click', () => {
    void executeAction('派生論点を切り出す');
});

elements.skipBtn.addEventListener('click', () => {
    if (!filteredChunks.length) return;
    const index = filteredChunks.findIndex((entry) => String(entry.chunkId || '') === selectedChunkId);
    const next = filteredChunks[index + 1] || filteredChunks[0];
    selectedChunkId = String(next && next.chunkId || '');
    renderSelection();
});

elements.refreshBtn.addEventListener('click', () => {
    void loadChunks();
});

elements.finishBtn.addEventListener('click', () => {
    window.location.href = adminHomeUrl;
});

elements.tabButtons.forEach((button) => {
    button.addEventListener('click', () => {
        filterMode = String(button.dataset.filter || 'active');
        renderCaseList();
    });
});

void loadChunks();
