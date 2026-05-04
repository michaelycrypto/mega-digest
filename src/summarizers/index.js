'use strict';

const { summarizeOpenAICompat } = require('./openaiCompat.js');
const { summarizeAnthropic } = require('./anthropic.js');
const { summarizeCursor } = require('./cursor.js');

async function summarizeWithProvider(config, provider, systemPrompt, userPrompt, opts = {}) {
  const merged = { ...config, summarizerProvider: provider };
  if (provider === 'anthropic') {
    return summarizeAnthropic(merged, systemPrompt, userPrompt, opts);
  }
  if (provider === 'cursor') {
    return summarizeCursor(merged, systemPrompt, userPrompt, opts);
  }
  return summarizeOpenAICompat(merged, systemPrompt, userPrompt, opts);
}

async function summarize(config, systemPrompt, userPrompt, opts = {}) {
  const primary = config.summarizerProvider;

  try {
    return await summarizeWithProvider(config, primary, systemPrompt, userPrompt, opts);
  } catch (err) {
    const fb = (process.env.FALLBACK_SUMMARIZER_PROVIDER || '').toLowerCase();
    if (!fb || fb === primary) {
      throw err;
    }
    if (fb !== 'openai_compat' && fb !== 'anthropic' && fb !== 'cursor') {
      throw err;
    }
    if (fb === 'openai_compat' && !config.openaiApiKey) {
      throw err;
    }
    if (fb === 'anthropic' && !config.anthropicApiKey) {
      throw err;
    }
    if (fb === 'cursor' && !config.cursorApiKey) {
      throw err;
    }
    console.warn(
      `[mega-digest] Primary summarizer (${primary}) failed: ${err.message}`,
    );
    console.warn(`[mega-digest] Falling back to ${fb}`);
    return summarizeWithProvider(config, fb, systemPrompt, userPrompt, opts);
  }
}

module.exports = { summarize, summarizeWithProvider };
