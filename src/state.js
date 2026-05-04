'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

function openState(dbPath) {
  const dir = path.dirname(dbPath);
  if (dir && dir !== '.') {
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new Database(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_cursor (
      chat_key TEXT PRIMARY KEY NOT NULL,
      last_message_id INTEGER NOT NULL DEFAULT 0
    );
  `);
  return db;
}

function getLastMessageId(db, chatKey) {
  const row = db
    .prepare('SELECT last_message_id FROM chat_cursor WHERE chat_key = ?')
    .get(chatKey);
  return row ? Number(row.last_message_id) : 0;
}

function setLastMessageId(db, chatKey, lastMessageId) {
  db.prepare(
    `
    INSERT INTO chat_cursor (chat_key, last_message_id)
    VALUES (?, ?)
    ON CONFLICT(chat_key) DO UPDATE SET last_message_id = excluded.last_message_id
  `,
  ).run(chatKey, lastMessageId);
}

module.exports = { openState, getLastMessageId, setLastMessageId };
