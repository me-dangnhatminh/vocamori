import { errorMessage, t, translateFixedUi, type UiLanguage } from '@vocamori/shared';
import { requestRuntimeMessage } from '../../platform/messaging';

export function mountAccount(language: () => UiLanguage, reload: () => Promise<void>, signal: AbortSignal) {
  const $ = (id: string) => document.getElementById(id)!;
  const form = $('auth-form') as HTMLFormElement;
  const status = $('account-status');
  const ui = (s: string) => translateFixedUi(s, language());
  let revision = 0;
  let busy = false;
  function display(email?: string, count = 0) {
    $('signed-in').hidden = !email;
    $('signed-out').hidden = !!email;
    $('sync-status-label').textContent = email || ui('Local only');
    $('account-email').textContent = email || '';
    $('local-words-choice').hidden = !count;
    $('local-words-message').textContent = count
      ? t(language(), 'localWordsPrompt', { count, email: email || '' })
      : '';
  }
  async function refresh(clear = false) {
    if (clear) {
      display();
      form.reset();
      status.textContent = '';
    }
    const request = ++revision;
    try {
      const state = await requestRuntimeMessage<{ email?: string; localWordCount?: number }>({ type: 'auth-state' });
      if (request === revision && !signal.aborted) display(state.email, state.localWordCount);
    } catch (error) {
      if (request === revision) status.textContent = ui(errorMessage(error));
    }
  }
  async function run(type: 'sign-in' | 'sign-up' | 'sign-out' | 'resolve-local-words', choice?: 'keep' | 'import') {
    const credentials = type === 'sign-in' || type === 'sign-up';
    if (busy || (credentials && !form.reportValidity())) return;
    busy = true;
    const buttons = document.querySelectorAll<HTMLButtonElement>('#signed-in button,#auth-form button');
    buttons.forEach((button) => (button.disabled = true));
    status.textContent = ui('Connecting…');
    const password = $('password') as HTMLInputElement;
    try {
      const result = await requestRuntimeMessage<{ confirmationRequired?: boolean }>({
        type,
        ...(credentials
          ? { email: ($('email') as HTMLInputElement).value.trim(), password: password.value }
          : { choice }),
      });
      password.value = '';
      status.textContent = result.confirmationRequired
        ? ui('Check your email to confirm the account, then sign in.')
        : '';
      if (!result.confirmationRequired) {
        await refresh();
        await reload();
      }
    } catch (error) {
      status.textContent = ui(errorMessage(error));
    } finally {
      busy = false;
      buttons.forEach((button) => (button.disabled = false));
    }
  }
  form.addEventListener(
    'submit',
    (e) => {
      e.preventDefault();
      void run('sign-in');
    },
    { signal },
  );
  $('sign-up').addEventListener('click', () => void run('sign-up'), { signal });
  $('sign-out').addEventListener('click', () => void run('sign-out'), { signal });
  for (const choice of ['import', 'keep'] as const)
    $(choice + '-local-words').addEventListener('click', () => void run('resolve-local-words', choice), { signal });
  $('account-errors').addEventListener('click', () => $('inspect-sync').click(), { signal });
  return refresh;
}
