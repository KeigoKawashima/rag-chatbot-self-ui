const config = window.__ADMIN_KB_HOME__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    triageLink: document.getElementById('triage-link'),
    triageBody: document.getElementById('triage-body'),
    reviewLink: document.getElementById('review-link'),
    reviewBody: document.getElementById('review-body'),
    applyLink: document.getElementById('apply-link'),
    applyBody: document.getElementById('apply-body'),
    operatorLink: document.getElementById('operator-link'),
    operatorBody: document.getElementById('operator-body'),
    statusText: document.getElementById('status-text'),
};

function setStatus(text) {
    elements.statusText.textContent = text;
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    return payload;
}

function renderSummary(payload) {
    elements.triageLink.href = String(payload.links && payload.links.adminTriage || './triage/');
    elements.reviewLink.href = String(payload.links && payload.links.adminReview || './review/');
    elements.applyLink.href = String(payload.links && payload.links.adminApply || './apply/');
    elements.operatorLink.href = String(payload.links && payload.links.operatorKbReview || '../../operator/kb/review/');
    elements.triageBody.textContent = `未仕分け ${String(payload.triage && payload.triage.pending || 0)} / 総件数 ${String(payload.triage && payload.triage.total || 0)}`;
    elements.reviewBody.textContent = `承認前 ${String(payload.review && payload.review.actionable || 0)} / 総件数 ${String(payload.review && payload.review.total || 0)}`;
    elements.applyBody.textContent = `反映前 ${String(payload.apply && payload.apply.actionable || 0)} / 総件数 ${String(payload.apply && payload.apply.total || 0)}`;
    elements.operatorBody.textContent = `確認待ち ${String(payload.operator && payload.operator.kbPending || 0)}`;
}

async function loadSummary() {
    try {
        const payload = await fetchJson(`${apiBase}/summary`);
        renderSummary(payload);
        setStatus('最新状態を読み込みました。');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。');
    }
}

void loadSummary();
