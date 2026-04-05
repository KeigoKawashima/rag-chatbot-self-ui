const config = window.__ADMIN_FAQ_TRIAGE__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    summaryText: document.getElementById('summary-text'),
    caseListMeta: document.getElementById('case-list-meta'),
    caseList: document.getElementById('case-list'),
    detailCard: document.getElementById('detail-card'),
    emptyCard: document.getElementById('empty-card'),
    emptyCopy: document.getElementById('empty-copy'),
    proposalId: document.getElementById('proposal-id'),
    queryText: document.getElementById('query-text'),
    currentAnswer: document.getElementById('current-answer'),
    suspectedClass: document.getElementById('suspected-class'),
    recommendedLane: document.getElementById('recommended-lane'),
    recommendedAction: document.getElementById('recommended-action'),
    targetFaqId: document.getElementById('target-faq-id'),
    targetResolution: document.getElementById('target-resolution'),
    conditionTopic: document.getElementById('condition-topic'),
    whyText: document.getElementById('why-text'),
    statusDetail: document.getElementById('status-text-detail'),
    openLaneLink: document.getElementById('open-lane-link'),
    statusText: document.getElementById('status-text'),
    tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
};

let proposals = [];
let filterMode = 'all';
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

function applyFilter(items, mode) {
    if (mode === 'faq_key') return items.filter((item) => item.recommended_lane === 'faq_key');
    if (mode === 'faq_document') return items.filter((item) => item.recommended_lane === 'faq_document');
    return items;
}

function renderSelection() {
    const item = filtered.find((entry) => String(entry.proposal_id || '') === selectedId);
    Array.from(elements.caseList.querySelectorAll('.case-item')).forEach((node) => {
        node.classList.toggle('active', String(node.dataset.id || '') === selectedId);
    });
    if (!item) {
        elements.detailCard.hidden = true;
        elements.emptyCard.hidden = false;
        elements.progress.textContent = `0 / ${filtered.length || 0}`;
        return;
    }
    const index = filtered.findIndex((entry) => String(entry.proposal_id || '') === selectedId);
    elements.progress.textContent = `${index + 1} / ${filtered.length}`;
    elements.detailCard.hidden = false;
    elements.emptyCard.hidden = true;
    elements.proposalId.textContent = item.proposal_id || '';
    elements.queryText.textContent = item.current_query || '';
    elements.currentAnswer.textContent = item.current_answer || '記載なし';
    elements.suspectedClass.textContent = item.suspected_class || '記載なし';
    elements.recommendedLane.textContent = item.recommended_lane || '記載なし';
    elements.recommendedAction.textContent = item.recommended_action || '記載なし';
    elements.targetFaqId.textContent = item.target_faq_id || '記載なし';
    elements.targetResolution.textContent = item.target_resolution || '記載なし';
    elements.conditionTopic.textContent = item.condition_topic || '記載なし';
    elements.whyText.textContent = item.why || '記載なし';
    elements.statusDetail.textContent = item.status || 'unknown';
    elements.openLaneLink.href = item.recommended_lane === 'faq_key'
        ? `../key/?proposalId=${encodeURIComponent(item.proposal_id || '')}`
        : `../document/?proposalId=${encodeURIComponent(item.proposal_id || '')}`;
}

function renderList() {
    filtered = applyFilter(proposals, filterMode);
    elements.tabButtons.forEach((button) => {
        button.classList.toggle('active', button.dataset.filter === filterMode);
    });
    elements.caseListMeta.textContent = `${filtered.length}件`;
    if (!filtered.length) {
        elements.caseList.innerHTML = '';
        elements.progress.textContent = '0 / 0';
        elements.detailCard.hidden = true;
        elements.emptyCard.hidden = false;
        elements.emptyCopy.textContent = 'この条件に合う FAQ triage 案件はありません。';
        return;
    }
    if (!filtered.some((item) => String(item.proposal_id || '') === selectedId)) {
        selectedId = String(filtered[0].proposal_id || '');
    }
    elements.caseList.innerHTML = filtered.map((item) => `
        <article class="case-item${String(item.proposal_id || '') === selectedId ? ' active' : ''}" data-id="${String(item.proposal_id || '').replaceAll('"', '&quot;')}">
            <div class="case-item-header">
                <h3 class="case-item-title">${item.proposal_id || ''}</h3>
                <span class="case-badge">${item.recommended_lane === 'faq_key' ? 'key' : 'document'}</span>
            </div>
            <p class="case-item-meta">${item.current_query || ''}</p>
            <p class="case-item-meta">${item.suspected_class || ''} / ${item.recommended_action || ''}</p>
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

async function load() {
    try {
        const payload = await fetchJson(`${apiBase}/proposals`);
        proposals = Array.isArray(payload.proposals) ? payload.proposals : [];
        elements.pageTitle.textContent = payload.title || 'FAQ triage';
        elements.summaryText.textContent = `仮判定 ${proposals.length}件`;
        renderList();
        setStatus('最新状態を読み込みました。');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。');
    }
}

elements.tabButtons.forEach((button) => {
    button.addEventListener('click', () => {
        filterMode = String(button.dataset.filter || 'all');
        renderList();
    });
});

void load();
