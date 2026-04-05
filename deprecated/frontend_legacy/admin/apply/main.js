const config = window.__ADMIN_APPLY__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    summaryText: document.getElementById('summary-text'),
    countTotal: document.getElementById('count-total'),
    countAwaiting: document.getElementById('count-awaiting'),
    countFailed: document.getElementById('count-failed'),
    countQueued: document.getElementById('count-queued'),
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
    reviewStatus: document.getElementById('review-status'),
    actionSelect: document.getElementById('action-select'),
    noteInput: document.getElementById('note-input'),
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

function setStatus(text) {
    elements.statusText.textContent = text;
}

function setBusy(isBusy) {
    elements.actionSelect.disabled = isBusy;
    elements.confirmBtn.disabled = isBusy;
    elements.skipBtn.disabled = isBusy;
    elements.refreshBtn.disabled = isBusy;
    elements.finishBtn.disabled = isBusy;
    elements.noteInput.disabled = isBusy;
    elements.tabButtons.forEach((button) => {
        button.disabled = isBusy;
    });
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    }
    return payload;
}

function joinLines(value) {
    if (Array.isArray(value)) {
        return value
            .map((item) => {
                if (!item) return '';
                if (typeof item === 'string') return item;
                return JSON.stringify(item, null, 2);
            })
            .filter(Boolean)
            .join('\n');
    }
    return String(value || '');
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
    if (status === 'queued_apply') return 'キュー済み';
    if (status === 'regression_failed') return '回帰失敗';
    return '反映可能';
}

function getFilteredChunks(items, mode) {
    if (mode === 'all') return items;
    if (mode === 'awaiting_apply') return items.filter((item) => String(item.reviewStatus || '') === 'awaiting_apply');
    if (mode === 'regression_failed') return items.filter((item) => String(item.reviewStatus || '') === 'regression_failed');
    if (mode === 'queued_apply') return items.filter((item) => String(item.reviewStatus || '') === 'queued_apply');
    return items.filter((item) => ['awaiting_apply', 'regression_failed', 'queued_apply'].includes(String(item.reviewStatus || '')));
}

function renderSummary(payload) {
    const total = chunks.length;
    const awaiting = chunks.filter((item) => String(item.reviewStatus || '') === 'awaiting_apply').length;
    const failed = chunks.filter((item) => String(item.reviewStatus || '') === 'regression_failed').length;
    const queued = chunks.filter((item) => String(item.reviewStatus || '') === 'queued_apply').length;
    elements.pageTitle.textContent = payload.title || 'Admin Apply';
    elements.countTotal.textContent = String(total);
    elements.countAwaiting.textContent = String(awaiting);
    elements.countFailed.textContent = String(failed);
    elements.countQueued.textContent = String(queued);
    elements.summaryText.textContent = `反映可能 ${awaiting}件 / 回帰失敗 ${failed}件 / キュー済み ${queued}件`;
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
        elements.emptyCopy.textContent = 'この条件に合うケースはありません。';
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
    elements.reviewStatus.textContent = item.reviewStatus || 'unknown';
    elements.actionSelect.value = '';
    elements.noteInput.value = item.lastNote || '';
    const reflectOption = Array.from(elements.actionSelect.options).find((option) => option.value === '反映');
    if (reflectOption) {
        reflectOption.disabled = item.reviewStatus !== 'awaiting_apply';
    }
    setStatus(`現在状態: ${item.reviewStatus || 'unknown'}`);
}

async function loadChunks() {
    setBusy(true);
    try {
        const payload = await fetchJson(`${apiBase}/chunks`);
        chunks = Array.isArray(payload.chunks) ? payload.chunks : [];
        renderSummary(payload);
        renderCaseList();
        if (chunks.length === 0) {
            setStatus('反映前レビュー対象はありません。');
        }
    } catch (error) {
        setStatus(error.message || '反映前レビューの読み込みに失敗しました。');
    } finally {
        setBusy(false);
    }
}

async function executeAction() {
    const item = filteredChunks.find((entry) => String(entry.chunkId || '') === selectedChunkId);
    if (!item) return;
    const action = String(elements.actionSelect.value || '').trim();
    if (!action) {
        setStatus('処理を選択してください。');
        return;
    }
    setBusy(true);
    try {
        const payload = await fetchJson(`${apiBase}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                chunkId: item.chunkId,
                action,
                note: elements.noteInput.value.trim(),
            }),
        });
        setStatus(`${action} を受け付けました。バックグラウンドで処理します。`);
        chunks = Array.isArray(payload.review && payload.review.chunks) ? payload.review.chunks : [];
        renderSummary(payload.review || {});
        renderCaseList();
    } catch (error) {
        setStatus(error.message || '実行に失敗しました。');
    } finally {
        setBusy(false);
    }
}

elements.confirmBtn.addEventListener('click', () => {
    void executeAction();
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
