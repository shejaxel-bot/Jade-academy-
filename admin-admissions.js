(() => {
  const API = (window.JAXE_API_URL || '').replace(/\/$/, '');
  const token = localStorage.getItem('token');
  let account = null;
  try { account = JSON.parse(localStorage.getItem('user') || 'null'); } catch {}
  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let classes = [];
  let applicationPage = 1;
  let applicationTotal = 0;
  const applicationPageSize = 25;

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    location.replace('index.html?portal=admin');
  }
  if (!token || !account || account.role !== 'admin') {
    logout();
    return;
  }
  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', 'Bearer ' + token);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(API + path, { ...options, headers });
    const data = await response.json().catch(() => ({ success: false, message: 'Invalid API response.' }));
    if (response.status === 401) { logout(); throw new Error('Your session expired. Sign in again.'); }
    if (!response.ok || !data.success) throw new Error(data.message || 'The request failed.');
    return data;
  }
  function show(id, text, type = 'error') {
    const element = $(id);
    element.textContent = text;
    element.className = 'message show ' + type;
  }
  function clear(id) { $(id).className = 'message'; $(id).textContent = ''; }
  function classOptions(section, selected = '') {
    const matches = classes.filter((item) => !section || item.section === section);
    return '<option value="">Choose a class</option>' + matches.map((item) =>
      '<option value="' + Number(item.id) + '"' + (String(item.id) === String(selected) ? ' selected' : '') + '>' +
      esc(item.name) + ' · ' + esc(item.section) + ' · ' + esc(item.academic_year) + '</option>'
    ).join('');
  }
  async function loadClasses() {
    const result = await api('/api/classes');
    classes = result.data || [];
    $('directClass').innerHTML = classOptions('');
  }
  function setupLink(tokenValue) {
    const url = new URL('pages/account-setup.html', location.href);
    url.searchParams.set('token', tokenValue);
    return url.href;
  }
  function showSetup(data) {
    const parts = [];
    if (data.student) {
      parts.push('<div><b>Student login code:</b> <code>' + esc(data.student.user_code) + '</code><br><b>Student:</b> ' + esc(data.student.full_name) + '</div>');
      parts.push('<div><b>Student password setup:</b><br><a target="_blank" rel="noopener" href="' + esc(setupLink(data.student.setup_token)) + '">' + esc(setupLink(data.student.setup_token)) + '</a></div>');
    }
    if (data.parent && data.parent.setup_token) {
      parts.push('<div><b>Parent login code:</b> <code>' + esc(data.parent.user_code) + '</code><br><b>Parent password setup:</b><br><a target="_blank" rel="noopener" href="' + esc(setupLink(data.parent.setup_token)) + '">' + esc(setupLink(data.parent.setup_token)) + '</a></div>');
    } else if (data.parent) {
      parts.push('<div><b>Parent account:</b> Existing active parent account linked (' + esc(data.parent.user_code) + '). No new parent setup link was needed.</div>');
    }
    $('setupResultBody').innerHTML = '<div class="notice">These one-time links are displayed only in this response. Share each link privately with the intended account holder. Do not post the links publicly.</div><div class="setup-links">' + parts.join('') + '</div>';
    $('setupResult').classList.remove('hidden');
    $('setupResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  async function loadApplications() {
    clear('applicationsMessage');
    $('applicationRows').innerHTML = '<tr><td colspan="7">Loading applications…</td></tr>';
    try {
      const status = $('statusFilter').value;
      const result = await api('/api/admissions/applications?page=' + applicationPage + '&limit=' + applicationPageSize + (status ? '&status=' + encodeURIComponent(status) : ''));
      applicationTotal = result.total || 0;
      const pages = Math.max(1, Math.ceil(applicationTotal / applicationPageSize));
      $('applicationPageInfo').textContent = 'Page ' + applicationPage + ' of ' + pages + ' · ' + applicationTotal + ' applications';
      $('applicationPrev').disabled = applicationPage <= 1;
      $('applicationNext').disabled = applicationPage >= pages;
      if (!result.data.length) {
        $('applicationRows').innerHTML = '<tr><td colspan="7">No applications found.</td></tr>';
        return;
      }
      $('applicationRows').innerHTML = result.data.map((app) => {
        const studentName = [app.student_first_name, app.student_middle_name, app.student_last_name].filter(Boolean).join(' ');
        const placement = esc(app.requested_section) + (app.requested_class ? '<br><small>' + esc(app.requested_class) + '</small>' : '');
        const status = '<span class="badge ' + esc(app.status) + '">' + esc(app.status.replace('_', ' ')) + '</span>';
        const locked = ['accepted', 'rejected', 'withdrawn'].includes(app.status);
        const controls = locked ? '<span class="notice">Decision recorded</span>' :
          '<div class="stack"><select id="class-' + Number(app.id) + '">' + classOptions(app.requested_section) + '</select><textarea id="notes-' + Number(app.id) + '" maxlength="2000" placeholder="Review note / rejection reason"></textarea></div>';
        const actions = locked ? '' :
          '<div class="actions"><button class="btn" data-action="review" data-id="' + Number(app.id) + '">Mark review</button><button class="btn red" data-action="reject" data-id="' + Number(app.id) + '">Reject</button><button class="btn gold" data-action="approve" data-id="' + Number(app.id) + '">Approve</button></div>';
        return '<tr><td><b>' + esc(app.application_number) + '</b><br><small>' + esc(String(app.created_at || '').slice(0, 10)) + '</small></td>' +
          '<td><b>' + esc(studentName) + '</b><br><small>DOB: ' + esc(app.date_of_birth) + ' · ' + esc(app.gender) + '</small></td>' +
          '<td>' + esc(app.parent_full_name) + '<br><small>' + esc(app.parent_email) + '<br>' + esc(app.parent_phone) + '</small></td>' +
          '<td>' + placement + '</td><td>' + status + '</td><td>' + controls + '</td><td>' + actions + '</td></tr>';
      }).join('');
    } catch (error) {
      $('applicationRows').innerHTML = '<tr><td colspan="7">Applications could not be loaded.</td></tr>';
      show('applicationsMessage', error.message);
    }
  }
  $('applicationRows').addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const id = Number(button.dataset.id);
    const action = button.dataset.action;
    const notes = $('notes-' + id)?.value.trim() || '';
    button.disabled = true;
    try {
      if (action === 'review') {
        await api('/api/admissions/applications/' + id + '/review', { method: 'PATCH', body: JSON.stringify({ status: 'under_review', review_notes: notes }) });
        show('applicationsMessage', 'Application marked as under review.', 'success');
      } else if (action === 'reject') {
        if (!notes) throw new Error('Enter a reason before rejecting this application.');
        if (!confirm('Reject this admission application?')) return;
        await api('/api/admissions/applications/' + id + '/review', { method: 'PATCH', body: JSON.stringify({ status: 'rejected', review_notes: notes }) });
        show('applicationsMessage', 'Application rejected.', 'success');
      } else if (action === 'approve') {
        const classId = $('class-' + id)?.value;
        if (!classId) throw new Error('Choose a class in the same section before approving.');
        if (!confirm('Approve this application and create student and parent account records?')) return;
        const result = await api('/api/admissions/applications/' + id + '/approve', {
          method: 'POST', body: JSON.stringify({ class_id: Number(classId), review_notes: notes }),
        });
        showSetup(result);
        show('applicationsMessage', 'Application approved and student registration created.', 'success');
      }
      await loadApplications();
    } catch (error) {
      show('applicationsMessage', error.message);
    } finally {
      button.disabled = false;
    }
  });
  $('directSection').addEventListener('change', () => {
    $('directClass').innerHTML = classOptions($('directSection').value);
  });
  $('directForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!$('directForm').reportValidity()) return;
    clear('directMessage');
    $('registerButton').disabled = true;
    $('registerButton').textContent = 'Registering…';
    const payload = Object.fromEntries(new FormData($('directForm')).entries());
    payload.class_id = Number(payload.class_id);
    try {
      const result = await api('/api/admissions/students', { method: 'POST', body: JSON.stringify(payload) });
      showSetup(result);
      show('directMessage', 'Student registered successfully. Share the setup links privately.', 'success');
      $('directForm').reset();
      $('directClass').innerHTML = classOptions('');
    } catch (error) {
      show('directMessage', error.message);
    } finally {
      $('registerButton').disabled = false;
      $('registerButton').textContent = 'Create student registration';
    }
  });
  document.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach((item) => item.classList.toggle('active', item === button));
    $('applicationsPanel').classList.toggle('hidden', button.dataset.tab !== 'applications');
    $('directPanel').classList.toggle('hidden', button.dataset.tab !== 'direct');
  }));
  $('reissueForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    clear('reissueMessage');
    const button = $('reissueButton');
    button.disabled = true;
    button.textContent = 'Creating link…';
    const payload = Object.fromEntries(new FormData($('reissueForm')).entries());
    try {
      const result = await api('/api/admissions/accounts/setup-link', {
        method: 'POST', body: JSON.stringify({ user_code: payload.user_code.trim() }),
      });
      const link = setupLink(result.setup_token);
      $('setupResultBody').innerHTML =
        '<div class="notice">Fresh one-time setup link for ' + esc(result.role) + ' account <b>' + esc(result.user_code) +
        '</b>. The previous unused link is now invalid. Share this link privately.</div><div class="setup-links"><a target="_blank" rel="noopener" href="' +
        esc(link) + '">' + esc(link) + '</a></div>';
      $('setupResult').classList.remove('hidden');
      $('setupResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
      show('reissueMessage', 'A fresh setup link was created.', 'success');
      $('reissueForm').reset();
    } catch (error) {
      show('reissueMessage', error.message);
    } finally {
      button.disabled = false;
      button.textContent = 'Create a fresh setup link';
    }
  });
  $('reloadApplications').addEventListener('click', loadApplications);
  $('statusFilter').addEventListener('change', () => { applicationPage = 1; loadApplications(); });
  $('applicationPrev').addEventListener('click', () => { if (applicationPage > 1) { applicationPage -= 1; loadApplications(); } });
  $('applicationNext').addEventListener('click', () => { if (applicationPage * applicationPageSize < applicationTotal) { applicationPage += 1; loadApplications(); } });
  $('refreshAll').addEventListener('click', async () => {
    try { await loadClasses(); await loadApplications(); show('globalMessage', 'Admissions workspace refreshed.', 'success'); }
    catch (error) { show('globalMessage', error.message); }
  });

  loadClasses().then(loadApplications).catch((error) => show('globalMessage', error.message));
})();