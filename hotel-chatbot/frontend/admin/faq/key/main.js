const config = window.__ADMIN_FAQ_KEY__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    summaryText: document.getElementById('summary-text'),
    caseList: document.getElementById('case-list'),
    caseListMeta: document.getElementById('case-list-meta'),
    detailCard: document.getElementById('detail-card'),
    emptyCard: document.getElementById('empty-card'),
    emptyCopy: document.getElementById('empty-copy'),
    proposalId: document.getElementById('proposal-id'),
    queryText: document.getElementById('query-text'),
    currentAnswer: document.getElementById('current-answer'),
    actualSelectedFaq: document.getElementById('actual-selected-faq'),
    targetFaq: document.getElementById('target-faq'),
    targetResolution: document.getElementById('target-resolution'),
    suggestedKey: document.getElementById('suggested-key'),
    mainTopic: document.getElementById('main-topic'),
    conditionTopic: document.getElementById('condition-topic'),
    whySameAnswer: document.getElementById('why-same-answer'),
    whyMissed: document.getElementById('why-missed'),
    evidenceQueries: document.getElementById('evidence-queries'),
    actionSelect: document.getElementById('action-select'),
    noteInput: document.getElementById('note-input'),
    confirmBtn: document.getElementById('confirm-btn'),
    refreshBtn: document.getElementById('refresh-btn'),
    statusText: document.getElementById('status-text'),
    tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
};

let proposals = [];
let filterMode = 'pending';
let filtered = [];
let selectedId = '';

function setStatus(text) {
    elements.statusText.textContent = text;
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    return payload;
}

function getFiltered(list, mode) {
    if (mode === 'all') return list;
    if (mode === 'approved') return list.filter((item) => item.status === 'approved');
    return list.filter((item) => item.status === 'pending');
}

function renderList() {
    filtered = getFiltered(proposals, filterMode);
    elements.tabButtons.forEach((button) => button.classList.toggle('active', button.dataset.filter === filterMode));
    if (!filtered.length) {
        elements.caseList.innerHTML = '';
        elements.caseListMeta.textContent = '0件';
        elements.detailCard.hidden = true;
        elements.emptyCard.hidden = false;
        elements.progress.textContent = '0 / 0';
        return;
    }
    if (!filtered.some((item) => item.proposal_id === selectedId)) {
        selectedId = filtered[0].proposal_id;
    }
    elements.caseListMeta.textContent = `${filtered.length}件`;
    elements.caseList.innerHTML = filtered.map((item) => `
        <article class="case-item${item.proposal_id === selectedId ? ' active' : ''}" data-id="${item.proposal_id}">
            <div class="case-item-header">
                <h3 class="case-item-title">${item.suggested_key || item.proposal_id}</h3>
                <span class="case-badge">${item.status}</span>
            </div>
            <p class="case-item-meta">${item.current_query || ''}</p>
            <p class="case-item-meta">${item.target_faq_id || ''}</p>
        </article>
    `).join('');
    Array.from(elements.caseList.querySelectorAll('.case-item')).forEach((node) => {
        node.addEventListener('click', () => {
            selectedId = String(node.dataset.id || '');
            renderSelection();
        });
    });
    renderSelection();
}

function renderSelection() {
    const item = filtered.find((entry) => entry.proposal_id === selectedId);
    Array.from(elements.caseList.querySelectorAll('.case-item')).forEach((node) => {
        node.classList.toggle('active', String(node.dataset.id || '') === selectedId);
    });
    if (!item) {
        elements.detailCard.hidden = true;
        elements.emptyCard.hidden = false;
        elements.progress.textContent = '0 / 0';
        return;
    }
    const index = filtered.findIndex((entry) => entry.proposal_id === selectedId);
    elements.progress.textContent = `${index + 1} / ${filtered.length}`;
    elements.detailCard.hidden = false;
    elements.emptyCard.hidden = true;
    elements.proposalId.textContent = item.proposal_id;
    elements.queryText.textContent = item.current_query || '';
    elements.currentAnswer.textContent = item.current_answer || '記載なし';
    elements.actualSelectedFaq.textContent = item.actual_selected_faq_id || 'selected_faq なし';
    elements.targetFaq.textContent = item.target_faq
        ? `${item.target_faq.faq_id}\nkeys: ${(item.target_faq.query_topic_keys || []).join(', ') || '(none)'}\n\n${item.target_faq.answer}`
        : (item.target_faq_id || '記載なし');
    elements.targetResolution.textContent = item.target_resolution || 'unknown';
    elements.suggestedKey.textContent = item.suggested_key || '記載なし';
    elements.mainTopic.textContent = item.main_topic || '記載なし';
    elements.conditionTopic.textContent = item.condition_topic || '記載なし';
    elements.whySameAnswer.textContent = item.why_same_answer || '記載なし';
    elements.whyMissed.textContent = item.why_missed || '記載なし';
    elements.evidenceQueries.textContent = (item.evidence_queries || []).join('\n') || '記載なし';
    elements.actionSelect.value = '';
    elements.noteInput.value = item.note || '';
}

async function load() {
    try {
        const payload = await fetchJson(`${apiBase}/proposals`);
        proposals = Array.isArray(payload.proposals) ? payload.proposals : [];
        elements.pageTitle.textContent = payload.title || 'FAQ key review';
        elements.summaryText.textContent = `pending ${proposals.filter((item) => item.status === 'pending').length} / approved ${proposals.filter((item) => item.status === 'approved').length}`;
        renderList();
        setStatus('最新状態を読み込みました。');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。');
    }
}

async function submit() {
    const action = String(elements.actionSelect.value || '').trim();
    if (!action) {
        setStatus('処理を選択してください。');
        return;
    }
    try {
        await fetchJson(`${apiBase}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                proposalId: selectedId,
                action,
                note: elements.noteInput.value.trim(),
            }),
        });
        await load();
        setStatus(`${action} を保存しました。`);
    } catch (error) {
        setStatus(error.message || '保存に失敗しました。');
    }
}

elements.confirmBtn.addEventListener('click', () => {
    void submit();
});
elements.refreshBtn.addEventListener('click', () => {
    void load();
});
elements.tabButtons.forEach((button) => {
    button.addEventListener('click', () => {
        filterMode = String(button.dataset.filter || 'pending');
        renderList();
    });
});

void load();
