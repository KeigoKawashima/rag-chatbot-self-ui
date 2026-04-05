const config = window.__ADMIN_FAQ_HOME__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    triageBody: document.getElementById('triage-body'),
    triageLink: document.getElementById('triage-link'),
    keyBody: document.getElementById('key-body'),
    documentBody: document.getElementById('document-body'),
    operatorBody: document.getElementById('operator-body'),
    keyLink: document.getElementById('key-link'),
    documentLink: document.getElementById('document-link'),
    operatorLink: document.getElementById('operator-link'),
    refreshBtn: document.getElementById('refresh-btn'),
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

function render(payload) {
    elements.pageTitle.textContent = payload.title || 'FAQ 管理';
    elements.triageBody.textContent = `仮判定 ${String(payload.triage && payload.triage.total || 0)}`;
    elements.keyBody.textContent = `要承認 ${String(payload.key && payload.key.pending || 0)} / apply 待ち ${String(payload.key && payload.key.applyPending || 0)}`;
    elements.documentBody.textContent = `considering ${String(payload.document && payload.document.considering || 0)} / apply 待ち ${String(payload.document && payload.document.applyPending || 0)}`;
    elements.operatorBody.textContent = `運営待ち ${String(payload.document && payload.document.operatorPending || 0)}`;
    elements.triageLink.href = String(payload.links && payload.links.faqTriage || './triage/');
    elements.keyLink.href = String(payload.links && payload.links.faqKey || './key/');
    elements.documentLink.href = String(payload.links && payload.links.faqDocument || './document/');
    elements.operatorLink.href = String(payload.links && payload.links.operatorFaq || '../../operator/faq/');
}

async function load() {
    try {
        const payload = await fetchJson(`${apiBase}/summary`);
        render(payload);
        setStatus('最新状態を読み込みました。');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。');
    }
}

elements.refreshBtn.addEventListener('click', () => {
    void load();
});

void load();
