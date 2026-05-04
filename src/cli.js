'use strict';

require('dotenv').config();

const { runDigest } = require('./run.js');
const { syncAdminWeights } = require('./syncAdminWeights.js');

async function listCursorModels() {
  const { Cursor, CursorAgentError } = require('@cursor/sdk');
  const apiKey = process.env.CURSOR_API_KEY;
  if (!apiKey) {
    console.error('Set CURSOR_API_KEY');
    process.exit(1);
  }
  try {
    const models = await Cursor.models.list({ apiKey });
    for (const m of models) {
      console.log(`${m.id}\t${m.displayName}`);
    }
  } catch (e) {
    if (e instanceof CursorAgentError) {
      console.error('Cursor API error:', e.message);
    } else {
      console.error(e);
    }
    process.exit(1);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === 'list-cursor-models') {
    await listCursorModels();
    return;
  }

  if (argv[0] === 'sync-admin-weights') {
    await syncAdminWeights(argv.slice(1));
    return;
  }

  const runArgv = argv[0] === 'run' ? argv.slice(1) : argv;
  await runDigest(runArgv);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
