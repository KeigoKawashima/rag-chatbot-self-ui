const config = window.__ADMIN_TRIAGE__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    progress: document.getElementById('progress'),
    questionCard: document.getElementById('question-card'),
    questionTopic: document.getElementById('question-topic'),
    chunks: document.getElementById('chunks'),
    currentKb: document.getElementById('current-kb'),
    risk: document.getElementById('risk'),
    missing: document.getElementById('missing'),
    verificationNeeded: document.getElementById('verification-needed'),
    decisionSelect: document.getElementById('decision-select'),
    noteInput: document.getElementById('note-input'),
    saveNextBtn: document.getElementById('save-next-btn'),
    finishBtn: document.getElementById('finish-btn'),
    doneCard: document.getElementById('done-card'),
    statusText: document.getElementById('status-text'),
};

let questions = [];
let currentIndex = 0;

function setStatus(text) {
    elements.statusText.textContent = text;
}

function setBusy(isBusy) {
    elements.saveNextBtn.disabled = isBusy;
    elements.finishBtn.disabled = isBusy;
    elements.decisionSelect.disabled = isBusy;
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

function renderDone() {
    elements.questionCard.hidden = true;
    elements.doneCard.hidden = false;
    elements.progress.textContent = `${questions.length} / ${questions.length}`;
    setStatus('仕分けが完了しました。');
}

function renderQuestion() {
    if (!questions.length || currentIndex >= questions.length) {
        renderDone();
        return;
    }
    const item = questions[currentIndex];
    elements.questionCard.hidden = false;
    elements.doneCard.hidden = true;
    elements.pageTitle.textContent = '粗い候補の一次仕分け';
    elements.questionTopic.textContent = item.topic || `候補 ${currentIndex + 1}`;
    elements.chunks.textContent = item.chunks || '記載なし';
    elements.currentKb.textContent = item.currentKb || '記載なし';
    elements.risk.textContent = item.risk || '記載なし';
    elements.missing.textContent = item.missing || '記載なし';
    elements.verificationNeeded.textContent = item.verificationNeeded || '記載なし';
    elements.decisionSelect.value = item.adminDecision || '';
    elements.noteInput.value = item.adminNote || '';
    elements.progress.textContent = `${currentIndex + 1} / ${questions.length}`;
    setStatus(item.adminDecision ? '保存済みです。必要なら修正してください。' : '未判断です。');
}

async function saveCurrent() {
    const item = questions[currentIndex];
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
        item.adminDecision = adminDecision;
        item.adminNote = elements.noteInput.value.trim();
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
        elements.pageTitle.textContent = payload.title || 'Admin Triage';
        renderQuestion();
    } catch (error) {
        setStatus(error.message || '候補の読み込みに失敗しました。');
    } finally {
        setBusy(false);
    }
}

elements.saveNextBtn.addEventListener('click', () => {
    void saveCurrent();
});

elements.finishBtn.addEventListener('click', () => {
    renderDone();
});

void loadQuestions();
