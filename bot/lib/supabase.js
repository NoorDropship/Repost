/**
 * lib/supabase.js — one shared Supabase client for the bot.
 * Uses the SECRET service key from .env. The public website key cannot read
 * the orders table (it is locked down), so the bot needs the secret one.
 */
require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

function makeClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key || /paste-your/.test(key)) {
    console.error('\n[CONFIG] Missing SUPABASE_URL / SUPABASE_SERVICE_KEY in bot/.env');
    console.error('[CONFIG] Get the secret key: Supabase dashboard -> Project Settings -> API -> service_role');
    console.error('[CONFIG] See bot/README.md step 2 for click-by-click instructions.\n');
    process.exit(1);
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

module.exports = { makeClient };
