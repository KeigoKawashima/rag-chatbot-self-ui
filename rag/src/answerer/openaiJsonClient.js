const crypto = require('crypto');

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const ANSWER_MODEL = process.env.ANSWER_MODEL || process.env.OPENAI_MODEL || 'gpt-4.1-mini';

function buildPromptDiagnostics(text) {
  const value = String(text || '');
  const controlChars = [];
  const surrogateChars = [];
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) {
      controlChars.push({ index: i, code });
      if (controlChars.length >= 8) break;
    }
    if (code >= 0xd800 && code <= 0xdfff) {
      surrogateChars.push({ index: i, code });
      if (surrogateChars.length >= 8) break;
    }
  }
  return {
    char_length: value.length,
    utf8_bytes: Buffer.byteLength(value, 'utf8'),
    preview_head: value.slice(0, 400),
    preview_tail: value.slice(-400),
    control_chars: controlChars,
    surrogate_chars: surrogateChars,
  };
}

async function callOpenAIForJson({
  systemPrompt,
  userPrompt,
  maxTokens = 800,
  temperature = 0,
  model = ANSWER_MODEL,
}) {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required for answer generation when retriever has hits.');
  }

  const tokenField =
    typeof model === 'string' && /^gpt-5(\.|$|-)/i.test(model)
      ? { max_completion_tokens: maxTokens }
      : { max_tokens: maxTokens };

  const requestPayload = {
    model,
    temperature,
    ...tokenField,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  };
  const requestBody = JSON.stringify(requestPayload);
  const diagnostics = {
    model,
    max_tokens_field: Object.keys(tokenField)[0] || '',
    max_tokens_value: Object.values(tokenField)[0] || 0,
    request_body_bytes: Buffer.byteLength(requestBody, 'utf8'),
    request_body_sha256: crypto.createHash('sha256').update(requestBody).digest('hex'),
    system_prompt: buildPromptDiagnostics(systemPrompt),
    user_prompt: buildPromptDiagnostics(userPrompt),
  };

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: requestBody,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `OpenAI answer call failed: ${res.status} ${errText}\nrequest_diagnostics=${JSON.stringify(diagnostics)}`
    );
  }

  const payload = await res.json();
  const content =
    payload &&
    payload.choices &&
    payload.choices[0] &&
    payload.choices[0].message &&
    payload.choices[0].message.content;

  if (!content) {
    throw new Error('OpenAI answer call returned empty content.');
  }

  try {
    return JSON.parse(content);
  } catch (error) {
    throw new Error(`Failed to parse model JSON output: ${error.message}`);
  }
}

module.exports = {
  callOpenAIForJson,
};
