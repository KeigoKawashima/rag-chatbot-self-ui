const config = window.__ADMIN_FAQ_DOCUMENT_APPLY__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');
const params = new URLSearchParams(window.location.search);

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    statusText: document.getElementById('status-text'),
    caseList: document.getElementById('case-list'),
    caseListMeta: document.getElementById('case-list-meta'),
    detailCard: document.getElementById('detail-card'),
    emptyCard: document.getElementById('empty-card'),
    proposalId: document.getElementById('proposal-id'),
    queryText: document.getElementById('query-text'),
    currentAnswer: document.getElementById('current-answer'),
    faqFamily: document.getElementById('faq-family'),
    conditionTopic: document.getElementById('condition-topic'),
    answerInput: document.getElementById('answer-input'),
    keyList: document.getElementById('key-list'),
    derivedKeyList: document.getElementById('derived-key-list'),
    addKeyBtn: document.getElementById('add-key-btn'),
    addDerivedKeyBtn: document.getElementById('add-derived-key-btn'),
    noteInput: document.getElementById('note-input'),
    acceptBtn: document.getElementById('accept-btn'),
    holdBtn: document.getElementById('hold-btn'),
    returnBtn: document.getElementById('return-btn'),
    rejectBtn: document.getElementById('reject-btn'),
    refreshBtn: document.getElementById('refresh-btn'),
};

let proposals = [];
let selectedId = String(params.get('proposalId') || '');

function setStatus(text) {
    elements.statusText.textContent = text;
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    return payload;
}

function createKeyInput(value = '') {
    const wrapper = document.createElement('div');
    wrapper.className = 'key-row';
    const input = document.createElement('input');
    input.type = 'text';
    input.value = value;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'ghost';
    remove.textContent = '削除';
    remove.addEventListener('click', () => wrapper.remove());
    wrapper.append(input, remove);
    return wrapper;
}

function readKeyValues(container) {
    return Array.from(container.querySelectorAll('input'))
        .map((input) => String(input.value || '').trim())
        .filter(Boolean);
}

function renderFaqFamily(list) {
    return (Array.isArray(list) ? list : []).map((item) => `${item.faq_id}\n${item.answer}`).join('\n\n---\n\n') || '記載なし';
}

function renderList() {
    if (!proposals.length) {
        elements.caseList.innerHTML = '';
        elements.caseListMeta.textContent = '0件';
        elements.detailCard.hidden = true;
        elements.emptyCard.hidden = false;
        elements.progress.textContent = '0 / 0';
        return;
    }
    if (!proposals.some((item) => item.proposal_id === selectedId)) {
        selectedId = proposals[0].proposal_id;
    }
    elements.caseListMeta.textContent = `${proposals.length}件`;
    elements.caseList.innerHTML = proposals.map((item) => `
        <article class="case-item${item.proposal_id === selectedId ? ' active' : ''}" data-id="${item.proposal_id}">
            <div class="case-item-header">
                <h3 class="case-item-title">${item.target_faq_id || item.proposal_id}</h3>
                <span class="case-badge">${item.status}</span>
            </div>
            <p class="case-item-meta">${item.current_query || ''}</p>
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
    const item = proposals.find((entry) => entry.proposal_id === selectedId);
    Array.from(elements.caseList.querySelectorAll('.case-item')).forEach((node) => {
        node.classList.toggle('active', String(node.dataset.id || '') === selectedId);
    });
    if (!item) {
        elements.detailCard.hidden = true;
        elements.emptyCard.hidden = false;
        elements.progress.textContent = '0 / 0';
        return;
    }
    const index = proposals.findIndex((entry) => entry.proposal_id === selectedId);
    elements.progress.textContent = `${index + 1} / ${proposals.length}`;
    elements.detailCard.hidden = false;
    elements.emptyCard.hidden = true;
    elements.proposalId.textContent = item.proposal_id;
    elements.queryText.textContent = item.current_query || '';
    elements.currentAnswer.textContent = item.current_answer || '記載なし';
    elements.faqFamily.textContent = renderFaqFamily(item.topicFamilyFaqs);
    elements.conditionTopic.textContent = item.condition_topic || '記載なし';
    elements.answerInput.value = item.operator_draft_answer || '';
    elements.noteInput.value = item.admin_note || '';
    elements.keyList.innerHTML = '';
    elements.derivedKeyList.innerHTML = '';
    (item.query_topic_keys || []).forEach((value) => elements.keyList.appendChild(createKeyInput(value)));
    (item.derived_topic_keys || []).forEach((value) => elements.derivedKeyList.appendChild(createKeyInput(value)));
    if (!(item.query_topic_keys || []).length) {
        elements.keyList.appendChild(createKeyInput(''));
    }
}

async function load() {
    try {
        const payload = await fetchJson(`${apiBase}/proposals`);
        proposals = Array.isArray(payload.proposals) ? payload.proposals : [];
        elements.pageTitle.textContent = payload.title || 'document apply';
        renderList();
        setStatus('最新状態を読み込みました。');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。');
    }
}

async function submit(action) {
    try {
        await fetchJson(`${apiBase}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                proposalId: selectedId,
                action,
                note: elements.noteInput.value.trim(),
                answerText: elements.answerInput.value.trim(),
                queryTopicKeys: readKeyValues(elements.keyList),
                derivedTopicKeys: readKeyValues(elements.derivedKeyList),
            }),
        });
        await load();
        setStatus(`${action} を保存しました。`);
    } catch (error) {
        setStatus(error.message || '保存に失敗しました。');
    }
}

elements.addKeyBtn.addEventListener('click', () => {
    elements.keyList.appendChild(createKeyInput(''));
});
elements.addDerivedKeyBtn.addEventListener('click', () => {
    elements.derivedKeyList.appendChild(createKeyInput(''));
});
elements.acceptBtn.addEventListener('click', () => {
    void submit('受諾');
});
elements.holdBtn.addEventListener('click', () => {
    void submit('保留');
});
elements.returnBtn.addEventListener('click', () => {
    void submit('差し戻し');
});
elements.rejectBtn.addEventListener('click', () => {
    void submit('却下');
});
elements.refreshBtn.addEventListener('click', () => {
    void load();
});

void load();
