const FALLBACK_MESSAGE =
    "お手数おかけしますが、ご質問の内容についてはこちらからお問い合わせください。\n\nメール：\nwelcomeguests001@gmail.com\n公式LINE：\nhttps://page.line.me/784qncwd";

const DEFAULT_RAG_BASE = 'http://127.0.0.1:8787';
const DEBUG_QUERY_KEY = 'debug';
const MANIFEST_PATH = '/manifest.json';

function resolveRagBase() {
    if (typeof window !== 'undefined' && window.__RAG_API_BASE__) {
        return String(window.__RAG_API_BASE__);
    }
    return DEFAULT_RAG_BASE;
}

function isDebugEnabledFromSearch(search) {
    const src = typeof search === 'string'
        ? search
        : (typeof window !== 'undefined' ? window.location.search : '');
    try {
        const params = new URLSearchParams(src || '');
        return params.get(DEBUG_QUERY_KEY) === '1';
    } catch (_) {
        return false;
    }
}

function buildChatPayload(query) {
    const payload = {
        query,
        options: {
            topK: 5,
        },
    };
    if (isDebugEnabledFromSearch()) {
        payload.options.debug = true;
    }
    return payload;
}

function buildDebugSuffix({ debugRetrieval, manifest, healthz }) {
    const indexPath =
        debugRetrieval && typeof debugRetrieval === 'object'
            ? debugRetrieval.indexPath || ''
            : '';
    const answererPath =
        debugRetrieval &&
        typeof debugRetrieval === 'object' &&
        debugRetrieval.runtime &&
        typeof debugRetrieval.runtime === 'object'
            ? debugRetrieval.runtime.answerer_js || ''
            : '';
    const appVersion = manifest && typeof manifest === 'object' ? manifest.app_version || '' : '';
    const healthIndex = healthz && typeof healthz === 'object' ? healthz.indexPath || '' : '';
    const healthAnswerer =
        healthz &&
        typeof healthz === 'object' &&
        healthz.runtime &&
        typeof healthz.runtime === 'object'
            ? healthz.runtime.answerer_js || ''
            : '';
    const healthEmbedder =
        healthz &&
        typeof healthz === 'object' &&
        healthz.embedder &&
        typeof healthz.embedder === 'object'
            ? healthz.embedder.model || ''
            : '';
    const lines = [
        '[[debug]]',
        `app_version=${appVersion}`,
        `indexPath=${indexPath}`,
        `answerer_js=${answererPath}`,
        `healthz.indexPath=${healthIndex}`,
        `healthz.answerer_js=${healthAnswerer}`,
        `healthz.embedder_model=${healthEmbedder}`,
    ];
    return lines.join(' ');
}

async function fetchDebugContext(ragBase) {
    const [manifestRes, healthzRes] = await Promise.allSettled([
        fetch(MANIFEST_PATH).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`${ragBase}/healthz`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    return {
        manifest: manifestRes.status === 'fulfilled' ? manifestRes.value : null,
        healthz: healthzRes.status === 'fulfilled' ? healthzRes.value : null,
    };
}

async function appendDebugInfo(answer, debugRetrieval, ragBase) {
    const context = await fetchDebugContext(ragBase);
    const suffix = buildDebugSuffix({
        debugRetrieval,
        manifest: context.manifest,
        healthz: context.healthz,
    });
    return `${answer}\n\n${suffix}`.trim();
}

function resolveFinalAnswer(responsePayload, payload, ragBase) {
    if (!payload.options.debug) return Promise.resolve(responsePayload.answer);
    return appendDebugInfo(responsePayload.answer, responsePayload.debug_retrieval, ragBase);
}

export const aiClient = {
    answer: async (query) => {
        const q = String(query || '').trim();
        if (!q) return FALLBACK_MESSAGE;
        const payload = buildChatPayload(q);
        const ragBase = resolveRagBase();

        try {
            const res = await fetch(`${ragBase}/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                return FALLBACK_MESSAGE;
            }

            const responsePayload = await res.json();
            if (responsePayload && typeof responsePayload.answer === 'string' && responsePayload.answer.trim()) {
                return await resolveFinalAnswer(responsePayload, payload, ragBase);
            }
            return FALLBACK_MESSAGE;
        } catch (_) {
            return FALLBACK_MESSAGE;
        }
    },
};
