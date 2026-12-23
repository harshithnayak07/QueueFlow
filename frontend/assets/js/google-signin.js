async function setupGoogleSignIn(apiBase, finishSignIn, showError) {
  const slot = document.getElementById('gSignInBtn');
  const status = document.getElementById('googleStatus');
  let signingIn = false;

  async function receiveCredential({ credential }) {
    if (signingIn || !credential) return;
    signingIn = true;
    status.textContent = 'Signing in with Google…';
    try {
      const response = await fetch(`${apiBase}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_token: credential }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.access_token) {
        showError(data?.detail && typeof data.detail === 'string'
          ? data.detail : 'Google sign-in failed. Try again or continue with email.');
        return;
      }
      await finishSignIn(data.access_token);
    } catch (_) {
      showError('Could not complete Google sign-in. Try again or continue with email.');
    } finally {
      signingIn = false;
      status.textContent = '';
    }
  }

  try {
    const response = await fetch(`${apiBase}/api/auth/google/config`, {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Google configuration unavailable');
    const { client_id } = await response.json();
    if (!client_id) throw new Error('Google client ID unavailable');

    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(() => {
        script.remove();
        reject(new Error('Google Identity Services timed out'));
      }, 10000);
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = () => { clearTimeout(timer); resolve(); };
      script.onerror = () => { clearTimeout(timer); reject(new Error('Google Identity Services unavailable')); };
      document.head.append(script);
    });

    google.accounts.id.initialize({
      client_id,
      callback: receiveCredential,
      use_fedcm_for_button: true,
    });
    google.accounts.id.renderButton(slot, {
      theme: 'outline',
      size: 'large',
      shape: 'rectangular',
      text: 'continue_with',
      width: Math.min(slot.clientWidth, 400),
    });
    status.textContent = '';
  } catch (_) {
    status.textContent = 'Google sign-in is unavailable. You can continue with email.';
  }
}
