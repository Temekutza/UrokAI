import { useState, type FormEvent } from 'react';
import { saveSessionToken } from '../shared/backend';
import { roleLabels, type UserRole } from './demoAccounts';
import { OutlineIcon } from '../shared/OutlineIcon';
import styles from './LoginScreen.module.css';

const roleOrder: readonly UserRole[] = ['teacher', 'student'];

export function LoginScreen({ onSuccess }: {
  onSuccess: (account: { role: UserRole }) => void;
}) {
  const [role, setRole] = useState<UserRole>('teacher');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const signIn = async (nextRole: UserRole, nextLogin: string, nextPassword: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole, login: nextLogin, password: nextPassword }),
      });
      const body = await response.json().catch(() => null) as { detail?: string; token?: string } | null;
      if (!response.ok) {
        setError(typeof body?.detail === 'string' ? body.detail : 'Не удалось войти.');
        return;
      }
      if (typeof body?.token === 'string') saveSessionToken(body.token);
      onSuccess({ role: nextRole });
    } catch {
      setError('Сервер авторизации не отвечает.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const normalizedLogin = login.trim();
    if (!normalizedLogin || !password) {
      setError('Введите e-mail или телефон и пароль.');
      return;
    }
    void signIn(role, normalizedLogin, password);
  };

  return (
    <main className={styles.screen}>
      <section className={styles.card} aria-labelledby="login-title">
        <div className={styles.welcome}>
          <p className={styles.brand}><span className={styles.brand__mark} aria-hidden="true"><OutlineIcon name="book" size={31} /></span>UrokAI</p>
          <h1 id="login-title">Добро пожаловать<br />в UrokAI</h1>
          <p>Войдите в систему и выберите роль для продолжения</p>
        </div>
        <form className={styles.form} onSubmit={submit} aria-busy={busy}>
          <fieldset className={styles.roles}>
            <legend>Ваша роль</legend>
            <div>
              {roleOrder.map((item) => (
                <button key={item} type="button" aria-pressed={role === item} disabled={busy}
                  onClick={() => { setRole(item); setError(''); setNotice(''); }}>
                  <OutlineIcon name={item === 'teacher' ? 'graduation' : item === 'student' ? 'person' : 'users'} size={16} />
                  {roleLabels[item]}
                </button>
              ))}
            </div>
          </fieldset>
          <label>E-mail или телефон
            <span><OutlineIcon name="mail" size={16} /><input value={login} disabled={busy}
              onChange={(event) => { setLogin(event.currentTarget.value); setError(''); }}
              placeholder="Введите e-mail или телефон" autoComplete="username" required /></span>
          </label>
          <label>Пароль
            <span>
              <OutlineIcon name="lock" size={16} />
              <input type={shown ? 'text' : 'password'} value={password} disabled={busy}
                aria-label="Пароль"
                onChange={(event) => { setPassword(event.currentTarget.value); setError(''); }}
                placeholder="Введите пароль" autoComplete="current-password" required />
              <button type="button" disabled={busy} aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'}
                onClick={() => setShown((value) => !value)}><OutlineIcon name="eye" size={16} /></button>
            </span>
          </label>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          <button className={styles.submit} type="submit" disabled={busy}>{busy ? 'Входим…' : 'Войти'}</button>
          <button className={styles.link} type="button" disabled={busy}
            onClick={() => { setError(''); setNotice('Восстановление пароля пока недоступно. Обратитесь к администратору школы.'); }}>
            Забыли пароль?
          </button>
          <p className={styles.register}>Нет аккаунта? <button type="button" disabled={busy}
            onClick={() => { setError(''); setNotice('Самостоятельная регистрация пока закрыта. Обратитесь к администратору школы.'); }}>
            Зарегистрироваться
          </button></p>
        </form>
      </section>
    </main>
  );
}
