'use strict';

const fs = require('fs');
const path = require('path');
const { StringSession } = require('telegram/sessions');

function loadStringSession(sessionFile) {
  if (process.env.SESSION_ID) {
    return new StringSession(process.env.SESSION_ID.trim());
  }
  try {
    if (fs.existsSync(sessionFile)) {
      const raw = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
      const str = raw.session || raw.sessionString || raw;
      if (typeof str === 'string' && str.length > 0) {
        return new StringSession(str);
      }
    }
  } catch (e) {
    console.warn('Could not read session file:', e.message);
  }
  return new StringSession('');
}

function persistSession(client, sessionFile) {
  if (process.env.SESSION_ID) {
    return;
  }
  try {
    const dir = path.dirname(sessionFile);
    if (dir && dir !== '.') {
      fs.mkdirSync(dir, { recursive: true });
    }
    const sessionData = {
      session: client.session.save(),
      savedAt: new Date().toISOString(),
    };
    fs.writeFileSync(sessionFile, JSON.stringify(sessionData, null, 2));
  } catch (e) {
    console.warn('Could not save session file:', e.message);
  }
}

module.exports = { loadStringSession, persistSession };
