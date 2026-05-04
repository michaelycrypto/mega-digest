'use strict';

const { Agent } = require('@cursor/sdk');
const { stripJsonFence } = require('../schema.js');

async function summarizeCursor(config, system, user, opts = {}) {
  const apiKey = config.cursorApiKey || process.env.CURSOR_API_KEY;
  if (!apiKey) {
    throw new Error('Missing CURSOR_API_KEY');
  }

  let sys = system;
  if (opts.jsonObject) {
    sys += `\n\nReturn ONLY valid JSON. No markdown fences. All strings double-quoted.`;
  }

  const modelId = config.cursorModelId || 'auto';
  const cwd = config.cursorCwd || process.cwd();

  const message = `${sys}\n\n---\n\n${user}`;

  const result = await Agent.prompt(message, {
    apiKey,
    model: { id: modelId },
    local: { cwd },
  });

  if (result.status === 'error') {
    throw new Error(`Cursor agent run failed: ${result.id}`);
  }

  const rawText = stripJsonFence(result.result || '');
  return { rawText, modelLabel: modelId };
}

module.exports = { summarizeCursor };
