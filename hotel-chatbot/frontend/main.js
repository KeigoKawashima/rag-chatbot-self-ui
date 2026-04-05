
import { engine } from './logic/engine.js';
import { resolveIntentIdFromLabel } from './logic/fixedFaq.js';

const DEFAULT_WEB_CONFIG = {
    facilityId: 'HKN001GNSN',
    ragApiBase: '/yado-chat/noel/gensen',
    title: 'やどチャット',
    welcomeMessage:
        'こんにちは、Noël HAKONE GENSENのやどチャットです。\n眺望が美しい箱根の静かな高台で、天然温泉・バレルサウナ・BBQなどを楽しめる一棟貸し別荘を提供しております。\nご不明点、ご不安な点などなんでもご相談ください。',
    quickActions: [
        { intentId: 'check_time', label: 'チェックイン／チェックアウトの時間', text: 'チェックイン/アウト' },
        { intentId: 'early_checkin', label: 'アーリーチェックイン', text: 'アーリーチェックイン' },
        { intentId: 'amenities', label: 'アメニティ', text: 'アメニティ・設備' },
        { intentId: 'parking', label: '駐車場の台数', text: '駐車場について' },
    ],
};

function getFacilityWebConfig() {
    const raw = window.__FACILITY_WEB_CONFIG__ && typeof window.__FACILITY_WEB_CONFIG__ === 'object'
        ? window.__FACILITY_WEB_CONFIG__
        : {};
    return {
        ...DEFAULT_WEB_CONFIG,
        ...raw,
        quickActions: Array.isArray(raw.quickActions) && raw.quickActions.length > 0
            ? raw.quickActions
            : DEFAULT_WEB_CONFIG.quickActions,
    };
}

document.addEventListener('DOMContentLoaded', () => {
    const facilityWebConfig = getFacilityWebConfig();
    const chatLog = document.getElementById('chat-log');
    const userInput = document.getElementById('user-input');
    const sendBtn = document.getElementById('send-btn');
    const quickActionsGrid = document.getElementById('quick-actions-grid');
    const root = document.documentElement;
    const turnHistory = [];
    const isEmbedded = window.parent !== window;
    let stableViewportHeight = 0;

    root.dataset.embedded = isEmbedded ? '1' : '0';

    if (facilityWebConfig.title) {
        document.title = String(facilityWebConfig.title);
    }
    if (facilityWebConfig.ragApiBase) {
        window.__RAG_API_BASE__ = String(facilityWebConfig.ragApiBase);
    }

    const welcomeMessage = document.getElementById('welcome-message');
    if (welcomeMessage) {
        welcomeMessage.innerHTML = String(facilityWebConfig.welcomeMessage || '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .join('<br>');
    }

    if (quickActionsGrid) {
        quickActionsGrid.innerHTML = '';
        for (const action of facilityWebConfig.quickActions) {
            const button = document.createElement('button');
            button.className = 'action-card';
            button.dataset.label = String(action && action.label ? action.label : '');
            button.dataset.intentId = String(action && action.intentId ? action.intentId : '');

            const span = document.createElement('span');
            span.className = 'action-text';
            span.innerText = String(action && action.text ? action.text : action && action.label ? action.label : '');
            button.appendChild(span);
            quickActionsGrid.appendChild(button);
        }
    }

    const actionBtns = document.querySelectorAll('.action-card');

    // Reduce accidental double-tap zoom on mobile while keeping normal taps.
    document.addEventListener('dblclick', (event) => {
        event.preventDefault();
    }, { passive: false });

    const getViewportWidth = () =>
        Math.round(window.innerWidth || document.documentElement.clientWidth || 0);

    const isCompactLayout = (viewportHeight = getViewportHeight()) => {
        const width = getViewportWidth();
        return width <= 768 || viewportHeight <= 740;
    };

    const isTouchPrimary = () =>
        window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0;

    const getViewportHeight = () => {
        if (window.visualViewport && Number.isFinite(window.visualViewport.height)) {
            return Math.round(window.visualViewport.height);
        }
        return Math.round(window.innerHeight || document.documentElement.clientHeight || 0);
    };

    const applyAppHeight = (nextHeight) => {
        const height = Math.max(0, Math.round(Number(nextHeight) || 0));
        if (!height) return;
        root.style.setProperty('--app-height', `${height}px`);
    };

    const syncViewportHeight = () => {
        if (!isEmbedded && isTouchPrimary()) {
            root.style.removeProperty('--app-height');
            root.dataset.compactLayout = isCompactLayout(getViewportHeight()) ? '1' : '0';
            return;
        }
        const currentHeight = getViewportHeight();
        const inputFocused = document.activeElement === userInput;
        if (!stableViewportHeight) {
            stableViewportHeight = currentHeight;
        }

        let nextHeight = currentHeight;
        // In direct access on touch devices, keep pre-keyboard height while typing.
        if (!isEmbedded && isTouchPrimary() && inputFocused) {
            nextHeight = Math.max(currentHeight, stableViewportHeight);
        } else {
            stableViewportHeight = currentHeight;
        }

        applyAppHeight(nextHeight);
        root.dataset.compactLayout = isCompactLayout(nextHeight) ? '1' : '0';
    };

    const resizeComposer = () => {
        userInput.style.height = 'auto';
        const computed = window.getComputedStyle(userInput);
        const maxHeight = parseFloat(computed.maxHeight) || userInput.scrollHeight;
        const nextHeight = Math.min(userInput.scrollHeight, maxHeight);
        userInput.style.height = `${Math.max(nextHeight, 48)}px`;
        userInput.style.overflowY = userInput.scrollHeight > maxHeight ? 'auto' : 'hidden';
    };

    const keepLatestReplyVisible = () => {
        if (!chatLog) return;
        chatLog.scrollTop = chatLog.scrollHeight;
    };

    const keepLatestReplyVisibleSoon = () => {
        requestAnimationFrame(() => {
            keepLatestReplyVisible();
            requestAnimationFrame(() => {
                keepLatestReplyVisible();
            });
        });
    };

    const setKeyboardOpenLayout = (open) => {
        if (!isTouchPrimary()) return;
        root.classList.toggle('keyboard-open', Boolean(open));
    };

    // Helper to format time
    const getCurrentTime = () => {
        const now = new Date();
        return now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    };

    const escapeHtml = (text) =>
        String(text || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

    const linkifyInline = (text) => {
        const placeholders = [];
        let result = escapeHtml(text);

        result = result.replace(
            /\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
            (_, label, href) => {
                const token = `__CHAT_LINK_${placeholders.length}__`;
                placeholders.push(
                    `<a href="${href}" target="_blank" rel="noopener noreferrer" class="chat-link">${label}</a>`
                );
                return token;
            }
        );

        result = result.replace(
            /(https?:\/\/[^\s<]+)/g,
            '<a href="$1" target="_blank" rel="noopener noreferrer" class="chat-link">$1</a>'
        );
        result = result.replace(
            /(^|[\s(])([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})(?=$|[\s).,])/g,
            '$1<a href="mailto:$2" class="chat-link">$2</a>'
        );

        placeholders.forEach((html, index) => {
            result = result.replace(`__CHAT_LINK_${index}__`, html);
        });

        return result;
    };

    const renderSimpleMarkdown = (text) => {
        const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
        if (!normalized) return '';

        const blocks = normalized.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);

        return blocks
            .map((block) => {
                const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
                const parts = [];
                let paragraphLines = [];
                let listItems = [];

                const flushParagraph = () => {
                    if (paragraphLines.length === 0) return;
                    parts.push(`<p>${paragraphLines.map((line) => linkifyInline(line)).join('<br>')}</p>`);
                    paragraphLines = [];
                };

                const flushList = () => {
                    if (listItems.length === 0) return;
                    parts.push(`<ul>${listItems.map((item) => `<li>${item}</li>`).join('')}</ul>`);
                    listItems = [];
                };

                for (const line of lines) {
                    if (/^[-*]\s+/.test(line)) {
                        flushParagraph();
                        listItems.push(linkifyInline(line.replace(/^[-*]\s+/, '')));
                        continue;
                    }
                    if (listItems.length > 0) {
                        listItems[listItems.length - 1] = `${listItems[listItems.length - 1]}<br>${linkifyInline(line)}`;
                        continue;
                    }
                    paragraphLines.push(line);
                }

                flushParagraph();
                flushList();
                return parts.join('');
            })
            .join('');
    };

    // Add message to log
    const addMessage = (text, sender) => {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', `${sender}-message`);

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('message-content');

        if (sender === 'bot') {
            contentDiv.innerHTML = renderSimpleMarkdown(text);
        } else {
            // User messages: plain text for security
            contentDiv.innerText = text;
        }

        const timeDiv = document.createElement('div');
        timeDiv.classList.add('message-time');
        timeDiv.innerText = getCurrentTime();

        messageDiv.appendChild(contentDiv);
        messageDiv.appendChild(timeDiv);

        chatLog.appendChild(messageDiv);
        chatLog.scrollTop = chatLog.scrollHeight;
    };

    const createTypingIndicator = () => {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', 'bot-message', 'typing-message');

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('message-content', 'typing-content');
        contentDiv.innerHTML = '回答中<span class="typing-dots"><span>.</span><span>.</span><span>.</span></span>';

        const timeDiv = document.createElement('div');
        timeDiv.classList.add('message-time');
        timeDiv.innerText = getCurrentTime();

        messageDiv.appendChild(contentDiv);
        messageDiv.appendChild(timeDiv);
        chatLog.appendChild(messageDiv);
        chatLog.scrollTop = chatLog.scrollHeight;
        return messageDiv;
    };

    // Handle user submission
    const handleUserSubmit = async (text, meta = { source: 'text' }) => {
        if (!text || !text.trim()) return;

        // 1. Add user message
        addMessage(text, 'user');
        userInput.value = '';
        resizeComposer();
        const typingIndicator = createTypingIndicator();

        // 2. Process through engine
        try {
            const response = await engine.process(text, {
                ...meta,
                history: turnHistory,
            });
            typingIndicator.remove();
            const responseDelayMs = meta && meta.source === 'button' ? 400 : 150;
            setTimeout(() => {
                addMessage(response, 'bot');
                turnHistory.push({
                    user: String(text || '').trim(),
                    assistant: String(response || '').trim(),
                    decision_type: 'answer',
                });
                if (turnHistory.length > 8) {
                    turnHistory.splice(0, turnHistory.length - 8);
                }
            }, responseDelayMs);
        } catch (error) {
            console.error("Engine error:", error);
            typingIndicator.remove();
            addMessage("申し訳ありません。エラーが発生しました。", 'bot');
        }
    };

    // Event Listeners

    // Toggle Quick Actions
    const toggleBtn = document.getElementById('toggle-grid-btn');
    const quickActionsGridEl = document.querySelector('.quick-actions-grid');
    const setQuickActionsCollapsed = (collapsed) => {
        if (!toggleBtn || !quickActionsGridEl) return;
        const next = Boolean(collapsed);
        quickActionsGridEl.classList.toggle('collapsed', next);
        toggleBtn.classList.toggle('collapsed', next);
        toggleBtn.setAttribute('aria-label', next ? '展開する' : '縮小する');
    };

    if (toggleBtn && quickActionsGridEl) {
        toggleBtn.addEventListener('click', () => {
            const isCollapsed = quickActionsGridEl.classList.contains('collapsed');
            setQuickActionsCollapsed(!isCollapsed);
        });
    }

    // Chat Widget Open/Close
    const chatContainer = document.getElementById('chat-container');
    const closeChatBtn = document.getElementById('close-chat-btn');
    const chatFab = document.getElementById('chat-fab');

    const parentOrigin = (() => {
        try {
            const referrer = document.referrer ? new URL(document.referrer) : null;
            return referrer ? referrer.origin : '*';
        } catch (_) {
            return '*';
        }
    })();

    const notifyParentChatState = (open) => {
        if (window.parent === window) return;
        window.parent.postMessage({ type: 'rag:chat-state', open: Boolean(open) }, parentOrigin);
    };

    const setChatOpen = (open) => {
        const isOpen = Boolean(open);
        chatContainer.classList.toggle('closed', !isOpen);
        chatContainer.classList.toggle('open', isOpen);
        chatFab.classList.toggle('hidden', isOpen);
        notifyParentChatState(isOpen);
    };

    if (closeChatBtn && chatContainer && chatFab) {
        // Close chat
        closeChatBtn.addEventListener('click', () => {
            if (isEmbedded) return;
            setChatOpen(false);
        });

        // Open chat
        chatFab.addEventListener('click', () => {
            setChatOpen(true);
            if (!isTouchPrimary()) {
                userInput.focus();
            }
        });

        // Embedded mode should render as a full iframe app, not a floating widget.
        setChatOpen(isEmbedded);
    }


    // Quick Buttons
    actionBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const label = btn.dataset.label;
            handleUserSubmit(label, {
                source: 'button',
                intentId: resolveIntentIdFromLabel(label)
            });
        });
    });

    // Send Button
    sendBtn.addEventListener('click', () => {
        handleUserSubmit(userInput.value, { source: 'text' });
    });

    userInput.addEventListener('input', () => {
        resizeComposer();
    });

    userInput.addEventListener('focus', () => {
        if (isTouchPrimary()) {
            setQuickActionsCollapsed(true);
        }
        setKeyboardOpenLayout(true);
        keepLatestReplyVisibleSoon();
    });

    userInput.addEventListener('blur', () => {
        setKeyboardOpenLayout(false);
    });

    userInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        if (e.isComposing) return;
        if (e.shiftKey) return;
        if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            handleUserSubmit(userInput.value, { source: 'text' });
            return;
        }
        if (isTouchPrimary()) return;
        e.preventDefault();
        handleUserSubmit(userInput.value, { source: 'text' });
    });

    window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data || data.type !== 'rag:set-height') return;
        if (typeof data.height !== 'number') return;
        applyAppHeight(data.height);
    });

    const notifyParentHeight = () => {
        if (window.parent === window) return;
        const height = getViewportHeight();
        window.parent.postMessage({ type: 'rag:child-height', height }, parentOrigin);
    };

    window.addEventListener('resize', () => {
        syncViewportHeight();
        notifyParentHeight();
        if (document.activeElement === userInput) {
            keepLatestReplyVisibleSoon();
        }
    });

    window.addEventListener('orientationchange', () => {
        syncViewportHeight();
        notifyParentHeight();
        if (document.activeElement === userInput) {
            keepLatestReplyVisibleSoon();
        }
    });

    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', () => {
            syncViewportHeight();
            notifyParentHeight();
            if (document.activeElement === userInput) {
                keepLatestReplyVisibleSoon();
            }
        });
    }

    syncViewportHeight();
    resizeComposer();
    notifyParentHeight();
    if (chatContainer && chatFab) {
        notifyParentChatState(chatContainer.classList.contains('open'));
    }

    // Focus input on load (desktop only)
    if (!isTouchPrimary()) {
        userInput.focus();
    }
});
