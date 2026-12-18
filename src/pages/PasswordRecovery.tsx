import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ERROR_MESSAGES } from '../api/errorMessages';
import { apiErrorMessage } from '../api/http';
import { authApi } from '../api/securityApi';
import { useAuthStore } from '../stores/authStore';

const inputClass = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none';
const buttonClass = 'w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60';
const linkClass = 'font-medium text-emerald-700 hover:underline';
const passwordHint = 'Usa al menos 15 caracteres y un máximo de 72 bytes.';

/**
 * Presenta la solicitud por correo y la confirmación de recuperación.
 * @param props Modo de recuperación definido por la ruta pública.
 * @author DarwinG
 */
export default function PasswordRecovery({ mode }: { mode: 'request' | 'reset' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');
  const isReset = mode === 'reset';
  const hasToken = /^[A-Za-z0-9_-]{43}$/.test(token);

  useEffect(() => {
    if (isReset && location.hash) {
      void navigate(location.pathname, { replace: true });
    }
  }, [isReset, location.hash, location.pathname, navigate]);

  /**
   * Valida los campos del formulario y completa la operación solicitada.
   * @param event Envío del formulario de correo o de la nueva contraseña.
   */
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError('');

    if (isReset) {
      if (!hasToken) return;
      if (password.trim().length === 0 || new TextEncoder().encode(password).length > 72) {
        setError(passwordHint);
        return;
      }
      if (password !== confirmation) {
        setError('Las contraseñas deben coincidir.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isReset) {
        await authApi.resetPassword(token, password);
        setPassword('');
        setConfirmation('');
        setToken('');
        void useAuthStore.getState().revalidate().catch(() => {});
      } else {
        await authApi.forgotPassword(email);
      }
      setCompleted(true);
    } catch (cause) {
      const message = apiErrorMessage(cause);
      if (message === ERROR_MESSAGES.PASSWORD_RESET_TOKEN_INVALID) {
        setPassword('');
        setConfirmation('');
        setToken('');
      }
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 sm:p-12">
      <section className="w-full max-w-md space-y-6 rounded-2xl border border-slate-100 bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-bold text-slate-800">
          {isReset ? 'Restablecer contraseña' : 'Recuperar contraseña'}
        </h1>
        {completed ? (
          <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
            {isReset
              ? 'Tu contraseña se actualizó. Ya puedes iniciar sesión con la nueva contraseña.'
              : 'Si el correo está asociado a una cuenta habilitada, recibirás un enlace. Revisa también la carpeta de correo no deseado.'}
          </p>
        ) : isReset && !hasToken ? (
          <div className="space-y-3 text-sm">
            <p role="alert" className="text-red-700">{error || ERROR_MESSAGES.PASSWORD_RESET_TOKEN_INVALID}</p>
            <Link className={linkClass} to="/recuperar-contrasena" replace>Solicitar un enlace nuevo</Link>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit} aria-busy={submitting}>
            {isReset ? (
              <>
                <p id="password-reset-hint" className="text-sm text-slate-600">{passwordHint}</p>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-slate-700" htmlFor="reset-password">Nueva contraseña</label>
                  <input id="reset-password" className={inputClass} type="password" autoComplete="new-password"
                    minLength={15} maxLength={72} required aria-describedby="password-reset-hint"
                    value={password} onChange={(event) => setPassword(event.target.value)} />
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-slate-700" htmlFor="confirm-reset-password">Confirmar contraseña</label>
                  <input id="confirm-reset-password" className={inputClass} type="password" autoComplete="new-password"
                    required maxLength={72} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700" htmlFor="recovery-email">Correo electrónico</label>
                <input id="recovery-email" className={inputClass} type="email" autoComplete="email" required
                  maxLength={120} value={email} onChange={(event) => setEmail(event.target.value)} />
              </div>
            )}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button className={buttonClass} disabled={submitting} type="submit">
              {isReset
                ? (submitting ? 'Guardando…' : 'Guardar nueva contraseña')
                : (submitting ? 'Enviando…' : 'Enviar enlace')}
            </button>
          </form>
        )}
        <Link className={`${linkClass} inline-block text-sm`} to="/login" replace>Volver al inicio de sesión</Link>
      </section>
    </main>
  );
}
