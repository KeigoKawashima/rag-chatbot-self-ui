const config = window.__ADMIN_TRIAGE__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    summaryText: document.getElementById('summary-text'),
    countTotal: document.getElementById('count-total'),
    countNew: document.getElementById('count-new'),
    countPolicy: document.getElementById('count-policy'),
    countResolved: document.getElementById('count-resolved'),
    caseList: document.getElementById('case-list'),
    caseListMeta: document.getElementById('case-list-meta'),
    questionCard: document.getElementById('question-card'),
    doneCard: document.getElementById('done-card'),
    emptyCopy: document.getElementById('empty-copy'),
    questionTopic: document.getElementById('question-topic'),
    chunks: document.getElementById('chunks'),
    chunkBlock: document.getElementById('chunk-block'),
    currentKb: document.getElementById('current-kb'),
    risk: document.getElementById('risk'),
    missing: document.getElementById('missing'),
    verificationNeeded: document.getElementById('verification-needed'),
    suggestionCard: document.getElementById('suggestion-card'),
    suggestionStatusCard: document.getElementById('suggestion-status-card'),
    proposalMeta: document.getElementById('proposal-meta'),
    caseSummary: document.getElementById('case-summary'),
    recommendedAction: document.getElementById('recommended-action'),
    secondaryActions: document.getElementById('secondary-actions'),
    kbEdits: document.getElementById('kb-edits'),
    operatorQuestions: document.getElementById('operator-questions'),
    openIssues: document.getElementById('open-issues'),
    suggestedDecision: document.getElementById('suggested-decision'),
    suggestedReason: document.getElementById('suggested-reason'),
    suggestedMissing: document.getElementById('suggested-missing'),
    suggestedVerificationNeeded: document.getElementById('suggested-verification-needed'),
    suggestedNote: document.getElementById('suggested-note'),
    suggestionStatus: document.getElementById('suggestion-status'),
    suggestionStatusNote: document.getElementById('suggestion-status-note'),
    decisionSelect: document.getElementById('decision-select'),
    noteInput: document.getElementById('note-input'),
    saveNextBtn: document.getElementById('save-next-btn'),
    skipBtn: document.getElementById('skip-btn'),
    showResolvedBtn: document.getElementById('show-resolved-btn'),
    finishBtn: document.getElementById('finish-btn'),
    statusText: document.getElementById('status-text'),
    tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
};

const adminHomeUrl = '/yado-chat/noel/gensen/admin/';

let allQuestions = [];
let filterMode = 'active';
let filteredQuestions = [];
let selectedId = '';

function setStatus(text) {
    elements.statusText.textContent = text;
}

function setBusy(isBusy) {
    elements.saveNextBtn.disabled = isBusy;
    elements.skipBtn.disabled = isBusy;
    elements.showResolvedBtn.disabled = isBusy;
    elements.finishBtn.disabled = isBusy;
    elements.decisionSelect.disabled = isBusy;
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

function normalizeDecision(value) {
    return String(value || '').trim();
}

function getItemBucket(item) {
    const decision = normalizeDecision(item && item.adminDecision);
    if (!decision) return 'new';
    if (decision === '方針検討') return 'policy';
    return 'resolved';
}

function getStatusLabel(item) {
    const bucket = getItemBucket(item);
    if (bucket === 'new') return '新規';
    if (bucket === 'policy') return '方針検討';
    return normalizeDecision(item.adminDecision) || '完了';
}

function getFilteredQuestions(items, mode) {
    if (mode === 'all') return items;
    if (mode === 'new') return items.filter((item) => getItemBucket(item) === 'new');
    if (mode === 'policy') return items.filter((item) => getItemBucket(item) === 'policy');
    if (mode === 'resolved') return items.filter((item) => getItemBucket(item) === 'resolved');
    return items.filter((item) => getItemBucket(item) !== 'resolved');
}

function joinLines(value) {
    if (Array.isArray(value)) return value.filter(Boolean).join('\n');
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

function escapeHtml(value) {
    return String(value || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function renderCaseList() {
    filteredQuestions = getFilteredQuestions(allQuestions, filterMode);
    elements.tabButtons.forEach((button) => {
        button.classList.toggle('active', button.dataset.filter === filterMode);
    });
    if (!filteredQuestions.length) {
        elements.caseList.innerHTML = '';
        elements.caseListMeta.textContent = '0件';
        elements.progress.textContent = '0 / 0';
        elements.questionCard.hidden = true;
        elements.doneCard.hidden = false;
        elements.emptyCopy.textContent = filterMode === 'resolved'
            ? '完了済みケースはありません。'
            : 'この条件に合うケースはありません。';
        return;
    }
    if (!filteredQuestions.some((item) => item.id === selectedId)) {
        selectedId = filteredQuestions[0].id;
    }
    elements.caseListMeta.textContent = `${filteredQuestions.length}件`;
    elements.caseList.innerHTML = filteredQuestions.map((item) => {
        const summary = item.caseSummary || item.currentKb || item.missing || '要確認';
        return `
            <article class="case-item${item.id === selectedId ? ' active' : ''}" data-id="${escapeHtml(item.id)}">
                <div class="case-item-header">
                    <h3 class="case-item-title">${escapeHtml(item.topic || '無題')}</h3>
                    <span class="case-badge">${escapeHtml(getStatusLabel(item))}</span>
                </div>
                <p class="case-item-meta">${escapeHtml(item.chunks || '')}</p>
                <p class="case-item-meta">${escapeHtml(summary)}</p>
            </article>
        `;
    }).join('');
    Array.from(elements.caseList.querySelectorAll('.case-item')).forEach((node) => {
        node.addEventListener('click', () => {
            selectedId = node.dataset.id || '';
            renderSelection();
        });
    });
    renderSelection();
}

function renderSelection() {
    const item = filteredQuestions.find((entry) => entry.id === selectedId);
    Array.from(elements.caseList.querySelectorAll('.case-item')).forEach((node) => {
        node.classList.toggle('active', node.dataset.id === selectedId);
    });
    if (!item) {
        elements.questionCard.hidden = true;
        elements.doneCard.hidden = false;
        elements.emptyCopy.textContent = 'この条件に合うケースはありません。';
        elements.progress.textContent = '0 / 0';
        return;
    }
    const index = filteredQuestions.findIndex((entry) => entry.id === item.id);
    elements.progress.textContent = `${index + 1} / ${filteredQuestions.length}`;
    elements.questionCard.hidden = false;
    elements.doneCard.hidden = true;
    elements.questionTopic.textContent = item.topic || `候補 ${index + 1}`;
    elements.chunks.textContent = item.chunks || '記載なし';
    elements.chunkBlock.textContent = item.chunkBlock || '記載なし';
    elements.currentKb.textContent = item.currentKb || '記載なし';
    elements.risk.textContent = item.risk || '記載なし';
    elements.missing.textContent = item.missing || '記載なし';
    elements.verificationNeeded.textContent = item.verificationNeeded || '記載なし';

    const hasSuggestionContent = Boolean(
        item.caseSummary ||
        item.recommendedAction ||
        (Array.isArray(item.secondaryActions) && item.secondaryActions.length) ||
        (Array.isArray(item.kbEdits) && item.kbEdits.length) ||
        (Array.isArray(item.operatorQuestions) && item.operatorQuestions.length) ||
        (Array.isArray(item.openIssues) && item.openIssues.length) ||
        item.suggestedDecision ||
        item.suggestedReason ||
        item.suggestedMissing ||
        item.suggestedVerificationNeeded
    );
    const reconsiderationStatus = String(item.reconsiderationStatus || '');
    const hasSuggestionStatus = Boolean(
        !hasSuggestionContent &&
        normalizeDecision(item.adminDecision) === '方針検討' &&
        (reconsiderationStatus || item.suggestedNote)
    );

    elements.suggestionCard.hidden = !hasSuggestionContent;
    elements.suggestionStatusCard.hidden = !hasSuggestionStatus;
    elements.proposalMeta.textContent = formatProposalMeta(item);
    elements.caseSummary.textContent = item.caseSummary || '記載なし';
    elements.recommendedAction.textContent = item.recommendedAction || '記載なし';
    elements.secondaryActions.textContent = joinLines(item.secondaryActions) || '記載なし';
    elements.kbEdits.textContent = joinLines(item.kbEdits) || '記載なし';
    elements.operatorQuestions.textContent = joinLines(item.operatorQuestions) || '記載なし';
    elements.openIssues.textContent = joinLines(item.openIssues) || '記載なし';
    elements.suggestedDecision.textContent = item.suggestedDecision || '記載なし';
    elements.suggestedReason.textContent = item.suggestedReason || '記載なし';
    elements.suggestedMissing.textContent = item.suggestedMissing || '記載なし';
    elements.suggestedVerificationNeeded.textContent = item.suggestedVerificationNeeded || '記載なし';
    elements.suggestedNote.textContent = item.suggestedNote || '記載なし';

    const statusLabel = reconsiderationStatus === 'queued'
        ? '再提案待ち'
        : reconsiderationStatus === 'running'
            ? '再提案を実行中'
            : reconsiderationStatus === 'error'
                ? '再提案に失敗'
                : reconsiderationStatus === 'suggested'
                    ? '再提案あり'
                    : '状態不明';
    elements.suggestionStatus.textContent = statusLabel;
    elements.suggestionStatusNote.textContent = item.suggestedNote || '再提案本文はまだありません。';
    elements.decisionSelect.value = normalizeDecision(item.adminDecision);
    elements.noteInput.value = item.adminNote || '';

    if (!normalizeDecision(item.adminDecision)) {
        setStatus('未判断です。');
    } else if (normalizeDecision(item.adminDecision) === '方針検討') {
        setStatus(hasSuggestionContent
            ? '方針検討中です。Codex の提案を見ながら判断を更新できます。'
            : '方針検討中です。再提案待ちか、あなたの追加メモ待ちです。');
    } else {
        setStatus(`現在の判断: ${normalizeDecision(item.adminDecision)}`);
    }
}

function renderSummary(payload) {
    const counts = payload && payload.counts ? payload.counts : {
        total: allQuestions.length,
        new: allQuestions.filter((item) => getItemBucket(item) === 'new').length,
        policy: allQuestions.filter((item) => getItemBucket(item) === 'policy').length,
        resolved: allQuestions.filter((item) => getItemBucket(item) === 'resolved').length,
    };
    elements.countTotal.textContent = String(counts.total || 0);
    elements.countNew.textContent = String(counts.new || 0);
    elements.countPolicy.textContent = String(counts.policy || 0);
    elements.countResolved.textContent = String(counts.resolved || 0);
    elements.summaryText.textContent = `新規 ${counts.new || 0} / 方針検討 ${counts.policy || 0} / 完了 ${counts.resolved || 0}`;
}

function findNextSelectableId(currentId) {
    if (!filteredQuestions.length) return '';
    const currentIndex = filteredQuestions.findIndex((item) => item.id === currentId);
    if (currentIndex === -1) return filteredQuestions[0].id;
    return filteredQuestions[currentIndex + 1]?.id || filteredQuestions[currentIndex - 1]?.id || '';
}

async function saveCurrent() {
    const item = filteredQuestions.find((entry) => entry.id === selectedId);
    if (!item) return;
    const adminDecision = elements.decisionSelect.value;
    if (!adminDecision) {
        setStatus('判断を選択してください。');
        return;
    }
    setBusy(true);
    try {
        await fetchJson(`${apiBase}/decision`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                id: item.id,
                adminDecision,
                adminNote: elements.noteInput.value.trim(),
            }),
        });
        const target = allQuestions.find((entry) => entry.id === item.id);
        if (target) {
            target.adminDecision = adminDecision;
            target.adminNote = elements.noteInput.value.trim();
            target.triagedAt = new Date().toISOString();
            target.reconsiderationStatus = adminDecision === '方針検討' ? 'queued' : '';
        }
        selectedId = findNextSelectableId(item.id);
        renderSummary({});
        renderCaseList();
    } catch (error) {
        setStatus(error.message || '保存に失敗しました。');
    } finally {
        setBusy(false);
    }
}

async function loadQuestions() {
    setBusy(true);
    try {
        const payload = await fetchJson(`${apiBase}/questions`);
        allQuestions = Array.isArray(payload.allQuestions)
            ? payload.allQuestions
            : [
                ...(Array.isArray(payload.questions) ? payload.questions : []),
                ...(Array.isArray(payload.resolvedQuestions) ? payload.resolvedQuestions : []),
            ];
        elements.pageTitle.textContent = payload.title || 'Admin Triage';
        renderSummary(payload);
        renderCaseList();
    } catch (error) {
        setStatus(error.message || '候補の読み込みに失敗しました。');
    } finally {
        setBusy(false);
    }
}

elements.saveNextBtn.addEventListener('click', () => {
    void saveCurrent();
});

elements.skipBtn.addEventListener('click', () => {
    selectedId = findNextSelectableId(selectedId);
    renderSelection();
});

elements.showResolvedBtn.addEventListener('click', () => {
    filterMode = filterMode === 'resolved' ? 'active' : 'resolved';
    renderCaseList();
});

elements.tabButtons.forEach((button) => {
    button.addEventListener('click', () => {
        filterMode = button.dataset.filter || 'active';
        renderCaseList();
    });
});

elements.finishBtn.addEventListener('click', () => {
    window.location.href = adminHomeUrl;
});

void loadQuestions();
