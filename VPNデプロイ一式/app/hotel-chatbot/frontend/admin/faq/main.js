const config = window.__ADMIN_FAQ_HOME__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    triageTotal: document.getElementById('triage-total'),
    triageLink: document.getElementById('triage-link'),
    keyPending: document.getElementById('key-pending'),
    keyApply: document.getElementById('key-apply'),
    docConsidering: document.getElementById('doc-considering'),
    docApply: document.getElementById('doc-apply'),
    docOperator: document.getElementById('doc-operator'),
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
    elements.triageTotal.textContent = String(payload.triage && payload.triage.total || 0);
    elements.keyPending.textContent = String(payload.key && payload.key.pending || 0);
    elements.keyApply.textContent = `反映待ち ${String(payload.key && payload.key.applyPending || 0)}`;
    elements.docConsidering.textContent = String(payload.document && payload.document.considering || 0);
    elements.docApply.textContent = `apply 待ち ${String(payload.document && payload.document.applyPending || 0)}`;
    elements.docOperator.textContent = String(payload.document && payload.document.operatorPending || 0);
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
