const config = window.__ADMIN_FAQ_CONSIDERING__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');
const params = new URLSearchParams(window.location.search);
const proposalId = String(params.get('proposalId') || '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    sessionText: document.getElementById('session-text'),
    statusBadge: document.getElementById('status-badge'),
    statusText: document.getElementById('status-text'),
    currentQuery: document.getElementById('current-query'),
    currentAnswer: document.getElementById('current-answer'),
    targetFaqId: document.getElementById('target-faq-id'),
    conditionTopic: document.getElementById('condition-topic'),
    faqFamily: document.getElementById('faq-family'),
    draftInput: document.getElementById('draft-input'),
    askCodexBtn: document.getElementById('ask-codex-btn'),
    saveProblemBtn: document.getElementById('save-problem-btn'),
    sendOperatorBtn: document.getElementById('send-operator-btn'),
    applyLink: document.getElementById('apply-link'),
    threadLog: document.getElementById('thread-log'),
    refreshBtn: document.getElementById('refresh-btn'),
};

let sessionId = String(params.get('sessionId') || '');
let busyCount = 0;
let pollTimer = null;
const PENDING_TEXT = 'Codex が確認中です。数十秒かかる場合があります。';

function escapeHtml(value) {
    return String(value || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function renderSimpleMarkdown(value) {
    const lines = String(value || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let paragraph = [];
    let list = [];

    const flushParagraph = () => {
        if (!paragraph.length) return;
        blocks.push(`<p>${paragraph.map((line) => escapeHtml(line)).join('<br>')}</p>`);
        paragraph = [];
    };
    const flushList = () => {
        if (!list.length) return;
        blocks.push(`<ul>${list.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`);
        list = [];
    };

    for (const rawLine of lines) {
        const line = String(rawLine || '');
        const bullet = line.match(/^\s*-\s+(.*)$/);
        if (bullet) {
            flushParagraph();
            list.push(bullet[1]);
            continue;
        }
        if (!line.trim()) {
            flushParagraph();
            flushList();
            continue;
        }
        flushList();
        paragraph.push(line);
    }
    flushParagraph();
    flushList();
    return blocks.join('') || `<p>${escapeHtml(String(value || ''))}</p>`;
}

function setStatus(text, kind = 'idle') {
    elements.statusText.textContent = text;
    elements.statusBadge.className = `op-badge ${kind}`;
    elements.statusBadge.textContent = kind === 'loading'
        ? '処理中'
        : kind === 'waiting'
            ? 'Codex待機'
            : kind === 'success'
                ? '完了'
                : kind === 'error'
                    ? '失敗'
                    : '待機中';
}

function setBusy(isBusy, text) {
    busyCount = Math.max(0, busyCount + (isBusy ? 1 : -1));
    const disabled = busyCount > 0;
    elements.askCodexBtn.disabled = disabled;
    elements.saveProblemBtn.disabled = disabled;
    elements.sendOperatorBtn.disabled = disabled;
    elements.refreshBtn.disabled = disabled;
    elements.draftInput.disabled = disabled;
    if (text) setStatus(text, isBusy ? 'loading' : 'idle');
}

function stopPolling() {
    if (pollTimer) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
    }
}

function schedulePolling() {
    stopPolling();
    pollTimer = window.setTimeout(() => {
        void load();
    }, 3000);
}

async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload && payload.error ? payload.error : `Request failed: ${response.status}`);
    return payload;
}

function renderMessages(session) {
    const messages = Array.isArray(session && session.messages) ? session.messages : [];
    if (!messages.length) {
        elements.threadLog.innerHTML = '<p class="helper-text">まだ会話はありません。</p>';
        stopPolling();
        return;
    }
    elements.threadLog.innerHTML = messages.map((message) => `
        <article class="message ${message.role}">
            <span class="message-role">${message.role === 'assistant' ? 'Codex' : '管理者'}</span>
            <div class="message-content">${renderSimpleMarkdown(message.content)}</div>
        </article>
    `).join('');
    elements.threadLog.scrollTop = elements.threadLog.scrollHeight;
    const last = messages[messages.length - 1] || {};
    if (last.role === 'assistant' && String(last.content || '').trim() === PENDING_TEXT) {
        setStatus('Codex が確認中です。返信待ちのため数秒後に自動更新します。', 'waiting');
        schedulePolling();
        return;
    }
    stopPolling();
}

function renderFaqFamily(faqs) {
    return (Array.isArray(faqs) ? faqs : []).map((item) => `${item.faq_id}\n${item.answer}`).join('\n\n---\n\n') || '記載なし';
}

function render(payload) {
    const proposal = payload.proposal || {};
    const session = payload.session || {};
    sessionId = String(payload.sessionId || session.sessionId || sessionId || '');
    elements.pageTitle.textContent = `問題検討: ${proposal.target_faq_id || proposal.proposal_id || ''}`;
    elements.sessionText.textContent = sessionId ? `session: ${sessionId}` : '';
    elements.currentQuery.textContent = proposal.current_query || '記載なし';
    elements.currentAnswer.textContent = proposal.current_answer || '記載なし';
    elements.targetFaqId.textContent = proposal.target_faq_id || '記載なし';
    elements.conditionTopic.textContent = proposal.condition_topic || '記載なし';
    elements.faqFamily.textContent = renderFaqFamily(proposal.topicFamilyFaqs);
    elements.draftInput.value = proposal.problem_statement || '';
    elements.applyLink.href = `../apply/?proposalId=${encodeURIComponent(proposalId)}`;
    renderMessages(session);
    if (sessionId) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('proposalId', proposalId);
        nextUrl.searchParams.set('sessionId', sessionId);
        window.history.replaceState({}, '', nextUrl.toString());
    }
}

async function load() {
    if (!proposalId) {
        setStatus('proposalId がありません。', 'error');
        return;
    }
    try {
        setBusy(true, '読み込み中...');
        const payload = await fetchJson(`${apiBase}/session?proposalId=${encodeURIComponent(proposalId)}${sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''}`);
        render(payload);
        setStatus('最新状態を読み込みました。', 'idle');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。', 'error');
    } finally {
        setBusy(false);
    }
}

async function askCodex() {
    const message = elements.draftInput.value.trim();
    if (!message) {
        setStatus('Codex に相談したい内容を入力してください。', 'idle');
        return;
    }
    try {
        setBusy(true, 'Codex に相談しています...');
        const payload = await fetchJson(`${apiBase}/message`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                proposalId,
                sessionId,
                message,
            }),
        });
        render(payload);
        const messages = Array.isArray(payload.session && payload.session.messages) ? payload.session.messages : [];
        const last = messages[messages.length - 1] || {};
        if (last.role === 'assistant' && String(last.content || '').trim() === PENDING_TEXT) {
            setStatus('相談内容は送信済みです。Codex の返信待ちです。', 'waiting');
        } else {
            setStatus('Codex からの応答まで反映しました。必要ならこの下書きを保存または operator 送信してください。', 'success');
        }
    } catch (error) {
        setStatus(error.message || 'Codex 相談の送信に失敗しました。', 'error');
    } finally {
        setBusy(false);
    }
}

async function saveProblemStatement(problemStatement = elements.draftInput.value.trim(), successMessage) {
    try {
        setBusy(true, '下書きを保存しています...');
        await fetchJson(`${apiBase}/problem_statement`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                proposalId,
                problemStatement,
            }),
        });
        elements.draftInput.value = problemStatement;
        setStatus(successMessage || (problemStatement ? '下書きを保存しました。会話ログには追加していません。' : '下書きを空欄で保存しました。会話ログには追加していません。'), 'success');
    } catch (error) {
        setStatus(error.message || '下書きの保存に失敗しました。', 'error');
    } finally {
        setBusy(false);
    }
}

async function sendToOperator() {
    const draft = elements.draftInput.value.trim();
    if (!draft) {
        setStatus('operator に送る前に下書きを入力してください。', 'error');
        return;
    }
    try {
        setBusy(true, 'operator へ送っています...');
        await fetchJson(`${apiBase}/problem_statement`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                proposalId,
                problemStatement: draft,
            }),
        });
        await fetchJson(`${apiBase}/send_to_operator`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                proposalId,
            }),
        });
        setStatus('この文面で operator へ送りました。', 'success');
    } catch (error) {
        setStatus(error.message || 'operator 送信に失敗しました。', 'error');
    } finally {
        setBusy(false);
    }
}

elements.askCodexBtn.addEventListener('click', () => {
    void askCodex();
});
elements.refreshBtn.addEventListener('click', () => {
    void load();
});
elements.saveProblemBtn.addEventListener('click', () => {
    void saveProblemStatement();
});
elements.sendOperatorBtn.addEventListener('click', () => {
    void sendToOperator();
});

void load();
