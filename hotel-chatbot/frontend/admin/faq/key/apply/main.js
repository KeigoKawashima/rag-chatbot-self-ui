const config = window.__ADMIN_FAQ_KEY_APPLY__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    caseList: document.getElementById('case-list'),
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

async function applyProposal(id) {
    try {
        await fetchJson(`${apiBase}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ proposalId: id, action: '反映' }),
        });
        await load();
        setStatus('反映しました。');
    } catch (error) {
        setStatus(error.message || '反映に失敗しました。');
    }
}

function render(payload) {
    const proposals = Array.isArray(payload.proposals) ? payload.proposals : [];
    elements.pageTitle.textContent = payload.title || 'FAQ key apply';
    if (!proposals.length) {
        elements.caseList.innerHTML = '<p class="helper-text">反映待ちはありません。</p>';
        return;
    }
    elements.caseList.innerHTML = proposals.map((item) => `
        <article class="faq-block">
            <h3>${item.target_faq_id || item.proposal_id}</h3>
            <p class="muted-block">${item.current_query || ''}</p>
            <p class="muted-block">追加 key: ${item.suggested_key || ''}</p>
            <div class="actions">
                <button class="primary apply-btn" data-id="${item.proposal_id}" type="button">反映</button>
            </div>
        </article>
    `).join('');
    Array.from(elements.caseList.querySelectorAll('.apply-btn')).forEach((node) => {
        node.addEventListener('click', () => {
            void applyProposal(String(node.dataset.id || ''));
        });
    });
}

async function load() {
    try {
        const payload = await fetchJson(`${apiBase}/proposals`);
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
