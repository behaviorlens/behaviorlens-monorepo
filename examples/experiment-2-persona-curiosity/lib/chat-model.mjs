// Calls the OpenAI Chat Completions API with a strict JSON schema, over plain
// fetch (no SDK). Retries rate limits and server errors with backoff.
// A mock model with the same interface lets the pipeline run without an API key.

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });

export const createChatModel = ({
  model,
  temperature,
  apiKey = process.env.OPENAI_API_KEY,
  baseUrl = process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL,
  maxAttempts = 6,
  timeoutMs = 120000
}) => {
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not set. Set it in this terminal, or use --mock for a dry run.');
  }
  const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

  return async ({
    system, user, schema, schemaName, maxTokens = 1500
  }) => {
    const body = {
      model,
      temperature,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: schemaName, strict: true, schema }
      }
    };
    for (let attempt = 1; ; attempt += 1) {
      let response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs)
        });
      } catch (error) {
        if (attempt >= maxAttempts) throw error;
        await wait(1000 * 2 ** attempt);
        continue;
      }
      if (response.ok) {
        const data = await response.json();
        const message = data.choices?.[0]?.message || {};
        const raw = message.content || '';
        if (message.refusal) {
          throw new Error(`Model refused: ${message.refusal}`);
        }
        return {
          raw,
          parsed: JSON.parse(raw),
          usage: {
            input: data.usage?.prompt_tokens || 0,
            output: data.usage?.completion_tokens || 0,
            total: data.usage?.total_tokens || 0
          },
          model: data.model
        };
      }
      const text = await response.text();
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt >= maxAttempts) {
        throw new Error(`OpenAI API ${response.status}: ${text.slice(0, 500)}`);
      }
      const retryAfter = Number(response.headers.get('retry-after'));
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
    }
  };
};

// Same interface, answers from a policy function. Token counts are zero.
export const createMockModel = policy => async request => {
  const parsed = await policy(request);
  return {
    raw: JSON.stringify(parsed), parsed, usage: { input: 0, output: 0, total: 0 }, model: 'mock'
  };
};
