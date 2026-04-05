const config = window.__ADMIN_REVIEW__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    reviewCard: document.getElementById('review-card'),
    doneCard: document.getElementById('done-card'),
    chunkId: document.getElementById('chunk-id'),
    topicText: document.getElementById('topic-text'),
    chunkBlock: document.getElementById('chunk-block'),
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
    refreshBtn: document.getElementById('refresh-btn'),
    finishBtn: document.getElementById('finish-btn'),
    statusText: document.getElementById('status-text'),
};

let chunks = [];
let currentIndex = 0;

function setStatus(text) {
    elements.statusText.textContent = text;
}

function setBusy(isBusy) {
    elements.actionSelect.disabled = isBusy;
    elements.confirmBtn.disabled = isBusy;
    elements.refreshBtn.disabled = isBusy;
    elements.finishBtn.disabled = isBusy;
    elements.noteInput.disabled = isBusy;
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
        return value.filter(Boolean).join('\n');
    }
    return String(value || '');
}

function renderDone() {
    elements.reviewCard.hidden = true;
    elements.doneCard.hidden = false;
    elements.progress.textContent = `${chunks.length} / ${chunks.length}`;
    setStatus('レビュー待ちの chunk はありません。');
}

function renderChunk() {
    if (!chunks.length || currentIndex >= chunks.length) {
        renderDone();
        return;
    }
    const item = chunks[currentIndex];
    elements.reviewCard.hidden = false;
    elements.doneCard.hidden = true;
    elements.chunkId.textContent = item.chunkId || `chunk ${currentIndex + 1}`;
    elements.topicText.textContent = item.topic || '';
    elements.chunkBlock.textContent = item.chunkBlock || '記載なし';
    elements.currentKb.textContent = item.currentKb || '記載なし';
    elements.answerSummary.textContent = item.answerSummary || '回答なし';
    elements.remainingMissing.textContent = joinLines(item.remainingMissingPoints) || 'なし';
    elements.websiteEvidence.textContent = joinLines(item.websiteRelevantEvidence) || 'なし';
    elements.proposedAdditions.textContent = joinLines(item.proposedChunkspecAdditions) || 'なし';
    elements.followupQuestions.textContent = joinLines(item.followupQuestions) || 'なし';
    elements.reviewStatus.textContent = item.reviewStatus || 'pending_review';
    elements.actionSelect.value = '';
    elements.noteInput.value = item.lastNote || '';
    elements.progress.textContent = `${currentIndex + 1} / ${chunks.length}`;
    setStatus(`現在状態: ${item.reviewStatus || 'pending_review'}`);
}

async function loadChunks() {
    setBusy(true);
    try {
        const payload = await fetchJson(`${apiBase}/chunks`);
        chunks = Array.isArray(payload.chunks) ? payload.chunks : [];
        currentIndex = Number.isFinite(Number(payload.nextIndex)) ? Number(payload.nextIndex) : 0;
        elements.pageTitle.textContent = payload.title || 'Admin Review';
        renderChunk();
    } catch (error) {
        setStatus(error.message || 'レビュー対象の読み込みに失敗しました。');
    } finally {
        setBusy(false);
    }
}

async function executeAction() {
    const item = chunks[currentIndex];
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
        currentIndex = Number.isFinite(Number(payload.review && payload.review.nextIndex))
            ? Number(payload.review.nextIndex)
            : 0;
        renderChunk();
    } catch (error) {
        setStatus(error.message || '実行に失敗しました。');
    } finally {
        setBusy(false);
    }
}
elements.confirmBtn.addEventListener('click', () => {
    void executeAction();
});

elements.refreshBtn.addEventListener('click', () => {
    void loadChunks();
});

elements.finishBtn.addEventListener('click', () => {
    renderDone();
});

void loadChunks();
