
import { engine } from '../logic/engine.js';

document.addEventListener('DOMContentLoaded', () => {
    // Elements
    const chatLog = document.getElementById('chat-log');
    const userInput = document.getElementById('user-input');
    const sendBtn = document.getElementById('send-btn');
    const faqBtns = document.querySelectorAll('.faq-chip');
    const toggleFaqBtn = document.getElementById('toggle-faq-btn');
    const faqGrid = document.getElementById('faq-grid');
    const chatContainer = document.getElementById('chat-container');
    const closeChatBtn = document.getElementById('close-chat-btn');
    const chatFab = document.getElementById('chat-fab');

    // Helper: Current Time
    const getCurrentTime = () => {
        const now = new Date();
        return now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    };

    // Helper: Linkify
    const linkify = (text) => {
        let result = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/\n/g, '<br>');

        result = result.replace(
            /(https?:\/\/[^\s<]+)/g,
            '<a href="$1" target="_blank" rel="noopener noreferrer" style="color: #4A4A4A; text-decoration: underline;">$1</a>'
        );

        result = result.replace(
            /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g,
            '<a href="mailto:$1" style="color: #4A4A4A; text-decoration: underline;">$1</a>'
        );

        return result;
    };

    // Add Message
    const addMessage = (text, sender) => {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', `${sender}-message`);

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('message-content');

        if (sender === 'bot') {
            contentDiv.innerHTML = linkify(text);
        } else {
            contentDiv.innerText = text;
        }

        const timeSpan = document.createElement('span');
        timeSpan.classList.add('message-time');
        timeSpan.innerText = getCurrentTime();

        messageDiv.appendChild(contentDiv);
        messageDiv.appendChild(timeSpan); // Add time after content

        chatLog.appendChild(messageDiv);
        chatLog.scrollTop = chatLog.scrollHeight;
    };

    // Handle Submit
    const handleUserSubmit = async (text) => {
        if (!text || !text.trim()) return;

        addMessage(text, 'user');
        userInput.value = '';
        sendBtn.disabled = true;

        try {
            const response = await engine.process(text);
            setTimeout(() => {
                addMessage(response, 'bot');
            }, 600); // Slightly longer delay for elegance
        } catch (error) {
            console.error("Engine error:", error);
            addMessage("申し訳ありません。現在応答できません。", 'bot');
        }
    };

    // FAQ Toggle
    if (toggleFaqBtn && faqGrid) {
        toggleFaqBtn.addEventListener('click', () => {
            const isCollapsed = faqGrid.classList.toggle('collapsed');
            toggleFaqBtn.classList.toggle('collapsed'); // Rotate icon
            toggleFaqBtn.setAttribute('aria-label', isCollapsed ? '展開する' : '縮小する');
        });
    }

    // Open/Close Widget
    if (closeChatBtn && chatContainer && chatFab) {
        // Open
        chatFab.addEventListener('click', () => {
            document.body.dataset.chatOpenFired = '1';
            chatContainer.classList.add('open');
            chatFab.style.opacity = '0';
            chatFab.style.pointerEvents = 'none';
            setTimeout(() => userInput.focus(), 100);
        });

        // Close
        closeChatBtn.addEventListener('click', () => {
            chatContainer.classList.remove('open');
            chatFab.style.opacity = '1';
            chatFab.style.pointerEvents = 'all';
        });
    }

    // FAQ Chips
    faqBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const label = btn.dataset.label;
            handleUserSubmit(label);
        });
    });

    // Send Button & Input
    sendBtn.addEventListener('click', () => {
        handleUserSubmit(userInput.value);
    });

    userInput.addEventListener('input', () => {
        sendBtn.disabled = !userInput.value.trim();
        sendBtn.style.opacity = userInput.value.trim() ? '1' : '0.3';
    });

    userInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            handleUserSubmit(userInput.value);
        }
    });

    // Initial State
    setTimeout(() => {
        chatFab.style.opacity = '1';
    }, 500);
});
