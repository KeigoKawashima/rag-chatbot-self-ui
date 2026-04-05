const config = window.__ADMIN_KB_CONSIDERING__ || {};
const apiBase = String(config.apiBase || './api').replace(/\/$/, '');
const params = new URLSearchParams(window.location.search);
const chunkId = String(params.get('chunkId') || '');

const elements = {
    pageTitle: document.getElementById('page-title'),
    sessionText: document.getElementById('session-text'),
    statusBadge: document.getElementById('status-badge'),
    statusText: document.getElementById('status-text'),
    topicText: document.getElementById('topic-text'),
    sourceChunks: document.getElementById('source-chunks'),
    chunkBlock: document.getElementById('chunk-block'),
    currentKb: document.getElementById('current-kb'),
    verificationNeeded: document.getElementById('verification-needed'),
    missingText: document.getElementById('missing-text'),
    riskText: document.getElementById('risk-text'),
    draftInput: document.getElementById('draft-input'),
    askCodexBtn: document.getElementById('ask-codex-btn'),
    saveProblemBtn: document.getElementById('save-problem-btn'),
    sendApplyBtn: document.getElementById('send-apply-btn'),
    sendOperatorBtn: document.getElementById('send-operator-btn'),
    reviewLink: document.getElementById('review-link'),
    threadLog: document.getElementById('thread-log'),
    refreshBtn: document.getElementById('refresh-btn'),
    rejectBtn: document.getElementById('reject-btn'),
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
    elements.sendApplyBtn.disabled = disabled;
    elements.sendOperatorBtn.disabled = disabled;
    elements.refreshBtn.disabled = disabled;
    elements.rejectBtn.disabled = disabled;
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
    elements.threadLog.innerHTML = messages.map((message) => {
        const proposal = message && message.proposal && typeof message.proposal === 'object' ? message.proposal : null;
        const proposalHtml = proposal ? `
            <div class="proposal-box">
                ${proposal.scope ? `<p><strong>提案スコープ</strong><br>${escapeHtml(proposal.scope)}</p>` : ''}
                ${proposal.recommendation ? `<p><strong>推奨遷移</strong><br>${escapeHtml(proposal.recommendation)}</p>` : ''}
                ${proposal.problemStatementDraft ? `<p><strong>problem statement 草案</strong><br>${escapeHtml(proposal.problemStatementDraft)}</p>` : ''}
                ${proposal.operatorDraft ? `<p><strong>operator送信用草案</strong><br>${escapeHtml(proposal.operatorDraft)}</p>` : ''}
                ${proposal.recreateTaskDraft ? `<p><strong>新タスク草案</strong><br>${escapeHtml([
                    proposal.recreateTaskDraft.topic ? `topic: ${proposal.recreateTaskDraft.topic}` : '',
                    proposal.recreateTaskDraft.chunks ? `chunks: ${proposal.recreateTaskDraft.chunks}` : '',
                    proposal.recreateTaskDraft.currentKb ? `currentKb: ${proposal.recreateTaskDraft.currentKb}` : '',
                    proposal.recreateTaskDraft.missing ? `missing: ${proposal.recreateTaskDraft.missing}` : '',
                    proposal.recreateTaskDraft.verificationNeeded ? `verificationNeeded: ${proposal.recreateTaskDraft.verificationNeeded}` : '',
                    proposal.recreateTaskDraft.risk ? `risk: ${proposal.recreateTaskDraft.risk}` : '',
                ].filter(Boolean).join('\n'))}</p>` : ''}
                <div class="actions">
                    ${proposal.problemStatementDraft ? `<button class="secondary apply-problem-btn" type="button" data-draft="${escapeHtml(proposal.problemStatementDraft)}">problem statement として保存</button>` : ''}
                    ${proposal.problemStatementDraft && proposal.recommendation === 'send_to_apply' ? `<button class="secondary apply-apply-btn" type="button" data-draft="${escapeHtml(proposal.problemStatementDraft)}">この草案でapplyへ送る</button>` : ''}
                    ${proposal.operatorDraft ? `<button class="secondary apply-operator-btn" type="button" data-draft="${escapeHtml(proposal.operatorDraft)}">この草案で operator へ送る</button>` : ''}
                    ${proposal.recreateTaskDraft ? `<button class="secondary recreate-task-btn" type="button" data-draft='${escapeHtml(JSON.stringify(proposal.recreateTaskDraft))}' data-problem='${escapeHtml(proposal.problemStatementDraft || "")}'>この内容で新タスクを作り直す</button>` : ''}
                </div>
            </div>
        ` : '';
        return `
            <article class="message ${message.role}">
                <span class="message-role">${message.role === 'assistant' ? 'Codex' : '管理者'}</span>
                <div class="message-content">${renderSimpleMarkdown(message.content)}</div>
                ${proposalHtml}
            </article>
        `;
    }).join('');
    elements.threadLog.querySelectorAll('.apply-problem-btn').forEach((button) => {
        button.addEventListener('click', () => {
            void applyProblemDraft(button.dataset.draft || '');
        });
    });
    elements.threadLog.querySelectorAll('.apply-apply-btn').forEach((button) => {
        button.addEventListener('click', () => {
            void applyApplyDraft(button.dataset.draft || '');
        });
    });
    elements.threadLog.querySelectorAll('.apply-operator-btn').forEach((button) => {
        button.addEventListener('click', () => {
            void applyOperatorDraft(button.dataset.draft || '');
        });
    });
    elements.threadLog.querySelectorAll('.recreate-task-btn').forEach((button) => {
        button.addEventListener('click', () => {
            void recreateTask(button.dataset.draft || '', button.dataset.problem || '');
        });
    });
    elements.threadLog.scrollTop = elements.threadLog.scrollHeight;
    const last = messages[messages.length - 1] || {};
    if (last.role === 'assistant' && String(last.content || '').trim() === PENDING_TEXT) {
        setStatus('Codex が確認中です。返信待ちのため数秒後に自動更新します。', 'waiting');
        schedulePolling();
        return;
    }
    stopPolling();
}

function render(payload) {
    const item = payload.item || {};
    const record = payload.record || {};
    const session = payload.session || {};
    sessionId = String(payload.sessionId || session.sessionId || sessionId || '');
    elements.pageTitle.textContent = `継続検討: ${item.topic || item.chunkId || ''}`;
    elements.sessionText.textContent = sessionId ? `session: ${sessionId}` : '';
    elements.topicText.textContent = item.topic || '記載なし';
    elements.sourceChunks.textContent = item.sourceChunkIds || '記載なし';
    elements.chunkBlock.textContent = item.chunkBlock || '記載なし';
    elements.currentKb.textContent = item.currentKb || '記載なし';
    elements.verificationNeeded.textContent = item.verificationNeeded || '記載なし';
    elements.missingText.textContent = item.missing || '記載なし';
    elements.riskText.textContent = item.caseSummary || '記載なし';
    elements.draftInput.value = record.problem_statement || '';
    elements.reviewLink.href = `../?chunkId=${encodeURIComponent(chunkId)}`;
    renderMessages(session);
    if (sessionId) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('chunkId', chunkId);
        nextUrl.searchParams.set('sessionId', sessionId);
        window.history.replaceState({}, '', nextUrl.toString());
    }
}

async function load() {
    if (!chunkId) {
        setStatus('chunkId がありません。');
        return;
    }
    try {
        setBusy(true, '読み込み中...');
        const payload = await fetchJson(`${apiBase}/session?chunkId=${encodeURIComponent(chunkId)}${sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''}`);
        render(payload);
        setStatus('最新状態を読み込みました。', 'idle');
    } catch (error) {
        setStatus(error.message || '読み込みに失敗しました。', 'error');
    } finally {
        setBusy(false);
    }
}

async function sendMessage() {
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
                chunkId,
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
                chunkId,
                problemStatement,
            }),
        });
        elements.draftInput.value = problemStatement;
        setStatus(successMessage || (problemStatement ? '下書きを保存しました。会話ログには追加していません。' : '下書きを空欄で保存しました。会話ログには追加していません。'), 'success');
    } catch (error) {
        setStatus(error.message || '下書きの保存に失敗しました。', 'error');
        throw error;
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
                chunkId,
                problemStatement: draft,
            }),
        });
        await fetchJson(`${apiBase}/send_to_operator`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ chunkId }),
        });
        setStatus('この文面で operator へ送りました。review 一覧へ戻ります。', 'success');
        window.location.href = '../';
    } catch (error) {
        setStatus(error.message || 'operator 送信に失敗しました。', 'error');
        throw error;
    } finally {
        setBusy(false);
    }
}

async function sendToApply() {
    const draft = elements.draftInput.value.trim();
    if (!draft) {
        setStatus('apply に送る前に下書きを入力してください。', 'error');
        return;
    }
    try {
        setBusy(true, 'apply へ送っています...');
        await fetchJson(`${apiBase}/problem_statement`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                chunkId,
                problemStatement: draft,
            }),
        });
        await fetchJson(`${apiBase}/send_to_apply`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ chunkId }),
        });
        setStatus('この文面で apply へ送りました。review 一覧へ戻ります。', 'success');
        window.location.href = '../';
    } catch (error) {
        setStatus(error.message || 'apply 送信に失敗しました。', 'error');
        throw error;
    } finally {
        setBusy(false);
    }
}

async function applyProblemDraft(draft) {
    const nextDraft = String(draft || '').trim();
    if (!nextDraft) {
        setStatus('保存する草案がありません。', 'error');
        return;
    }
    elements.draftInput.value = nextDraft;
    await saveProblemStatement(nextDraft, '提案された下書きを保存しました。会話ログには追加していません。');
}

async function applyOperatorDraft(draft) {
    const nextDraft = String(draft || '').trim();
    if (!nextDraft) {
        setStatus('送信する草案がありません。', 'error');
        return;
    }
    elements.draftInput.value = nextDraft;
    await saveProblemStatement(nextDraft, 'operator送信用の下書きを保存しました。続けて operator へ送ります...');
    await sendToOperator();
}

async function applyApplyDraft(draft) {
    const nextDraft = String(draft || '').trim();
    if (!nextDraft) {
        setStatus('apply に送る草案がありません。', 'error');
        return;
    }
    elements.draftInput.value = nextDraft;
    await saveProblemStatement(nextDraft, 'apply送信用の下書きを保存しました。続けて apply へ送ります...');
    await sendToApply();
}

async function rejectItem() {
    try {
        setBusy(true, '却下して閉じています...');
        await fetchJson(`${apiBase}/reject`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ chunkId, note: elements.draftInput.value.trim() }),
        });
        setStatus('却下しました。');
        window.location.href = '../';
    } catch (error) {
        setStatus(error.message || '却下に失敗しました。');
    } finally {
        setBusy(false);
    }
}

async function recreateTask(draftJson, problemStatementDraft) {
    let recreateTaskDraft = null;
    try {
        recreateTaskDraft = JSON.parse(String(draftJson || '').trim());
    } catch (_) {
        recreateTaskDraft = null;
    }
    if (!recreateTaskDraft || typeof recreateTaskDraft !== 'object') {
        setStatus('新タスク草案を読み取れませんでした。', 'error');
        return;
    }
    try {
        setBusy(true, '旧タスクを閉じて新タスクを作り直しています...');
        const payload = await fetchJson(`${apiBase}/recreate`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                chunkId,
                recreateTaskDraft,
                problemStatement: String(problemStatementDraft || '').trim(),
                note: elements.draftInput.value.trim(),
            }),
        });
        setStatus('新タスクを作り直しました。新しい継続検討へ移動します。', 'success');
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('chunkId', payload.newChunkId);
        if (payload.sessionId) nextUrl.searchParams.set('sessionId', payload.sessionId);
        window.location.href = nextUrl.toString();
    } catch (error) {
        setStatus(error.message || '新タスク作り直しに失敗しました。', 'error');
    } finally {
        setBusy(false);
    }
}

elements.askCodexBtn.addEventListener('click', () => {
    void sendMessage();
});
elements.refreshBtn.addEventListener('click', () => {
    void load();
});
elements.saveProblemBtn.addEventListener('click', () => {
    void saveProblemStatement();
});
elements.sendApplyBtn.addEventListener('click', () => {
    void sendToApply();
});
elements.sendOperatorBtn.addEventListener('click', () => {
    void sendToOperator();
});
elements.rejectBtn.addEventListener('click', () => {
    void rejectItem();
});

void load();
