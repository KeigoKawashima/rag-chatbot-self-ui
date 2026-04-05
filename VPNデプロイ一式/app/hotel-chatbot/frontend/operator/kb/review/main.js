const config = window.__OPERATOR_REVIEW__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    questionCard: document.getElementById('question-card'),
    questionTopic: document.getElementById('question-topic'),
    questionBody: document.getElementById('question-body'),
    currentKb: document.getElementById('current-kb'),
    verificationNeeded: document.getElementById('verification-needed'),
    risk: document.getElementById('risk'),
    answerInput: document.getElementById('answer-input'),
    saveNextBtn: document.getElementById('save-next-btn'),
    skipBtn: document.getElementById('skip-btn'),
    finishBtn: document.getElementById('finish-btn'),
    doneCard: document.getElementById('done-card'),
    statusText: document.getElementById('status-text'),
};

let questions = [];
let currentIndex = 0;
const operatorTopUrl = String(config.topUrl || '/yado-chat/noel/gensen/operator/kb/');

function setStatus(text) {
    elements.statusText.textContent = text;
}

function setBusy(isBusy) {
    elements.saveNextBtn.disabled = isBusy;
    elements.skipBtn.disabled = isBusy;
    elements.finishBtn.disabled = isBusy;
    elements.answerInput.disabled = isBusy;
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = payload && payload.error ? payload.error : `Request failed: ${response.status}`;
        throw new Error(message);
    }
    return payload;
}

function renderDone() {
    elements.questionCard.hidden = true;
    elements.doneCard.hidden = false;
    elements.progress.textContent = `${questions.length} / ${questions.length}`;
    setStatus('現在、回答待ちの運営確認タスクはありません。');
}

function renderQuestion() {
    if (!questions.length || currentIndex >= questions.length) {
        renderDone();
        return;
    }
    const item = questions[currentIndex];
    elements.questionCard.hidden = false;
    elements.doneCard.hidden = true;
    elements.questionTopic.textContent = item.topic || `質問 ${currentIndex + 1}`;
    elements.questionBody.textContent = item.topic
        ? `${item.topic} について確認します。`
        : '確認事項にご回答ください。';
    elements.currentKb.textContent = item.currentKb || '記載なし';
    elements.verificationNeeded.textContent = item.verificationNeeded || item.missing || '確認事項なし';
    elements.risk.textContent = item.risk || '記載なし';
    elements.answerInput.value = item.answer || '';
    elements.answerInput.placeholder = item.placeholder || '分かる範囲で短くご回答ください';
    elements.progress.textContent = `${currentIndex + 1} / ${questions.length}`;
    setStatus(item.status === 'answered' ? '回答済みです。必要なら修正してください。' : '未回答です。');
    elements.answerInput.focus();
}

async function saveCurrent(status) {
    const item = questions[currentIndex];
    if (!item) return;
    setBusy(true);
    try {
        await fetchJson(`${apiBase}/answer`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                id: item.id,
                answer: elements.answerInput.value.trim(),
                status,
            }),
        });
        item.answer = elements.answerInput.value.trim();
        item.status = status;
        currentIndex += 1;
        renderQuestion();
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
        questions = Array.isArray(payload.questions) ? payload.questions : [];
        currentIndex = Number.isFinite(Number(payload.nextIndex)) ? Number(payload.nextIndex) : 0;
        elements.pageTitle.textContent = payload.title || '運営確認';
        renderQuestion();
        if (questions.length > 0) {
            setStatus('最新状態を読み込みました。');
        }
    } catch (error) {
        setStatus(error.message || '質問の読み込みに失敗しました。');
    } finally {
        setBusy(false);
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

void loadQuestions();
