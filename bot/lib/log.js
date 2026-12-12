/** lib/log.js — simple timestamped console logger. */
function ts() { return new Date().toISOString().replace('T', ' ').slice(0, 19); }
module.exports = {
  info: (...a) => console.log(`[${ts()}]`, ...a),
  warn: (...a) => console.warn(`[${ts()}] WARN`, ...a),
  err: (...a) => console.error(`[${ts()}] ERROR`, ...a),
};
