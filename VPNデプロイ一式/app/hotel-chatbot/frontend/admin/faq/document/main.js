const config = window.__ADMIN_FAQ_DOCUMENT__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    summaryText: document.getElementById('summary-text'),
    caseList: document.getElementById('case-list'),
    caseListMeta: document.getElementById('case-list-meta'),
    detailCard: document.getElementById('detail-card'),
    emptyCard: document.getElementById('empty-card'),
    proposalId: document.getElementById('proposal-id'),
    queryText: document.getElementById('query-text'),
    currentAnswer: document.getElementById('current-answer'),
    actualSelectedFaq: document.getElementById('actual-selected-faq'),
    targetFaqId: document.getElementById('target-faq-id'),
    targetResolution: document.getElementById('target-resolution'),
    conditionTopic: document.getElementById('condition-topic'),
    problemStatement: document.getElementById('problem-statement'),
    faqFamily: document.getElementById('faq-family'),
    considerLink: document.getElementById('consider-link'),
    applyLink: document.getElementById('apply-link'),
    refreshBtn: document.getElementById('refresh-btn'),
    statusText: document.getElementById('status-text'),
    tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
};

let proposals = [];
let filterMode = 'considering_issue';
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
    return list.filter((item) => item.status === mode);
}

function renderFaqFamily(list) {
    return (Array.isArray(list) ? list : [])
        .map((item) => `${item.faq_id}\nkeys: ${(item.query_topic_keys || []).join(', ') || '(none)'}\n${item.answer}`)
        .join('\n\n---\n\n') || '記載なし';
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
                <h3 class="case-item-title">${item.target_faq_id || item.proposal_id}</h3>
                <span class="case-badge">${item.status}</span>
            </div>
            <p class="case-item-meta">${item.current_query || ''}</p>
            <p class="case-item-meta">${item.condition_topic || item.topic_family || ''}</p>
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
    elements.targetFaqId.textContent = item.target_faq_id || '記載なし';
    elements.targetResolution.textContent = item.target_resolution || 'unknown';
    elements.conditionTopic.textContent = item.condition_topic || '記載なし';
    elements.problemStatement.textContent = item.problem_statement || '未記入';
    elements.faqFamily.textContent = renderFaqFamily(item.topicFamilyFaqs);
    elements.considerLink.href = `./considering_issue/?proposalId=${encodeURIComponent(item.proposal_id)}`;
    elements.applyLink.href = `./apply/?proposalId=${encodeURIComponent(item.proposal_id)}`;
}

async function load() {
    try {
        const payload = await fetchJson(`${apiBase}/proposals`);
        proposals = Array.isArray(payload.proposals) ? payload.proposals : [];
        elements.pageTitle.textContent = payload.title || 'FAQ document review';
        elements.summaryText.textContent = `considering ${proposals.filter((item) => item.status === 'considering_issue').length} / operator ${proposals.filter((item) => item.status === 'sent_to_operator').length} / apply ${proposals.filter((item) => item.status === 'operator_submitted').length}`;
        renderList();
        setStatus('最新状態を読み込みました。');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。');
    }
}

elements.refreshBtn.addEventListener('click', () => {
    void load();
});
elements.tabButtons.forEach((button) => {
    button.addEventListener('click', () => {
        filterMode = String(button.dataset.filter || 'considering_issue');
        renderList();
    });
});

void load();
