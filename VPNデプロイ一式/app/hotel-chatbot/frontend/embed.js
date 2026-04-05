(() => {
    const DEFAULT_SELECTOR = 'iframe[data-rag-embed], iframe[src*="rag.dreseo.com"]';
    const iframeOpenState = new Map();
    let bodyScrollLocked = false;
    let savedBodyOverflow = '';
    let savedHtmlOverflow = '';

    function getViewportHeight() {
        if (window.visualViewport && Number.isFinite(window.visualViewport.height)) {
            return Math.round(window.visualViewport.height);
        }
        return Math.round(window.innerHeight || document.documentElement.clientHeight || 0);
    }

    function getViewportWidth() {
        return Math.round(window.innerWidth || document.documentElement.clientWidth || 0);
    }

    function isCompactLayout() {
        return getViewportWidth() <= 768 || getViewportHeight() <= 740;
    }

    function getIframeTop(iframe) {
        const rect = iframe.getBoundingClientRect();
        return Math.max(0, Math.round(rect.top));
    }

    function resolveOffset(iframe) {
        const attr = iframe.getAttribute('data-rag-offset');
        const parsed = Number(attr || 0);
        return Number.isFinite(parsed) ? parsed : 0;
    }

    function computeHeight(iframe) {
        const viewportHeight = getViewportHeight();
        const iframeTop = getIframeTop(iframe);
        const offset = resolveOffset(iframe);
        const available = viewportHeight - iframeTop - offset;
        if (isCompactLayout()) {
            return Math.max(320, Math.round(available));
        }
        const preferred = 760;
        const minimum = 560;
        return Math.max(minimum, Math.min(preferred, Math.round(available)));
    }

    function applyIframeSizing(iframe) {
        iframe.style.display = 'block';
        iframe.style.width = '100%';
        iframe.style.border = '0';
        iframe.style.padding = '0';
        iframe.style.margin = '0';

        const height = computeHeight(iframe);
        iframe.style.height = `${height}px`;
        try {
            const targetOrigin = new URL(iframe.src, window.location.href).origin;
            iframe.contentWindow?.postMessage({ type: 'rag:set-height', height }, targetOrigin);
        } catch (_) {
            iframe.contentWindow?.postMessage({ type: 'rag:set-height', height }, '*');
        }
    }

    function applyAll() {
        document.querySelectorAll(DEFAULT_SELECTOR).forEach(applyIframeSizing);
    }

    function anyIframeOpen() {
        for (const isOpen of iframeOpenState.values()) {
            if (isOpen) return true;
        }
        return false;
    }

    function setBodyScrollLocked(locked) {
        if (locked === bodyScrollLocked) return;
        const html = document.documentElement;
        const body = document.body;
        if (!html || !body) return;
        if (locked) {
            savedHtmlOverflow = html.style.overflow || '';
            savedBodyOverflow = body.style.overflow || '';
            html.style.overflow = 'hidden';
            body.style.overflow = 'hidden';
            bodyScrollLocked = true;
            return;
        }
        html.style.overflow = savedHtmlOverflow;
        body.style.overflow = savedBodyOverflow;
        bodyScrollLocked = false;
    }

    function syncBodyScrollLock() {
        if (!isCompactLayout()) {
            setBodyScrollLocked(false);
            return;
        }
        setBodyScrollLocked(anyIframeOpen());
    }

    window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data) return;
        if (data.type === 'rag:child-height') {
            applyAll();
            return;
        }
        if (data.type === 'rag:chat-state') {
            iframeOpenState.set(event.source, Boolean(data.open));
            syncBodyScrollLock();
        }
    });

    const handleViewportChange = () => {
        applyAll();
        syncBodyScrollLock();
    };

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', handleViewportChange);
    }
    document.addEventListener('DOMContentLoaded', handleViewportChange);

    window.RagEmbedLayout = {
        apply: handleViewportChange,
    };
})();
