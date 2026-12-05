(() => {
  const API = (window.JAXE_API_BASE_URL || '').replace(/\/$/, '');
  const token = () => localStorage.getItem('token') || sessionStorage.getItem('jaxe_library_token');
  const user = () => { try { return JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('jaxe_library_user') || 'null'); } catch { return null; } };
  const api = async (path, options={}) => {
    const headers = new Headers(options.headers || {});
    if (token()) headers.set('Authorization', 'Bearer ' + token());
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type','application/json');
    const response = await fetch(API + path, {...options, headers});
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) { sessionStorage.removeItem('jaxe_library_token'); sessionStorage.removeItem('jaxe_library_user'); }
    if (!response.ok || data.success === false) throw new Error(data.message || 'Request failed.');
    return data;
  };
  const downloadFile = async (id, filename) => {
    const headers = new Headers();
    if (token()) headers.set('Authorization', 'Bearer ' + token());
    const response = await fetch(API + '/api/library/resources/' + encodeURIComponent(id) + '/download', {headers});
    if (!response.ok) {
      if (response.status === 401) location.href = 'library.html?login=required';
      throw new Error('The file could not be downloaded. Please sign in again or contact the school.');
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl; link.download = filename || 'learning-resource';
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };
  const loginModal = document.getElementById('loginModal');
  const showLogin = () => loginModal?.classList.add('open');
  const closeLogin = () => loginModal?.classList.remove('open');
  document.querySelectorAll('[data-open-login]').forEach(el => el.addEventListener('click', showLogin));
  document.querySelectorAll('[data-close-login]').forEach(el => el.addEventListener('click', closeLogin));
  const loginForm = document.getElementById('studentLoginForm');
  loginForm?.addEventListener('submit', async e => {
    e.preventDefault();
    const status = document.getElementById('loginStatus');
    const submit = loginForm.querySelector('button[type=submit]');
    status.textContent = 'Checking your school account…'; submit.disabled = true;
    try {
      const body = {user_code: document.getElementById('loginCode').value.trim(), password: document.getElementById('loginPassword').value};
      const result = await api('/api/auth/login', {method:'POST', body:JSON.stringify(body)});
      if (result.user?.role === 'student' && (!result.user.profile || result.user.profile.status !== 'active')) throw new Error('Your student profile is not active. Please contact the school office.');
      if (!['student','admin'].includes(result.user?.role)) throw new Error('This Library login is for students and Library administrators.');
      localStorage.setItem('token', result.token);
      localStorage.setItem('user', JSON.stringify(result.user));
      location.href = 'resources.html';
    } catch(err) { status.textContent = err.message; }
    finally { submit.disabled = false; }
  });
  document.querySelectorAll('[data-logout]').forEach(el => el.addEventListener('click', () => {
    localStorage.removeItem('token'); localStorage.removeItem('user'); sessionStorage.removeItem('jaxe_library_token'); sessionStorage.removeItem('jaxe_library_user'); location.href='../index.html';
  }));
  const requireSession = () => {
    if (!token() || !user()) { location.href='library.html?login=required'; return false; }
    const name=document.getElementById('signedInName'); if(name) name.textContent=user().full_name || 'Student';
    const admin = user().role === 'admin';
    document.querySelectorAll('[data-admin-only]').forEach(el => el.classList.toggle('hidden',!admin));
    return true;
  };
  const categoryCards = [
    ['📖','Textbooks & Study Guides','books','Browse digital textbooks and subject study guides for every school section.'],
    ['📄','Past Exam Papers','past-papers','Prepare with national and Cambridge past papers and revision materials.'],
    ['🎥','Video Lessons','video-lessons','Watch curated lessons and learn at your own pace.'],
    ['📰','Academic Journals','journals','Explore research, journals and academic publications.'],
    ['📋','Lesson Resources','lesson-resources','Find teacher notes, worksheets and classroom learning materials.'],
    ['🌐','Online Databases','online-databases','Explore trusted encyclopedias, maps, atlases and reference collections.']
  ];
  const grid=document.getElementById('categoryGrid');
  if(grid) grid.innerHTML=categoryCards.map(([icon,title,slug,desc])=>'<a class="resource-card" href="'+slug+'.html"><div class="resource-icon">'+icon+'</div><h3>'+title+'</h3><p>'+desc+'</p><span class="card-link">Explore resources →</span></a>').join('');
  const page=document.body.dataset.category;
  if(page && requireSession()) {
    const load=async()=>{
      const list=document.getElementById('resourceList');
      try {
        const data=await api('/api/library/resources?category='+encodeURIComponent(page));
        if(!data.resources?.length){list.innerHTML='<div class="empty">No resources have been published here yet. Please check again soon.</div>';return;}
        list.innerHTML=data.resources.map(r=>'<article class="file-item"><div><h3>'+escapeHtml(r.title)+'</h3><p>'+escapeHtml(r.description || 'Learning resource')+' · '+escapeHtml(r.original_filename || 'Digital resource')+'</p></div><button class="btn" type="button" data-download-id="'+Number(r.id)+'" data-download-name="'+escapeHtml(r.original_filename || r.title)+'">Download resource ↓</button></article>').join('');
        list.querySelectorAll('[data-download-id]').forEach(button => button.addEventListener('click', async () => {
          button.disabled=true;
          try { await downloadFile(button.dataset.downloadId, button.dataset.downloadName); }
          catch(err) { const status=document.createElement('p'); status.className='status'; status.textContent=err.message; button.parentElement.appendChild(status); }
          finally { button.disabled=false; }
        }));
      } catch(err){list.innerHTML='<div class="empty">'+escapeHtml(err.message)+'</div>';}
    }; load();
  }
  const resourcesPage=document.getElementById('resourcesPage');
  if(resourcesPage) {
    if(!requireSession()) return;
    const form=document.getElementById('uploadForm');
    form?.addEventListener('submit',async e=>{
      e.preventDefault();
      const status=document.getElementById('uploadStatus'), button=form.querySelector('button[type=submit]');
      button.disabled=true; status.textContent='Uploading securely…';
      try {
        const result=await api('/api/library/resources',{method:'POST',body:new FormData(form)});
        status.textContent=result.message || 'Resource uploaded successfully.';
        form.reset();
      } catch(err){status.textContent=err.message;}
      finally{button.disabled=false;}
    });
  }
  function escapeHtml(value){return String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  if(new URLSearchParams(location.search).get('login')==='required') showLogin();
})();