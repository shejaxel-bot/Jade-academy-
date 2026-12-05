(() => {
  const root = document.getElementById('dashboardApp');
  if (!root) return;

  const role = root.dataset.role;
  const roleNames = { student: 'Student', parent: 'Parent', teacher: 'Teacher' };
  const token = localStorage.getItem('token');
  let user = null;
  try { user = JSON.parse(localStorage.getItem('user') || 'null'); } catch { user = null; }

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const money = value => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const apiBase = (window.JAXE_API_URL || '').replace(/\/$/, '');

  function signOut() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    location.replace('../index.html?portal=' + encodeURIComponent(role));
  }

  if (!token || !user || user.role !== role) {
    signOut();
    return;
  }

  root.innerHTML = `
    <header class="dash-header">
      <a class="dash-brand" href="../index.html"><img src="../Jaxe logo.png" alt="Jaxe Academy"><span><b>Jaxe Academy</b><small>Uburezi Buzira Inenge</small></span></a>
      <div class="dash-user"><span>Signed in as <b>${escapeHtml(user.full_name || roleNames[role])}</b></span><button class="btn outline" id="signOut">Sign out</button></div>
    </header>
    <main class="dash-main">
      <section class="dash-welcome"><div><span class="eyebrow">${roleNames[role]} portal</span><h1>Welcome back, ${escapeHtml((user.full_name || '').split(' ')[0] || roleNames[role])}.</h1><p>Your school information and learning space, all in one place.</p></div><div class="welcome-mark">JA</div></section>
      <div class="dash-status" id="dashStatus" role="status" aria-live="polite">Loading your information…</div>
      <section class="dash-content" id="dashContent"></section>
    </main>
    <footer class="dash-footer">© 2026 Jaxe Academy · Kigali, Rwanda</footer>`;
  document.getElementById('signOut').addEventListener('click', signOut);

  async function api(path, options = {}) {
    const response = await fetch(apiBase + path, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: 'Bearer ' + token,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) { signOut(); throw new Error('Your session has expired. Please sign in again.'); }
    if (!response.ok || data.success === false) throw new Error(data.message || 'The request could not be completed.');
    return data;
  }

  const status = (message, isError = false) => {
    const el = document.getElementById('dashStatus');
    el.textContent = message;
    el.classList.toggle('error', isError);
  };
  const panel = (title, body) => `<section class="dash-panel"><div class="panel-title"><h2>${title}</h2></div>${body}</section>`;
  const stat = (label, value, hint = '') => `<article class="stat-card"><span>${label}</span><strong>${value}</strong><small>${hint}</small></article>`;
  const empty = message => `<p class="empty-state">${escapeHtml(message)}</p>`;

  async function loadStudent() {
    const [profileResult, gradesResult, attendanceResult, feesResult] = await Promise.allSettled([
      api('/api/students/me'),
      api('/api/grades/me'),
      api('/api/students/me/attendance'),
      api('/api/fees/me')
    ]);
    const profile = profileResult.status === 'fulfilled' ? profileResult.value.data : null;
    const grades = gradesResult.status === 'fulfilled' ? gradesResult.value.data : {};
    const attendance = attendanceResult.status === 'fulfilled' ? attendanceResult.value.data || [] : [];
    const feeStatement = feesResult.status === 'fulfilled' ? feesResult.value.statement : null;
    const groups = Object.values(grades || {});
    const recentGrades = groups.flatMap(g => g.subjects || []).slice(0, 8);
    const gradeRows = recentGrades.length ? recentGrades.map(g => `<tr><td>${escapeHtml(g.subject)}</td><td>${escapeHtml(g.term)}</td><td>${escapeHtml(g.total_score)}</td><td><b>${escapeHtml(g.grade_letter)}</b></td></tr>`).join('') : '';
    const attendanceRows = attendance.slice(0, 8).map(a => `<tr><td>${escapeHtml(a.date)}</td><td>${escapeHtml(a.status)}</td><td>${escapeHtml(a.notes || '—')}</td></tr>`).join('');
    const summary = feeStatement?.summary;
    document.getElementById('dashContent').innerHTML =
      `<div class="stats-grid">${stat('Class', profile?.class_name || 'Not assigned', profile?.section || '')}${stat('Registration', profile?.reg_number || '—', 'Student record')}${stat('Attendance records', attendance.length, 'Recorded entries')}${stat('Fee balance', summary ? money(summary.total_balance) + ' RWF' : 'Unavailable', summary?.status || 'Ask the school office')}</div>` +
      panel('My profile', profile ? `<dl class="details-grid"><div><dt>Full name</dt><dd>${escapeHtml(profile.full_name)}</dd></div><div><dt>School email</dt><dd>${escapeHtml(profile.email || '—')}</dd></div><div><dt>Class</dt><dd>${escapeHtml(profile.class_name || 'Not assigned')}</dd></div><div><dt>Academic year</dt><dd>${escapeHtml(profile.academic_year || '—')}</dd></div></dl>` : empty(profileResult.status === 'rejected' ? profileResult.reason.message : 'Your profile is not available.')) +
      panel('Recent grades', gradeRows ? `<div class="table-wrap"><table><thead><tr><th>Subject</th><th>Term</th><th>Score</th><th>Grade</th></tr></thead><tbody>${gradeRows}</tbody></table></div>` : empty(gradesResult.status === 'rejected' ? gradesResult.reason.message : 'No grades have been published yet.')) +
      panel('Recent attendance', attendanceRows ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Status</th><th>Note</th></tr></thead><tbody>${attendanceRows}</tbody></table></div>` : empty(attendanceResult.status === 'rejected' ? attendanceResult.reason.message : 'No attendance records are available yet.'));
    status('Your school information has been loaded. Some sections may be unavailable until the school publishes records.');
  }

  async function loadParent() {
    const result = await api('/api/parents/me/students');
    const students = result.data || [];
    if (!students.length) {
      document.getElementById('dashContent').innerHTML = panel('Linked student profiles', empty('No student profile is currently linked to this parent account. Please contact the school office.'));
      status('Your account is active, but no linked student profiles were found.');
      return;
    }
    const cards = await Promise.all(students.map(async student => {
      const [attendance, grades, fees] = await Promise.allSettled([
        api('/api/attendance/student/' + student.id + '/summary'),
        api('/api/grades/student/' + student.id),
        api('/api/fees/student/' + student.id)
      ]);
      const attendanceSummary = attendance.status === 'fulfilled' ? attendance.value.summary : null;
      const feeSummary = fees.status === 'fulfilled' ? fees.value.statement?.summary : null;
      const gradeGroups = grades.status === 'fulfilled' ? Object.values(grades.value.data || {}) : [];
      const gradeCount = gradeGroups.reduce((count, group) => count + (group.subjects || []).length, 0);
      return `<article class="child-card"><div class="child-heading"><div><span class="eyebrow">Linked student</span><h3>${escapeHtml(student.full_name)}</h3></div><span class="status-pill">${escapeHtml(student.status || 'Active')}</span></div><dl class="details-grid"><div><dt>Registration</dt><dd>${escapeHtml(student.reg_number)}</dd></div><div><dt>Class</dt><dd>${escapeHtml(student.class_name || 'Not assigned')}</dd></div><div><dt>Academic year</dt><dd>${escapeHtml(student.academic_year || '—')}</dd></div><div><dt>Attendance rate</dt><dd>${escapeHtml(attendanceSummary?.attendance_rate || 'Not available')}</dd></div><div><dt>Published grade entries</dt><dd>${gradeCount}</dd></div><div><dt>Outstanding fees</dt><dd>${feeSummary ? money(feeSummary.total_balance) + ' RWF' : 'Not available'}</dd></div></dl></article>`;
    }));
    document.getElementById('dashContent').innerHTML = panel('Your children', `<div class="child-list">${cards.join('')}</div>`);
    status(students.length + ' linked student profile(s) loaded.');
  }

  async function loadTeacher() {
    const result = await api('/api/classes');
    const classes = result.data || [];
    if (!classes.length) {
      document.getElementById('dashContent').innerHTML = panel('My teaching classes', empty('No classes are currently assigned to your account.'));
      status('No assigned classes were found.');
      return;
    }
    const cards = await Promise.all(classes.map(async cls => {
      const [students, subjects] = await Promise.allSettled([
        api('/api/grades/classes/' + cls.id + '/students'),
        api('/api/grades/classes/' + cls.id + '/subjects')
      ]);
      const studentRows = students.status === 'fulfilled' ? students.value.data || [] : [];
      const subjectRows = subjects.status === 'fulfilled' ? subjects.value.data || [] : [];
      const subjectList = subjectRows.map(s => escapeHtml(s.name) + (s.teacher_name ? ' · ' + escapeHtml(s.teacher_name) : '')).join(', ');
      return `<article class="class-card"><div class="child-heading"><div><span class="eyebrow">${escapeHtml(cls.section)}</span><h3>${escapeHtml(cls.name)}</h3></div><span class="status-pill">${studentRows.length} learners</span></div><p class="muted-line">Academic year: ${escapeHtml(cls.academic_year)}</p><p class="muted-line">Subjects: ${subjectList || (subjects.status === 'rejected' ? escapeHtml(subjects.reason.message) : 'No subject assignments listed')}</p><div class="student-chips">${studentRows.map(s => '<span>' + escapeHtml(s.student_name) + ' · ' + escapeHtml(s.reg_number) + '</span>').join('') || empty(students.status === 'rejected' ? students.reason.message : 'No students in this class.')}</div></article>`;
    }));
    document.getElementById('dashContent').innerHTML = panel('My teaching classes', `<div class="class-list">${cards.join('')}</div>`) +
      panel('Teaching tools', '<p class="muted-line">Use the class and subject assignments above to confirm your teaching groups. Grade entry and attendance recording remain available through the school administration workflow.</p>');
    status(classes.length + ' assigned class(es) loaded.');
  }

  const loaders = { student: loadStudent, parent: loadParent, teacher: loadTeacher };
  (loaders[role] || (() => Promise.reject(new Error('Unsupported portal role.'))))()
    .catch(error => status(error.message, true));
})();