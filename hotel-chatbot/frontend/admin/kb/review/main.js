const config = window.__ADMIN_REVIEW__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    summaryText: document.getElementById('summary-text'),
    countTotal: document.getElementById('count-total'),
    countActionable: document.getElementById('count-actionable'),
    countConsidering: document.getElementById('count-considering'),
    caseList: document.getElementById('case-list'),
    caseListMeta: document.getElementById('case-list-meta'),
    reviewCard: document.getElementById('review-card'),
    doneCard: document.getElementById('done-card'),
    emptyCopy: document.getElementById('empty-copy'),
    chunkId: document.getElementById('chunk-id'),
    topicText: document.getElementById('topic-text'),
    proposalMeta: document.getElementById('proposal-meta'),
    chunkBlock: document.getElementById('chunk-block'),
    caseSummary: document.getElementById('case-summary'),
    recommendedAction: document.getElementById('recommended-action'),
    secondaryActions: document.getElementById('secondary-actions'),
    kbEdits: document.getElementById('kb-edits'),
    operatorQuestions: document.getElementById('operator-questions'),
    openIssues: document.getElementById('open-issues'),
    proposalReasons: document.getElementById('proposal-reasons'),
    currentKb: document.getElementById('current-kb'),
    answerSummary: document.getElementById('answer-summary'),
    remainingMissing: document.getElementById('remaining-missing'),
    websiteEvidence: document.getElementById('website-evidence'),
    proposedAdditions: document.getElementById('proposed-additions'),
    followupQuestions: document.getElementById('followup-questions'),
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

function normalizeReviewStatus(item) {
    const status = String(item && item.reviewStatus || '').trim();
    if (status === 'queued_review') {
        const action = String(item && item.lastAction || item && item.execution && item.execution.action || '').trim();
        if (['追記', '差し戻し', '継続検討', '再検討へ戻す'].includes(action)) return 'considering_issue';
        if (action === '却下') return 'stopped';
        if (action === '運営確認へ回す') return 'awaiting_operator_review';
    }
    if (status === 'continued' || status === 'redesigned') return 'considering_issue';
    return status;
}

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

function renderActionOptions(status) {
    const normalized = String(status || '').trim();
    const options = normalized === 'considering_issue'
        ? [
            { value: '', label: '処理を選択してください' },
            { value: '継続検討', label: '継続検討を続ける' },
            { value: 'KB確定でapplyへ送る', label: 'KB確定でapplyへ送る' },
            { value: '運営確認へ回す', label: '運営確認へ回す' },
            { value: '却下', label: '却下' },
        ]
        : [
            { value: '', label: '処理を選択してください' },
            { value: 'KB確定でapplyへ送る', label: 'KB確定でapplyへ送る' },
            { value: '運営確認へ回す', label: '運営確認へ回す' },
            { value: '継続検討', label: '継続検討に入れる' },
            { value: '却下', label: '却下' },
        ];
    elements.actionSelect.innerHTML = options
        .map((option) => `<option value="${option.value}">${option.label}</option>`)
        .join('');
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    return payload;
}

function joinLines(value) {
    if (Array.isArray(value)) return value.filter(Boolean).join('\n');
    return String(value || '');
}

function formatProposalMeta(item) {
    const revision = Number(item && item.proposalRevision) || 0;
    const updatedAt = String(item && item.proposalUpdatedAt || '').trim();
    if (!revision && !updatedAt) return 'なし';
    const parts = [];
    if (revision) parts.push(`第${revision}版`);
    if (updatedAt) parts.push(updatedAt);
    return parts.join(' / ');
}

function getStatusLabel(item) {
    const status = normalizeReviewStatus(item);
    if (status === 'considering_issue') return '継続検討';
    return '要レビュー';
}

function getFilteredChunks(items, mode) {
    if (mode === 'all') return items;
    if (mode === 'considering') return items.filter((item) => normalizeReviewStatus(item) === 'considering_issue');
    return items.filter((item) => normalizeReviewStatus(item) === 'pending_review');
}

function chooseInitialFilter(items, currentMode) {
    const actionable = items.filter((item) => normalizeReviewStatus(item) === 'pending_review').length;
    const considering = items.filter((item) => normalizeReviewStatus(item) === 'considering_issue').length;
    if (currentMode === 'active' && actionable === 0 && considering > 0) return 'considering';
    if (currentMode === 'considering' && considering === 0 && actionable > 0) return 'active';
    if (currentMode === 'all') return 'all';
    if (currentMode === 'considering' && considering > 0) return 'considering';
    if (actionable > 0) return 'active';
    if (considering > 0) return 'considering';
    return 'all';
}

function renderSummary(payload) {
    const total = chunks.length;
    const considering = chunks.filter((item) => normalizeReviewStatus(item) === 'considering_issue').length;
    const actionable = chunks.filter((item) => normalizeReviewStatus(item) === 'pending_review').length;
    elements.pageTitle.textContent = payload.title || 'Admin KB Review';
    elements.countTotal.textContent = String(total);
    elements.countActionable.textContent = String(actionable);
    elements.countConsidering.textContent = String(considering);
    elements.summaryText.textContent = `要レビュー ${actionable}件 / 継続検討 ${considering}件`;
}

function renderCaseList() {
    filteredChunks = getFilteredChunks(chunks, filterMode);
    elements.tabButtons.forEach((button) => {
        button.classList.toggle('active', button.dataset.filter === filterMode);
    });
    if (!filteredChunks.length) {
        elements.caseList.innerHTML = '';
        elements.caseListMeta.textContent = '0件';
        elements.progress.textContent = `0 / ${chunks.length}`;
        elements.reviewCard.hidden = true;
        elements.doneCard.hidden = false;
        elements.emptyCopy.textContent = filterMode === 'active'
            ? '現在、要レビューのケースはありません。'
            : filterMode === 'considering'
                ? '現在、継続検討中のケースはありません。'
                : 'この条件に合うケースはありません。';
        return;
    }
    if (!filteredChunks.some((item) => String(item.chunkId || '') === selectedChunkId)) {
        selectedChunkId = String(filteredChunks[0].chunkId || '');
    }
    elements.caseListMeta.textContent = `${filteredChunks.length}件`;
    elements.caseList.innerHTML = filteredChunks.map((item) => {
        const summary = item.caseSummary || item.currentKb || item.topic || '要確認';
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
        elements.doneCard.hidden = true;
        elements.progress.textContent = `0 / ${chunks.length}`;
        return;
    }
    const index = filteredChunks.findIndex((entry) => String(entry.chunkId || '') === selectedChunkId);
    elements.progress.textContent = `${index + 1} / ${filteredChunks.length}`;
    elements.reviewCard.hidden = false;
    elements.doneCard.hidden = true;
    elements.chunkId.textContent = item.chunkId || `chunk ${index + 1}`;
    elements.topicText.textContent = item.topic || '';
    elements.proposalMeta.textContent = formatProposalMeta(item);
    elements.chunkBlock.textContent = item.chunkBlock || '記載なし';
    elements.caseSummary.textContent = item.caseSummary || 'なし';
    elements.recommendedAction.textContent = item.recommendedAction || 'なし';
    elements.secondaryActions.textContent = joinLines(item.secondaryActions) || 'なし';
    elements.kbEdits.textContent = joinLines(item.kbEdits) || 'なし';
    elements.operatorQuestions.textContent = joinLines(item.operatorQuestions) || 'なし';
    elements.openIssues.textContent = joinLines(item.openIssues) || 'なし';
    elements.proposalReasons.textContent = joinLines(item.proposalReasons) || 'なし';
    elements.currentKb.textContent = item.currentKb || '記載なし';
    elements.answerSummary.textContent = item.answerSummary || '回答なし';
    elements.remainingMissing.textContent = joinLines(item.remainingMissingPoints) || 'なし';
    elements.websiteEvidence.textContent = joinLines(item.websiteRelevantEvidence) || 'なし';
    elements.proposedAdditions.textContent = joinLines(item.proposedChunkspecAdditions) || 'なし';
    elements.followupQuestions.textContent = joinLines(item.followupQuestions) || 'なし';
    const normalizedStatus = normalizeReviewStatus(item) || 'pending_review';
    elements.reviewStatus.textContent = normalizedStatus;
    renderActionOptions(normalizedStatus);
    elements.actionSelect.value = '';
    elements.noteInput.value = item.lastNote || '';
}

async function loadChunks() {
    setBusy(true);
    try {
        const payload = await fetchJson(`${apiBase}/chunks`);
        chunks = Array.isArray(payload.chunks) ? payload.chunks : [];
        filterMode = chooseInitialFilter(chunks, filterMode);
        renderSummary(payload);
        renderCaseList();
        setStatus(chunks.length === 0 ? 'レビュー対象はありません。' : '');
    } catch (error) {
        setStatus(error.message || 'レビュー対象の読み込みに失敗しました。');
    } finally {
        setBusy(false);
    }
}

function openConsideringIssue() {
    const item = filteredChunks.find((entry) => String(entry.chunkId || '') === selectedChunkId);
    if (!item) return;
    const nextUrl = new URL('./considering_issue/', window.location.href);
    nextUrl.searchParams.set('chunkId', item.chunkId);
    if (elements.noteInput.value.trim()) nextUrl.searchParams.set('note', elements.noteInput.value.trim());
    window.location.href = nextUrl.toString();
}

async function executeAction() {
    const item = filteredChunks.find((entry) => String(entry.chunkId || '') === selectedChunkId);
    if (!item) return;
    const action = String(elements.actionSelect.value || '').trim();
    if (!action) {
        setStatus('処理を選択してください。');
        return;
    }
    if (action === '継続検討') {
        openConsideringIssue();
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
        setStatus(
            action === '運営確認へ回す'
                ? '運営確認へ回しました。'
                : action === 'KB確定でapplyへ送る'
                    ? 'KB確定として apply へ送りました。'
                    : `${action} を確定しました。`
        );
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
