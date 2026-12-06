import { supabase } from './supabase.js';

// One door to the server function that holds the person's Gemini key and talks to Telegram.
export const callAi = (action, body = {}) => call('ai', action, body);
// The personal link a phone posts bank payments to (auto-record).
export const callHook = (action, body = {}) => call('hook', action, body);

async function call(fn, action, body) {
  const { data, error } = await supabase.functions.invoke(fn, { body: { action, ...body } });
  if (error) {
    let message = 'Сервер не ответил. Проверьте интернет и попробуйте ещё раз.';
    let code = '';
    try {
      const j = await error.context?.json?.();
      if (j?.error) { message = j.error; code = j.code || ''; }
    } catch { /* not JSON */ }
    const e = new Error(message);
    e.code = code;
    throw e;
  }
  return data;
}

// A photo shrunk to at most `max` px on its long side, as base64 JPEG: small enough to send quickly.
export function shrinkImage(file, max = 1600) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve({ mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не получилось открыть фото. Выберите JPG, PNG или WEBP.')); };
    img.src = url;
  });
}
