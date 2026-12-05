(() => {
  const API = (window.JAXE_API_URL || '').replace(/\/$/, '');
  const token = new URLSearchParams(location.search).get('token') || '';
  const form = document.getElementById('setupForm');
  const message = document.getElementById('message');
  const button = document.getElementById('submitButton');

  function show(text, type) {
    message.textContent = text;
    message.className = 'message show ' + type;
  }

  if (!/^[a-f0-9]{64}$/.test(token)) {
    form.hidden = true;
    show('This setup link is missing or invalid. Please contact the school office for a new link.', 'error');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = document.getElementById('password').value;
    const confirm = document.getElementById('confirm').value;
    if (password.length < 10) return show('Use a password with at least 10 characters.', 'error');
    if (password !== confirm) return show('The passwords do not match.', 'error');
    button.disabled = true;
    button.textContent = 'Activating…';
    try {
      const response = await fetch(API + '/api/auth/complete-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.message || 'Account activation failed.');
      form.hidden = true;
      history.replaceState({}, document.title, location.pathname);
      show('Your account is active. Your sign-in code is ' + data.user_code + '. Return to the website and sign in as ' + data.role + ' using this code and your new password.', 'success');
    } catch (error) {
      show(error.message || 'A network error occurred. Please contact the school office.', 'error');
      button.disabled = false;
      button.textContent = 'Activate account';
    }
  });
})();