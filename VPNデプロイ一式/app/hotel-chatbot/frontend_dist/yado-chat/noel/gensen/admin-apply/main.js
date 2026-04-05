const config = window.__ADMIN_APPLY__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    reviewCard: document.getElementById('review-card'),
    doneCard: document.getElementById('done-card'),
    chunkId: document.getElementById('chunk-id'),
    topicText: document.getElementById('topic-text'),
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

function renderDone() {
    elements.reviewCard.hidden = true;
    elements.doneCard.hidden = false;
    elements.progress.textContent = `${chunks.length} / ${chunks.length}`;
    setStatus('反映前レビュー待ちの chunk はありません。');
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
    elements.proposedAdditions.textContent = joinLines(item.proposedChunkspecAdditions) || 'なし';
    elements.regressionSummary.textContent = item.regressionSummary || (item.regressionPassed ? '回帰テスト通過' : '回帰テスト失敗');
    elements.regressionFailures.textContent = joinLines(item.regressionFailures) || 'なし';
    elements.regressionFacts.textContent = joinLines(item.regressionFacts) || 'なし';
    elements.regressionHypotheses.textContent = joinLines(item.regressionHypotheses) || 'なし';
    elements.regressionTreatments.textContent = joinLines(item.regressionTreatments) || 'なし';
    elements.reviewStatus.textContent = item.reviewStatus || 'unknown';
    elements.actionSelect.value = '';
    elements.noteInput.value = item.lastNote || '';
    elements.progress.textContent = `${currentIndex + 1} / ${chunks.length}`;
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
        currentIndex = Number.isFinite(Number(payload.nextIndex)) ? Number(payload.nextIndex) : 0;
        elements.pageTitle.textContent = payload.title || 'Admin Apply';
        renderChunk();
    } catch (error) {
        setStatus(error.message || '反映前レビューの読み込みに失敗しました。');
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
