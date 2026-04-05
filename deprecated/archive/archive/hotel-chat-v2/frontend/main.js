
import { engine } from '../logic/engine.js';
import { resolveIntentIdFromLabel } from '../logic/fixedFaq.js';

document.addEventListener('DOMContentLoaded', () => {
    const chatLog = document.getElementById('chat-log');
    const userInput = document.getElementById('user-input');
    const sendBtn = document.getElementById('send-btn');
    const actionBtns = document.querySelectorAll('.action-card');

    // Helper to format time
    const getCurrentTime = () => {
        const now = new Date();
        return now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    };

    // Helper: escape HTML to prevent XSS, then linkify URLs and emails
    const linkify = (text) => {
        // 1. Escape HTML special characters
        const escaped = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        // 2. Convert newlines to <br>
        let result = escaped.replace(/\n/g, '<br>');

        // 3. Convert URLs to clickable links
        result = result.replace(
            /(https?:\/\/[^\s<]+)/g,
            '<a href="$1" target="_blank" rel="noopener noreferrer" class="chat-link">$1</a>'
        );

        // 4. Convert email addresses to mailto: links (no target=_blank for mailto)
        result = result.replace(
            /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g,
            '<a href="mailto:$1" class="chat-link">$1</a>'
        );

        return result;
    };

    // Add message to log
    const addMessage = (text, sender) => {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', `${sender}-message`);

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('message-content');

        if (sender === 'bot') {
            // Bot messages: linkify URLs and emails
            contentDiv.innerHTML = linkify(text);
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

    // Handle user submission
    const handleUserSubmit = async (text, meta = { source: 'text' }) => {
        if (!text || !text.trim()) return;

        // 1. Add user message
        addMessage(text, 'user');
        userInput.value = '';

        // 2. Process through engine
        try {
            const response = await engine.process(text, meta);

            // 3. Add bot response with delay
            setTimeout(() => {
                addMessage(response, 'bot');
            }, 400);
        } catch (error) {
            console.error("Engine error:", error);
            // Fallback for unexpected errors
            addMessage("申し訳ありません。エラーが発生しました。", 'bot');
        }
    };

    // Event Listeners

    // Toggle Quick Actions
    const toggleBtn = document.getElementById('toggle-grid-btn');
    const quickActionsGrid = document.querySelector('.quick-actions-grid');

    if (toggleBtn && quickActionsGrid) {
        toggleBtn.addEventListener('click', () => {
            quickActionsGrid.classList.toggle('collapsed');
            toggleBtn.classList.toggle('collapsed');
            const isCollapsed = quickActionsGrid.classList.contains('collapsed');
            toggleBtn.setAttribute('aria-label', isCollapsed ? '展開する' : '縮小する');
        });
    }

    // Chat Widget Open/Close
    const chatContainer = document.getElementById('chat-container');
    const closeChatBtn = document.getElementById('close-chat-btn');
    const chatFab = document.getElementById('chat-fab');

    if (closeChatBtn && chatContainer && chatFab) {
        // Close chat
        closeChatBtn.addEventListener('click', () => {
            chatContainer.classList.add('closed');
            chatContainer.classList.remove('open');
            chatFab.classList.remove('hidden');
        });

        // Open chat
        chatFab.addEventListener('click', () => {
            chatContainer.classList.remove('closed');
            chatContainer.classList.add('open');
            chatFab.classList.add('hidden');
            userInput.focus();
        });

        // Initially: chat open, FAB hidden
        chatContainer.classList.add('open');
        chatFab.classList.add('hidden');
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

    // Enter Key
    userInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            handleUserSubmit(userInput.value, { source: 'text' });
        }
    });

    // Focus input on load
    userInput.focus();
});
