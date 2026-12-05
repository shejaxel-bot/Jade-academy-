(() => {
  const API = (window.JAXE_API_URL || '').replace(/\/$/, '');
  const token = localStorage.getItem('token');
  let account = null;
  try { account = JSON.parse(localStorage.getItem('user') || 'null'); } catch {}
  const role = document.body.dataset.role;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = (v) => Number(v || 0).toLocaleString(undefined,{maximumFractionDigits:2});
  const show = (id, message, type='') => { const el=$(id); if(el){el.textContent=message;el.className='status '+type;} };
  const logout = () => { localStorage.removeItem('token');localStorage.removeItem('user');location.replace('../index.html?portal='+encodeURIComponent(role||'student')); };
  if (!token || !account || account.role !== role) { logout(); return; }
  $('accountName').textContent = account.full_name || 'School member';
  $('roleLabel').textContent = role.charAt(0).toUpperCase()+role.slice(1)+' Portal';
  $('logout').addEventListener('click',logout);
  async function api(path, options={}) {
    const headers = new Headers(options.headers || {});
    headers.set('Authorization','Bearer '+token);
    if(options.body && !(options.body instanceof FormData)) headers.set('Content-Type','application/json');
    const response = await fetch(API+path,{...options,headers});
    const data = await response.json().catch(()=>({success:false,message:'The server returned an invalid response.'}));
    if(response.status===401){logout();throw new Error('Your session has expired. Please sign in again.');}
    if(!response.ok || data.success===false) throw new Error(data.message||'The request could not be completed.');
    return data;
  }
  const table = (headers, rows, empty='No records found.') => '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+headers.length+'">'+empty+'</td></tr>')+'</tbody></table></div>';
  async function studentDashboard(){
    const [profile,grades,attendance,fees] = await Promise.allSettled([
      api('/api/students/me'),api('/api/grades/me'),api('/api/students/me/attendance'),api('/api/fees/me')
    ]);
    if(profile.status==='fulfilled'){
      const s=profile.value.data;
      $('profile').innerHTML='<div class="grid"><div class="stat"><small>Registration number</small><strong>'+esc(s.reg_number||'—')+'</strong></div><div class="stat"><small>Class</small><strong>'+esc(s.class_name||'Not assigned')+'</strong></div><div class="stat"><small>Section</small><strong>'+esc(s.section||'—')+'</strong></div></div>';
    } else show('profile',profile.reason.message,'error');
    if(grades.status==='fulfilled'){
      const groups=grades.value.data||{};
      const rows=Object.values(groups).flatMap(g=>(g.subjects||[]).map(x=>[esc(x.subject),esc(g.term),esc(g.academic_year),esc(x.cat_score),esc(x.exam_score),esc(x.total_score),esc(x.grade_letter)]));
      $('grades').innerHTML=table(['Subject','Term','Academic year','CAT','Exam','Total','Grade'],rows,'No grades have been published yet.');
    } else show('grades',grades.reason.message,'error');
    if(attendance.status==='fulfilled'){
      const d=attendance.value;
      $('attendance').innerHTML='<p class="muted">Attendance records: '+(d.data||[]).length+'</p>'+table(['Date','Status','Notes'],(d.data||[]).map(x=>[esc(x.date),esc(x.status),esc(x.notes||'—')]));
    } else show('attendance',attendance.reason.message,'error');
    if(fees.status==='fulfilled'){
      const st=fees.value.statement||{},sum=st.summary||{};
      $('fees').innerHTML='<div class="grid"><div class="stat"><small>Total charged</small><strong>'+money(sum.total_charged)+'</strong></div><div class="stat"><small>Total paid</small><strong>'+money(sum.total_paid)+'</strong></div><div class="stat"><small>Balance</small><strong>'+money(sum.total_balance)+'</strong></div></div><p class="muted">Payment status: '+esc(sum.status||'No statement')+'</p>';
    } else show('fees',fees.reason.message,'error');
  }
  async function parentDashboard(){
    const d=await api('/api/parents/me/students');
    const students=d.data||[];
    $('children').innerHTML=students.length?students.map(s=>'<div class="child-card"><div class="panel-head"><div><strong>'+esc(s.full_name)+'</strong><p class="muted">'+esc(s.reg_number)+' · '+esc(s.class_name||'Class not assigned')+' · '+esc(s.section||'')+'</p></div><button class="btn" data-child="'+Number(s.id)+'">View records</button></div><div id="child-'+Number(s.id)+'" class="child-details hidden"></div></div>').join(''):'<div class="notice">No student profiles are linked to this parent account yet. Please contact the school office if this is unexpected.</div>';
    $('children').querySelectorAll('[data-child]').forEach(btn=>btn.addEventListener('click',async()=>{
      const id=Number(btn.dataset.child),box=$('child-'+id);
      if(!box.classList.contains('hidden')){box.classList.add('hidden');return;}
      box.classList.remove('hidden');box.innerHTML='<p class="loading">Loading academic and attendance records…</p>';
      try{
        const [report,attendance,fees]=await Promise.allSettled([
          api('/api/grades/student/'+id),api('/api/attendance/student/'+id+'/summary'),api('/api/fees/student/'+id)
        ]);
        let html='';
        if(report.status==='fulfilled'){const groups=report.value.data||{};const rows=Object.values(groups).flatMap(g=>(g.subjects||[]).map(x=>[esc(x.subject),esc(g.term),esc(g.academic_year),esc(x.cat_score),esc(x.exam_score),esc(x.total_score),esc(x.grade_letter)]));html+='<h3>Academic progress</h3>'+table(['Subject','Term','Academic year','CAT','Exam','Total','Grade'],rows,'No grades have been published yet.');}else html+='<p class="status error">Academic progress: '+esc(report.reason.message)+'</p>';
        if(attendance.status==='fulfilled'){html+='<h3>Attendance</h3><p>Attendance rate: '+esc(attendance.value.summary?.attendance_rate||'—')+'</p>';}else html+='<p class="status error">Attendance: '+esc(attendance.reason.message)+'</p>';
        if(fees.status==='fulfilled'){const sum=fees.value.statement?.summary||{};html+='<h3>Fee statement</h3><p>Charged: '+money(sum.total_charged)+' · Paid: '+money(sum.total_paid)+' · Balance: '+money(sum.total_balance)+'</p>';}else html+='<p class="status error">Fees: '+esc(fees.reason.message)+'</p>';
        box.innerHTML=html;
      }catch(e){box.textContent=e.message;}
    }));
  }
  async function teacherDashboard(){
    const d=await api('/api/classes');
    const classes=d.data||[];
    $('classSelect').innerHTML='<option value="">Choose an assigned class</option>'+classes.map(c=>'<option value="'+Number(c.id)+'" data-homeroom="'+(Number(c.teacher_id)===Number(account.id)?'1':'0')+'">'+esc(c.name)+' · '+esc(c.section)+' · '+esc(c.academic_year)+'</option>').join('');
    $('classSelect').addEventListener('change',loadClass);
    $('gradeTerm').value='term1';
    $('gradeYear').value=(new Date().getFullYear())+'-'+(new Date().getFullYear()+1);
    async function loadClass(){
      const id=$('classSelect').value;
      const selected=$('classSelect').selectedOptions[0];
      const homeroom=selected?.dataset.homeroom==='1';
      $('attendancePanel').classList.toggle('hidden',!homeroom);
      if(!id){$('classData').innerHTML='';return;}
      try{
        const [students,subjects]=await Promise.all([api('/api/grades/classes/'+id+'/students'),api('/api/grades/classes/'+id+'/subjects')]);
        const st=students.data||[],su=subjects.data||[];
        $('classData').innerHTML='<h3>Students</h3>'+table(['Name','Registration number'],st.map(s=>[esc(s.student_name),esc(s.reg_number)]))+'<h3>Assigned subjects</h3>'+table(['Subject','Teacher'],su.map(s=>[esc(s.name),esc(s.teacher_name||'—')]));
        $('gradeSubject').innerHTML='<option value="">Choose subject</option>'+su.map(s=>'<option value="'+Number(s.id)+'">'+esc(s.name)+'</option>').join('');
        $('attendanceRows').innerHTML=st.map(s=>'<tr><td>'+esc(s.student_name)+'</td><td>'+esc(s.reg_number)+'</td><td><select data-attendance="'+Number(s.student_id)+'"><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="excused">Excused</option></select></td></tr>').join('');
        $('gradeRows').innerHTML=table(['Student','CAT (40%)','Exam (60%)'],st.map(s=>[esc(s.student_name),'<input type="number" min="0" max="100" step=".01" data-student="'+Number(s.student_id)+'" data-score="cat" placeholder="CAT (0–100)">','<input type="number" min="0" max="100" step=".01" data-student="'+Number(s.student_id)+'" data-score="exam" placeholder="Exam (0–100)">']),'No students are assigned to this class.');
      }catch(e){show('classStatus',e.message,'error');}
    }
    $('attendanceDate').value=new Date().toISOString().slice(0,10);
    $('saveAttendance').addEventListener('click',async()=>{
      const class_id=Number($('classSelect').value),date=$('attendanceDate').value;
      const records=[...document.querySelectorAll('[data-attendance]')].map(x=>({student_id:Number(x.dataset.attendance),status:x.value}));
      if(!class_id||!date||!records.length)return show('classStatus','Choose a class and load its students first.','error');
      try{const r=await api('/api/attendance/bulk',{method:'POST',body:JSON.stringify({class_id,date,records})});show('classStatus',r.message,'success');}
      catch(e){show('classStatus',e.message,'error');}
    });
    $('saveGrades').addEventListener('click',async()=>{
      const class_id=Number($('classSelect').value),subject_id=Number($('gradeSubject').value),term=$('gradeTerm').value,academic_year=$('gradeYear').value.trim();
      if(!class_id||!subject_id||!['term1','term2','term3'].includes(term)||!/^\\d{4}-\\d{4}$/.test(academic_year)||Number(academic_year.slice(5))!==Number(academic_year.slice(0,4))+1)return show('classStatus','Choose a class and subject and enter a consecutive academic year (YYYY-YYYY).','error');
      const map=new Map();
      document.querySelectorAll('[data-score]').forEach(x=>{const id=Number(x.dataset.student);if(!map.has(id))map.set(id,{student_id:id,cat_score:'',exam_score:''});map.get(id)[x.dataset.score==='cat'?'cat_score':'exam_score']=x.value.trim();});
      const grades=[];let invalid=false;
      for(const grade of map.values()){
        if(grade.cat_score===''&&grade.exam_score==='')continue;
        if(grade.cat_score===''||grade.exam_score===''||!Number.isFinite(Number(grade.cat_score))||!Number.isFinite(Number(grade.exam_score))||Number(grade.cat_score)<0||Number(grade.cat_score)>100||Number(grade.exam_score)<0||Number(grade.exam_score)>100){invalid=true;continue;}
        grades.push({...grade,cat_score:Number(grade.cat_score),exam_score:Number(grade.exam_score)});
      }
      if(invalid)return show('classStatus','Enter both CAT and exam scores from 0 to 100 for each student you want to save.','error');
      if(!grades.length)return show('classStatus','No scores entered. Nothing was saved.','error');
      if(grades.length>100)return show('classStatus','A maximum of 100 students can be saved in one request.','error');
      try{const r=await api('/api/grades/bulk',{method:'POST',body:JSON.stringify({class_id,subject_id,term,academic_year,grades})});show('classStatus',r.message,'success');}
      catch(e){show('classStatus',e.message,'error');}
    });
  }
  const run = role==='student'?studentDashboard:role==='parent'?parentDashboard:role==='teacher'?teacherDashboard:null;
  if(!run)return logout();
  run().catch(e=>show('mainStatus',e.message,'error'));
})();