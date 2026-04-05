const config = window.__OPERATOR_FAQ__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    questionCard: document.getElementById('question-card'),
    questionTopic: document.getElementById('question-topic'),
    questionBody: document.getElementById('question-body'),
    currentAnswer: document.getElementById('current-answer'),
    conditionTopic: document.getElementById('condition-topic'),
    faqFamily: document.getElementById('faq-family'),
    answerInput: document.getElementById('answer-input'),
    saveNextBtn: document.getElementById('save-next-btn'),
    skipBtn: document.getElementById('skip-btn'),
    finishBtn: document.getElementById('finish-btn'),
    doneCard: document.getElementById('done-card'),
    statusText: document.getElementById('status-text'),
};

let proposals = [];
let currentIndex = 0;
const operatorTopUrl = '/yado-chat/noel/gensen/operator/faq/';

function setStatus(text) {
    elements.statusText.textContent = text;
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    return payload;
}

function renderFaqFamily(list) {
    return (Array.isArray(list) ? list : []).map((item) => `${item.faq_id}\n${item.answer}`).join('\n\n---\n\n') || '記載なし';
}

function renderDone() {
    elements.questionCard.hidden = true;
    elements.doneCard.hidden = false;
    elements.progress.textContent = `${proposals.length} / ${proposals.length}`;
}

function renderCurrent() {
    if (!proposals.length || currentIndex >= proposals.length) {
        renderDone();
        return;
    }
    const item = proposals[currentIndex];
    elements.questionCard.hidden = false;
    elements.doneCard.hidden = true;
    elements.questionTopic.textContent = item.target_faq_id || item.proposal_id;
    elements.questionBody.textContent = item.current_query || '';
    elements.currentAnswer.textContent = item.current_answer || '記載なし';
    elements.conditionTopic.textContent = item.condition_topic || '記載なし';
    elements.faqFamily.textContent = renderFaqFamily(item.topicFamilyFaqs);
    elements.answerInput.value = item.operator_draft_answer || '';
    elements.progress.textContent = `${currentIndex + 1} / ${proposals.length}`;
}

async function saveCurrent(status) {
    const item = proposals[currentIndex];
    if (!item) return;
    if (status === 'answered' && !elements.answerInput.value.trim()) {
        setStatus('文面を入力してください。');
        return;
    }
    try {
        if (status === 'answered') {
            await fetchJson(`${apiBase}/proposal`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    proposalId: item.proposal_id,
                    draftText: elements.answerInput.value.trim(),
                }),
            });
        }
        currentIndex += 1;
        renderCurrent();
        setStatus(status === 'answered' ? '文面案を保存しました。' : 'スキップしました。');
    } catch (error) {
        setStatus(error.message || '保存に失敗しました。');
    }
}

async function load() {
    try {
        const payload = await fetchJson(`${apiBase}/proposals`);
        proposals = Array.isArray(payload.proposals) ? payload.proposals : [];
        currentIndex = 0;
        elements.pageTitle.textContent = payload.title || 'FAQ 文面提案';
        renderCurrent();
        setStatus('最新状態を読み込みました。');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。');
    }
}

elements.saveNextBtn.addEventListener('click', () => {
    void saveCurrent('answered');
});
elements.skipBtn.addEventListener('click', () => {
    void saveCurrent('skipped');
});
elements.finishBtn.addEventListener('click', () => {
    window.location.href = operatorTopUrl;
});

void load();
