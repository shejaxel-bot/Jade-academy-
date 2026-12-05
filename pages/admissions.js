(() => {
  const API = (window.JAXE_API_URL || '').replace(/\/$/, '');
  const form = document.getElementById('admissionForm');
  const message = document.getElementById('formMessage');
  const button = document.getElementById('submitButton');

  function showMessage(text, type) {
    message.textContent = text;
    message.className = 'message show ' + type;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    button.disabled = true;
    button.textContent = 'Submitting…';
    message.className = 'message';
    const payload = Object.fromEntries(new FormData(form).entries());
    try {
      const response = await fetch(API + '/api/admissions/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.message || 'Your application could not be submitted.');
      form.reset();
      showMessage('Application received successfully. Your reference number is ' + data.application_number + '. Please keep it and wait for the school to contact you.', 'success');
    } catch (error) {
      showMessage(error.message || 'A network error occurred. Please try again.', 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Submit application';
    }
  });
})();