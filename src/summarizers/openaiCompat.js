'use strict';

const OpenAI = require('openai');

function useJsonMode(baseURL) {
  if (process.env.FORCE_JSON_MODE === '1') return true;
  if (process.env.FORCE_JSON_MODE === '0') return false;
  return !baseURL || baseURL.includes('api.openai.com');
}

function isBalanceOrQuotaError(err) {
  const code = err && (err.code ?? err.error?.code);
  const status = err && err.status;
  const msg = String(err?.message || err?.error?.message || '');
  return (
    status === 429 ||
    code === '1113' ||
    /balance|Insufficient|quota|rate_limit/i.test(msg)
  );
}

/** Provider rejected chat.completions response_format json_object (common on some OpenAI-compatible gateways). */
function isJsonObjectModeRejected(err) {
  const status = err?.status;
  const msg = String(err?.message || err?.error?.message || JSON.stringify(err?.error || ''));
  return (
    (status === 400 || status === 422) &&
    /response_format|json_object|json mode|unsupported.*json/i.test(msg)
  );
}

async function chatComplete(
  client,
  model,
  system,
  user,
  jsonMode,
  maxTokens,
  temperature,
) {
  const body = {
    model,
    temperature:
      typeof temperature === 'number' && Number.isFinite(temperature)
        ? temperature
        : 0.25,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };
  if (jsonMode) {
    body.response_format = { type: 'json_object' };
  }
  const completion = await client.chat.completions.create(body);
  const msg = completion.choices[0]?.message;
  const rawText = msg?.content || '';
  if (!String(rawText).trim() && msg?.reasoning_content) {
    console.warn(
      '[mega-digest] Empty content but reasoning present — raise OPENAI_MAX_TOKENS so JSON fits in content.',
    );
  }
  return rawText;
}

async function summarizeOpenAICompat(config, system, user, opts = {}) {
  const apiKey = config.openaiApiKey;
  if (!apiKey) {
    throw new Error('Missing OPENAI_API_KEY (or ZAI_API_KEY / ZHIPU_API_KEY)');
  }

  const maxTokens = config.openaiMaxTokens ?? 32768;
  const temperature =
    typeof config.openaiTemperature === 'number' &&
    Number.isFinite(config.openaiTemperature)
      ? config.openaiTemperature
      : 0.25;

  const primaryOpts = { apiKey };
  if (config.openaiBaseURL) {
    primaryOpts.baseURL = config.openaiBaseURL;
  }
  const primaryClient = new OpenAI(primaryOpts);
  const primaryJson =
    opts.jsonObject === true ? true : useJsonMode(config.openaiBaseURL);

  async function complete(client, model, jsonModeFlag, tokens, temp) {
    try {
      return await chatComplete(
        client,
        model,
        system,
        user,
        jsonModeFlag,
        tokens,
        temp,
      );
    } catch (err) {
      if (
        jsonModeFlag &&
        opts.jsonObject === true &&
        isJsonObjectModeRejected(err)
      ) {
        console.warn(
          '[mega-digest] response_format json_object not accepted by this endpoint; retrying without it (rely on prompt + parse retry).',
        );
        return chatComplete(client, model, system, user, false, tokens, temp);
      }
      throw err;
    }
  }

  try {
    const rawText = await complete(
      primaryClient,
      config.openaiModel,
      primaryJson,
      maxTokens,
      temperature,
    );
    return { rawText, modelLabel: config.openaiModel };
  } catch (err) {
    if (
      config.openaiDirectFallbackKey &&
      isBalanceOrQuotaError(err)
    ) {
      console.warn(
        `[mega-digest] Primary LLM error (${err.message}); retrying OpenAI.`,
      );
      const fbClient = new OpenAI({ apiKey: config.openaiDirectFallbackKey });
      const fbModel = config.openaiFallbackModel || 'gpt-4o-mini';
      const rawText = await complete(
        fbClient,
        fbModel,
        true,
        Math.min(maxTokens, 8192),
        temperature,
      );
      return { rawText, modelLabel: `${fbModel} (fallback)` };
    }
    throw err;
  }
}

module.exports = { summarizeOpenAICompat };
