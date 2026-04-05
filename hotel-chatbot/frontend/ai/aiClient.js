const DEFAULT_RAG_BASE = 'http://127.0.0.1:8787';
const DEBUG_QUERY_KEY = 'debug';
const MANIFEST_PATH = '/manifest.json';
const SESSION_STORAGE_KEY = 'rag_chat_session_id';
let volatileSessionId = '';

function createSessionId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `sess_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}

function resolveRagBase() {
    if (typeof window !== 'undefined' && window.__RAG_API_BASE__) {
        return String(window.__RAG_API_BASE__);
    }
    return DEFAULT_RAG_BASE;
}

function getFallbackMessage() {
    const cfg = typeof window !== 'undefined' && window.__FACILITY_WEB_CONFIG__ && typeof window.__FACILITY_WEB_CONFIG__ === 'object'
        ? window.__FACILITY_WEB_CONFIG__
        : {};
    const supportEmail = String(cfg.supportEmail || 'welcomeguests001@gmail.com').trim();
    return `運営まで[メール](mailto:${supportEmail})でご連絡ください。`;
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

function getSessionId() {
    if (volatileSessionId) return volatileSessionId;
    if (typeof window === 'undefined') {
        volatileSessionId = createSessionId();
        return volatileSessionId;
    }
    try {
        if (window.localStorage) {
            const existing = window.localStorage.getItem(SESSION_STORAGE_KEY);
            if (existing) {
                volatileSessionId = existing;
                return volatileSessionId;
            }
        }
        const next = createSessionId();
        volatileSessionId = next;
        if (window.localStorage) {
            window.localStorage.setItem(SESSION_STORAGE_KEY, next);
        }
        return next;
    } catch (_) {
        if (!volatileSessionId) {
            volatileSessionId = createSessionId();
        }
        return volatileSessionId;
    }
}

function normalizeHistory(history) {
    if (!Array.isArray(history)) return [];
    return history
        .slice(-5)
        .map((turn) => ({
            user: String(turn && turn.user ? turn.user : '').trim(),
            assistant: String(turn && turn.assistant ? turn.assistant : '').trim(),
            decision_type: String(turn && turn.decision_type ? turn.decision_type : '').trim() || 'answer',
        }))
        .filter((turn) => turn.user || turn.assistant);
}

function buildConversationMeta(meta = {}) {
    const sessionId = getSessionId();
    const out = {};
    if (sessionId) out.session_id = sessionId;
    const history = normalizeHistory(meta && meta.history ? meta.history : []);
    if (history.length > 0) out.history = history;
    return out;
}

function buildChatPayload(query, meta = {}) {
    const payload = {
        query,
        options: {
            topK: 5,
            conversation_meta: buildConversationMeta(meta),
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
    answer: async (query, meta = {}) => {
        const q = String(query || '').trim();
        if (!q) return getFallbackMessage();
        const payload = buildChatPayload(q, meta);
        const ragBase = resolveRagBase();

        try {
            const res = await fetch(`${ragBase}/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                return getFallbackMessage();
            }

            const responsePayload = await res.json();
            if (responsePayload && typeof responsePayload.answer === 'string' && responsePayload.answer.trim()) {
                return await resolveFinalAnswer(responsePayload, payload, ragBase);
            }
            return getFallbackMessage();
        } catch (_) {
            return getFallbackMessage();
        }
    },
};
