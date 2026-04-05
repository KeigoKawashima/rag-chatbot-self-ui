const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const PROVIDER_FROM_ENV = process.env.RAG_EMBED_PROVIDER || '';
const MODEL_FROM_ENV = process.env.RAG_EMBED_MODEL || '';
const DIM_FROM_ENV = process.env.RAG_EMBED_DIM || '';

const OPENAI_DIM_BY_MODEL = {
  'text-embedding-3-small': 1536,
  'text-embedding-3-large': 3072,
  'text-embedding-ada-002': 1536,
};

function getRuntimeEmbedderMeta() {
  const provider = PROVIDER_FROM_ENV || (OPENAI_API_KEY ? 'openai' : 'local-hash');

  if (provider === 'openai') {
    const model = MODEL_FROM_ENV || 'text-embedding-3-small';
    const defaultDim = OPENAI_DIM_BY_MODEL[model] || 1536;
    const dim = Number(DIM_FROM_ENV || defaultDim);
    return { provider, model, dim };
  }

  if (provider === 'local-hash') {
    const dim = Number(DIM_FROM_ENV || 256);
    return { provider, model: `local-hash-${dim}`, dim };
  }

  throw new Error(`Unsupported RAG_EMBED_PROVIDER: ${provider}`);
}

function l2Normalize(vec) {
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (!norm) return vec.map(() => 0);
  return vec.map((v) => v / norm);
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .match(/[\p{L}\p{N}_-]+/gu) || [];
}

function fnv1a32(input) {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function localEmbedding(text, dim) {
  const tokens = tokenize(text);
  const vec = new Array(dim).fill(0);

  if (tokens.length === 0) {
    return l2Normalize(vec);
  }

  for (const token of tokens) {
    const h = fnv1a32(token);
    const idx = h % dim;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  return l2Normalize(vec);
}

async function openAIEmbedding(text) {
  const meta = getRuntimeEmbedderMeta();
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required when provider=openai');
  }

  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: meta.model,
      input: text,
      dimensions: meta.dim,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI embedding failed: ${res.status} ${errText}`);
  }

  const payload = await res.json();
  const emb = payload && payload.data && payload.data[0] && payload.data[0].embedding;
  if (!Array.isArray(emb)) {
    throw new Error('OpenAI embedding response did not include embedding array');
  }
  return l2Normalize(emb);
}

async function embedText(text) {
  const str = String(text || '');
  const meta = getRuntimeEmbedderMeta();

  if (meta.provider === 'openai') {
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await openAIEmbedding(str);
      } catch (error) {
        lastErr = error;
      }
    }
    throw lastErr;
  }

  return localEmbedding(str, meta.dim);
}

function getEmbedderMeta() {
  return getRuntimeEmbedderMeta();
}

module.exports = {
  embedText,
  l2Normalize,
  getEmbedderMeta,
  getRuntimeEmbedderMeta,
};
