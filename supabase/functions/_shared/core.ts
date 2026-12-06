import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { parseEntry, remembered, isSellerName } from './parse.js';
import { catKey } from './budget.js';
import { today, addDays } from './format.js';
import { CATEGORIES } from './categories.js';
import { extract, Media } from './gemini.ts';

export const admin = (): SupabaseClient => createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);

export type Draft = {
  kind: 'expense' | 'income'; amount: number | null; category: string; date: string; note: string;
  source: string; seller: boolean; heard?: string;
};

export async function geminiKey(sb: SupabaseClient, userId: string): Promise<string> {
  const { data } = await sb.from('user_keys').select('gemini_key').eq('user_id', userId).maybeSingle();
  return data?.gemini_key || '';
}

async function history(sb: SupabaseClient, userId: string) {
  const { data } = await sb.from('transactions')
    .select('kind,note,category,date,created_at').eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(1500);
  return data || [];
}

// Text goes through the free rules first; Gemini is asked only when they are not enough, or for photos and voice.
export async function understand(
  sb: SupabaseClient, userId: string, input: { text?: string; media?: Media }, key: string,
  base = today(), // the day the person wrote it: «вчера» and a bare date count from here
): Promise<Draft | null> {
  const past = await history(sb, userId);
  const text = (input.text || '').trim();
  const t = base;

  let rules: Draft | null = null;
  if (text && !input.media) {
    rules = parseEntry(text, past, t) as Draft | null;
    if (!key || (rules?.amount && (rules.category || rules.seller))) return rules;
  }
  if (!key) return rules;

  const used = (k: string) => [...new Set([...CATEGORIES[k as 'expense'], ...past.filter((x) => x.kind === k).map((x) => x.category.trim())])];
  const cats = { expense: used('expense'), income: used('income') };
  const ai = await extract(key, { text, media: input.media }, cats, t);
  if (!ai.found || !(ai.amount > 0)) return rules?.amount ? rules : { ...emptyDraft(t), heard: ai.heard || '' };

  const kind = ai.kind === 'income' ? 'income' : 'expense';
  // A bare «доход» or «покупка» is how the money moved, not where: keep the comment empty instead.
  let note = (ai.merchant || '').trim().slice(0, 200);
  if (SERVICE.test(note)) note = rules?.note || '';
  const known = new Map(cats[kind].map((c) => [catKey(c), c]));
  let category = remembered(note, kind, past);
  let source = category ? 'memory' : '';
  if (!category && ai.category && known.has(catKey(ai.category))) { category = known.get(catKey(ai.category))!; source = 'ai'; }
  // A date from the picture is trusted only if it is not in the future and not older than a year.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(ai.date) && ai.date <= t && ai.date >= addDays(t, -366) ? ai.date : (rules?.date || t);
  return {
    kind, amount: Math.round(ai.amount * 100) / 100, category, date, note, source,
    seller: !category && isSellerName(note), heard: ai.heard || '',
  };
}

const SERVICE = /^(доход|доходы|расход|расходы|трата|траты|покупка|оплата|платёж|платеж|перевод|пополнение|поступление|зачисление|списание|income|expense)\.?$/i;

const emptyDraft = (t: string): Draft => ({ kind: 'expense', amount: null, category: '', date: t, note: '', source: '', seller: false });

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

// The webhook secret is derived from the bot token, so no second secret has to be set.
export async function webhookSecret(token: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`tg-webhook:${token}`));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 48);
}
