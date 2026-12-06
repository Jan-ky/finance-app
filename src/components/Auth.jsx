import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Eye, EyeOff } from 'lucide-react';
import { Field } from './ui.jsx';

// Password field with a button that shows or hides what was typed.
function PasswordInput({ id, value, onChange, autoComplete }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pw">
      <input id={id} type={shown ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} autoCapitalize="off" spellCheck={false} />
      <button type="button" className="ib" onClick={() => setShown(!shown)} aria-pressed={shown} aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'} title={shown ? 'Скрыть пароль' : 'Показать пароль'}>
        {shown ? <EyeOff className="i" aria-hidden="true" /> : <Eye className="i" aria-hidden="true" />}
      </button>
    </div>
  );
}

const ERR = [
  [/Invalid login credentials/i, 'Неверная почта или пароль.'],
  [/Email not confirmed/i, 'Почта ещё не подтверждена. Откройте письмо от Supabase и нажмите ссылку.'],
  [/already registered|already been registered/i, 'Такая почта уже зарегистрирована. Войдите или восстановите пароль.'],
  [/rate limit|too many/i, 'Слишком много попыток. Подождите несколько минут.'],
  [/not authorized/i, 'Сервер не может отправить письмо на этот адрес. Проверьте настройки почты в Supabase.'],
  [/Failed to fetch|network/i, 'Нет связи с сервером. Проверьте интернет.'],
];
const explain = (e) => ERR.find(([re]) => re.test(e.message))?.[1] ?? e.message;

export function Brand() {
  return (
    <div className="brand">
      <span className="logo">₸</span>
      <div><b>Мои финансы</b><small>деньги и дела</small></div>
    </div>
  );
}

export default function Auth() {
  const [mode, setMode] = useState('in'); // in | up | reset
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // [kind, text]

  const submit = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setMsg(['err', 'Введите почту, например name@mail.kz']); return; }
    if (mode !== 'reset' && password.length < 8) { setMsg(['err', 'Пароль — не короче 8 символов.']); return; }
    setBusy(true);
    setMsg(null);
    const redirect = window.location.origin + window.location.pathname;
    let r;
    if (mode === 'in') r = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (mode === 'up') r = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirect } });
    if (mode === 'reset') r = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect });
    setBusy(false);
    if (r.error) { setMsg(['err', explain(r.error)]); return; }
    // Supabase answers a repeated sign-up with success but sends no letter; an empty identities list gives it away.
    if (mode === 'up' && r.data.user && r.data.user.identities?.length === 0) {
      setMode('in');
      setMsg(['err', 'Эта почта уже зарегистрирована — письма не будет. Войдите со своим паролем или нажмите «Забыли пароль?».']);
      return;
    }
    if (mode === 'up' && !r.data.session) setMsg(['ok', 'Готово! Мы отправили письмо на почту — откройте его и подтвердите адрес, потом войдите.']);
    if (mode === 'reset') setMsg(['ok', 'Если такая почта есть, на неё придёт ссылка для нового пароля.']);
  };

  const go = (m) => { setMode(m); setMsg(null); };
  const title = { in: 'Вход', up: 'Регистрация', reset: 'Новый пароль' }[mode];

  return (
    <div className="auth">
      <form className="auth-card glass" onSubmit={submit} noValidate>
        <Brand />
        <div>
          <h1>{title}</h1>
          <p className="sub">
            {mode === 'reset'
              ? 'Пришлём ссылку, по которой можно задать новый пароль.'
              : 'Доходы, расходы, счета и дела — в одном месте, с любого устройства.'}
          </p>
        </div>
        {mode !== 'reset' && (
          <div className="seg" role="group" aria-label="Вход или регистрация">
            <button type="button" aria-pressed={mode === 'in'} onClick={() => go('in')}>Вход</button>
            <button type="button" aria-pressed={mode === 'up'} onClick={() => go('up')}>Регистрация</button>
          </div>
        )}
        <Field id="au-email" label="Почта">
          <input id="au-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {mode !== 'reset' && (
          <Field id="au-pass" label="Пароль" hint={mode === 'up' ? 'Не короче 8 символов' : undefined}>
            <PasswordInput
              id="au-pass" value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            />
          </Field>
        )}
        {msg && <p className={msg[0] === 'err' ? 'err' : 'okm'} role="status">{msg[1]}</p>}
        <button type="submit" className="btn pri wide" disabled={busy}>
          {busy ? 'Подождите…' : { in: 'Войти', up: 'Создать аккаунт', reset: 'Отправить ссылку' }[mode]}
        </button>
        {mode === 'in' && <button type="button" className="lnk" onClick={() => go('reset')}>Забыли пароль?</button>}
        {mode === 'reset' && <button type="button" className="lnk" onClick={() => go('in')}>Вернуться ко входу</button>}
      </form>
    </div>
  );
}

// Shown after the person follows a password-reset link.
export function NewPassword({ onDone }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 8) { setErr('Пароль — не короче 8 символов.'); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setErr(explain(error)); else onDone();
  };
  return (
    <div className="auth">
      <form className="auth-card glass" onSubmit={submit} noValidate>
        <Brand />
        <h1>Новый пароль</h1>
        <Field id="np-pass" label="Пароль" error={err} hint="Не короче 8 символов">
          <PasswordInput id="np-pass" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button type="submit" className="btn pri wide" disabled={busy}>{busy ? 'Сохраняю…' : 'Сохранить пароль'}</button>
      </form>
    </div>
  );
}
