const config = window.__ADMIN_HOME__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    kbLink: document.getElementById('kb-link'),
    kbBody: document.getElementById('kb-body'),
    faqLink: document.getElementById('faq-link'),
    faqBody: document.getElementById('faq-body'),
    batchStatus: document.getElementById('batch-status'),
    notificationStatus: document.getElementById('notification-status'),
    notifyBtn: document.getElementById('notify-btn'),
    refreshBtn: document.getElementById('refresh-btn'),
    statusText: document.getElementById('status-text'),
};

function setStatus(text) {
    elements.statusText.textContent = text;
}

function setBusy(isBusy) {
    elements.notifyBtn.disabled = isBusy;
    elements.refreshBtn.disabled = isBusy;
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    }
    return payload;
}

function renderSummary(payload) {
    elements.pageTitle.textContent = payload.title || '管理者コンソール';
    elements.kbLink.href = './kb/';
    elements.faqLink.href = './faq/';
    elements.kbBody.textContent = `triage ${String(payload.triage && payload.triage.pending || 0)} / review ${String(payload.review && payload.review.actionable || 0)} / apply ${String(payload.apply && payload.apply.actionable || 0)} / operator ${String(payload.operator && payload.operator.kbPending || 0)}`;
    const faq = payload.faq || {};
    elements.faqBody.textContent = `triage ${String(faq.triage && faq.triage.total || faq.total || 0)} / key ${String(faq.key && faq.key.pending || 0)} / document ${String(faq.document && faq.document.considering || 0)} / operator ${String(payload.operator && payload.operator.faqPending || faq.document && faq.document.operatorPending || 0)}`;

    const batch = payload.batch || {};
    elements.batchStatus.textContent = `回答数 ${String(batch.answeredCount || 0)} / shouldTrigger=${batch.shouldTrigger ? 'yes' : 'no'} / reason=${String(batch.triggerReason || 'none')}`;

    const notification = payload.notification || {};
    elements.notificationStatus.textContent = notification.notifiedAt
        ? `最後の通知 ${notification.notifiedAt} / ${String(notification.chunkCount || 0)}件`
        : '最後の通知 未通知';
}

async function loadSummary() {
    setBusy(true);
    try {
        const payload = await fetchJson(`${apiBase}/summary`);
        renderSummary(payload);
        setStatus('最新状態を読み込みました。');
    } catch (error) {
        setStatus(error.message || '状態の読み込みに失敗しました。');
    } finally {
        setBusy(false);
    }
}

async function notifySlack() {
    setBusy(true);
    try {
        const payload = await fetchJson(`${apiBase}/notify`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
        });
        setStatus(payload.skipped ? '通知対象がありません。' : 'Slack に通知しました。');
        await loadSummary();
    } catch (error) {
        setStatus(error.message || '通知に失敗しました。');
        setBusy(false);
    }
}

elements.refreshBtn.addEventListener('click', () => {
    void loadSummary();
});

elements.notifyBtn.addEventListener('click', () => {
    void notifySlack();
});

void loadSummary();
