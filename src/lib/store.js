import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase.js';

// All of one person's data is small, so it is loaded once after sign-in and kept in memory;
// every change is written to Supabase first and applied here only when the write succeeds.
const TABLES = ['transactions', 'invoices', 'tasks', 'events', 'goals', 'budgets', 'accounts'];
const EMPTY = { transactions: [], invoices: [], tasks: [], events: [], goals: [], budgets: [], accounts: [] };

// Postgres numeric arrives as a string; the screens add these up, so they become numbers here.
function clean(table, row) {
  if (table === 'transactions') return { ...row, amount: Number(row.amount) };
  if (table === 'goals') return { ...row, target: Number(row.target), saved: Number(row.saved) };
  if (table === 'budgets') return { ...row, amount: Number(row.amount) };
  if (table === 'accounts') return { ...row, balance: Number(row.balance) };
  return row;
}

const AVATAR_BUCKET = 'avatars';
const AVATAR_LINK_SECONDS = 60 * 60 * 24 * 7;
const AVATAR_SIZE = 320;

// Any photo the person picks becomes a small square JPEG, centred and cropped, before it leaves the device.
async function squareJpeg(file) {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  bmp.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Не удалось обработать фото'))), 'image/jpeg', 0.88));
}

async function signedAvatar(path) {
  if (!path) return '';
  const { data, error } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrl(path, AVATAR_LINK_SECONDS);
  return error ? '' : data.signedUrl;
}

// Same rows in the same order, field by field.
function same(a, b) {
  if (a.length !== b.length) return false;
  const sorted = [...a].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return sorted.every((x, i) => JSON.stringify(x) === JSON.stringify(b[i]));
}

// The server hands out at most 1000 rows per request; a year of bank statements is more, so read page by page.
const PAGE = 1000;
async function selectAll(table) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select('*').order('id').range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    rows.push(...data);
    if (data.length < PAGE) return { data: rows, error: null };
  }
}

function explain(error) {
  const m = error?.message || String(error);
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
  if (/JWT|token/i.test(m)) return 'Сессия истекла. Войдите ещё раз.';
  if (/budgets_user_id_category_key|duplicate key/i.test(m)) return 'Для этой категории бюджет уже есть — измените его.';
  return `Не удалось сохранить: ${m}`;
}

export function useData(user) {
  const [data, setData] = useState(EMPTY);
  const [profile, setProfile] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const results = await Promise.all([
        supabase.from('profiles').select('*').maybeSingle(),
        ...TABLES.map((t) => selectAll(t)),
      ]);
      const failed = results.find((r) => r.error);
      if (failed) throw failed.error;
      let prof = results[0].data;
      if (!prof) {
        const name = user.email.split('@')[0];
        // Upsert, not insert: two loads at once (a quick reload) must not both create the row.
        const w = await supabase.from('profiles').upsert({ user_id: user.id, name }, { onConflict: 'user_id', ignoreDuplicates: true });
        if (w.error) throw w.error;
        const r = await supabase.from('profiles').select('*').single();
        if (r.error) throw r.error;
        prof = r.data;
      }
      const next = {};
      TABLES.forEach((t, k) => { next[t] = results[k + 1].data.map((row) => clean(t, row)); });
      setProfile(prof);
      setData(next);
      setAvatarUrl(await signedAvatar(prof.avatar_path));
      setStatus('ready');
    } catch (e) {
      setError(explain(e).replace('Не удалось сохранить', 'Не удалось загрузить данные'));
      setStatus('failed');
    }
  }, [user.id, user.email]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  // Operations also arrive from outside the app (Telegram bot, auto-record from the phone):
  // re-read them quietly when the person comes back to the tab, and once a minute while it is open.
  useEffect(() => {
    const pull = async () => {
      if (document.visibilityState !== 'visible') return;
      const { data: rows, error: err } = await selectAll('transactions');
      if (err || !rows) return;
      const next = rows.map((r) => clean('transactions', r));
      // Nothing new: keep the same list, so the screen is not redrawn and its numbers do not re-animate.
      setData((d) => (same(d.transactions, next) ? d : { ...d, transactions: next }));
    };
    const id = setInterval(pull, 60_000);
    document.addEventListener('visibilitychange', pull);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', pull); };
  }, []);

  // Insert when the row has no id, update otherwise. Returns the saved row, or null on failure.
  const save = useCallback(async (table, row) => {
    const { id, user_id: _u, created_at: _c, ...fields } = row;
    const q = id
      ? supabase.from(table).update(fields).eq('id', id).select().single()
      : supabase.from(table).insert(fields).select().single();
    const { data: saved, error: err } = await q;
    if (err) { setError(explain(err)); return null; }
    const out = clean(table, saved);
    setData((d) => ({
      ...d,
      [table]: id ? d[table].map((r) => (r.id === id ? out : r)) : [...d[table], out],
    }));
    return out;
  }, []);

  // Many new rows in one request (a bank statement). Returns how many were saved, or 0 on failure.
  const saveMany = useCallback(async (table, rows) => {
    const { data: saved, error: err } = await supabase.from(table).insert(rows).select();
    if (err) { setError(explain(err)); return 0; }
    setData((d) => ({ ...d, [table]: [...d[table], ...saved.map((r) => clean(table, r))] }));
    return saved.length;
  }, []);

  // Several rows at once (repeats a bank statement revealed). Returns how many went, or 0 on failure.
  const removeMany = useCallback(async (table, ids) => {
    const { error: err } = await supabase.from(table).delete().in('id', ids);
    if (err) { setError(explain(err)); return 0; }
    const gone = new Set(ids);
    setData((d) => ({ ...d, [table]: d[table].filter((r) => !gone.has(r.id)) }));
    return ids.length;
  }, []);

  // The same change to several rows (one category for all of a seller's operations). Returns how many changed, or 0.
  const updateMany = useCallback(async (table, ids, patch) => {
    const { error: err } = await supabase.from(table).update(patch).in('id', ids);
    if (err) { setError(explain(err)); return 0; }
    const hit = new Set(ids);
    setData((d) => ({ ...d, [table]: d[table].map((r) => (hit.has(r.id) ? { ...r, ...patch } : r)) }));
    return ids.length;
  }, []);

  const remove = useCallback(async (table, id) => {
    const { error: err } = await supabase.from(table).delete().eq('id', id);
    if (err) { setError(explain(err)); return false; }
    setData((d) => ({
      ...d,
      [table]: d[table].filter((r) => r.id !== id),
      // An invoice's payment stays as an operation, but loses its link to the deleted invoice.
      ...(table === 'invoices' ? { transactions: d.transactions.map((t) => (t.invoice_id === id ? { ...t, invoice_id: null } : t)) } : {}),
    }));
    return true;
  }, []);

  const saveProfile = useCallback(async (patch) => {
    const { data: saved, error: err } = await supabase
      .from('profiles').update({ ...patch, updated_at: new Date().toISOString() })
      .eq('user_id', user.id).select().single();
    if (err) { setError(explain(err)); return null; }
    setProfile(saved);
    return saved;
  }, [user.id]);

  // Re-read the profile: the server functions change a few of its fields (Gemini key set, Telegram linked).
  const refreshProfile = useCallback(async () => {
    const { data: p } = await supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle();
    if (p) setProfile(p);
    return p;
  }, [user.id]);

  // Upload a new photo, point the profile at it, then drop the old file. Returns true on success.
  const setAvatar = useCallback(async (file) => {
    try {
      const blob = await squareJpeg(file);
      const path = `${user.id}/avatar-${Date.now()}.jpg`;
      const up = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const old = profile?.avatar_path;
      const saved = await saveProfile({ avatar_path: path });
      if (!saved) { await supabase.storage.from(AVATAR_BUCKET).remove([path]); return false; }
      if (old) await supabase.storage.from(AVATAR_BUCKET).remove([old]);
      setAvatarUrl(await signedAvatar(path));
      return true;
    } catch (e) {
      setError(/decode|image|source/i.test(e?.message || '') ? 'Не получилось открыть это фото. Выберите JPG, PNG или WEBP.' : explain(e));
      return false;
    }
  }, [user.id, profile, saveProfile]);

  const removeAvatar = useCallback(async () => {
    const old = profile?.avatar_path;
    const saved = await saveProfile({ avatar_path: null });
    if (!saved) return false;
    if (old) await supabase.storage.from(AVATAR_BUCKET).remove([old]);
    setAvatarUrl('');
    return true;
  }, [profile, saveProfile]);

  return { ...data, profile, avatarUrl, status, error, setError, reload: load, save, saveMany, remove, removeMany, updateMany, saveProfile, refreshProfile, setAvatar, removeAvatar };
}
