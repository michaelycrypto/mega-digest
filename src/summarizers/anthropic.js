'use strict';

const Anthropic = require('@anthropic-ai/sdk');

async function summarizeAnthropic(config, system, user, opts = {}) {
  const apiKey = config.anthropicApiKey;
  if (!apiKey) {
    throw new Error('Missing ANTHROPIC_API_KEY');
  }

  let systemPrompt = system;
  if (opts.jsonObject) {
    systemPrompt += `\n\nOutput ONLY valid JSON (no markdown fences). Every string value must use double quotes.`;
  }

  const client = new Anthropic({ apiKey });
  const msg = await client.messages.create({
    model: config.anthropicModel,
    max_tokens: 4096,
    system: systemPrompt,
    messages: [{ role: 'user', content: user }],
  });

  const blocks = msg.content || [];
  let rawText = '';
  for (const b of blocks) {
    if (b.type === 'text') rawText += b.text;
  }
  return { rawText, modelLabel: config.anthropicModel };
}

module.exports = { summarizeAnthropic };
