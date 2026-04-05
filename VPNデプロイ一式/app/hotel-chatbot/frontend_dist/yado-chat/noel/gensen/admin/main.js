const config = window.__ADMIN_HOME__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    triagePending: document.getElementById('triage-pending'),
    triageTotal: document.getElementById('triage-total'),
    triageLink: document.getElementById('triage-link'),
    reviewActionable: document.getElementById('review-actionable'),
    reviewTotal: document.getElementById('review-total'),
    reviewLink: document.getElementById('review-link'),
    applyActionable: document.getElementById('apply-actionable'),
    applyTotal: document.getElementById('apply-total'),
    applyLink: document.getElementById('apply-link'),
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
    elements.pageTitle.textContent = payload.title || '管理者メニュー';
    elements.triagePending.textContent = String(payload.triage && payload.triage.pending || 0);
    elements.triageTotal.textContent = `総件数 ${String(payload.triage && payload.triage.total || 0)}`;
    elements.reviewActionable.textContent = String(payload.review && payload.review.actionable || 0);
    elements.reviewTotal.textContent = `総件数 ${String(payload.review && payload.review.total || 0)}`;
    elements.triageLink.href = String(payload.links && payload.links.adminTriage || '../admin-triage/index.html');
    elements.reviewLink.href = String(payload.links && payload.links.adminReview || '../admin-review/index.html');
    elements.applyActionable.textContent = String(payload.apply && payload.apply.actionable || 0);
    elements.applyTotal.textContent = `総件数 ${String(payload.apply && payload.apply.total || 0)}`;
    elements.applyLink.href = String(payload.links && payload.links.adminApply || '../admin-apply/index.html');

    const batch = payload.batch || {};
    elements.batchStatus.textContent = batch
        ? `回答数 ${String(batch.answeredCount || 0)} / shouldTrigger=${batch.shouldTrigger ? 'yes' : 'no'} / reason=${String(batch.triggerReason || 'none')}`
        : '未取得';

    const notification = payload.notification || {};
    elements.notificationStatus.textContent = notification.notifiedAt
        ? `${notification.notifiedAt} / ${String(notification.chunkCount || 0)}件`
        : '未通知';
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
        if (payload.skipped) {
            setStatus('通知対象がありません。評価後に再度実行してください。');
        } else {
            setStatus('Slack に通知しました。必要ならこのボタンをもう一度押してください。');
        }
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
