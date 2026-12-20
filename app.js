// Fill these two values from Supabase: Project Settings > API
const SUPABASE_URL = "https://jknunotwyultgevdnecj.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_kvxiC12zDPT5i160RKoToA_2eDyXf1U";
const configured = !SUPABASE_URL.includes("YOUR_") && !SUPABASE_ANON_KEY.includes("YOUR_");
const client = configured ? window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY) : null;
const $=id=>document.getElementById(id);
let students=[], attendanceCache=[];
const today=()=>new Date().toLocaleDateString('en-CA');
$('attendanceDate').value=today();$('reportDate').value=today();
function notice(el,msg){$(el).textContent=msg}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();if(!configured){notice('loginMsg','Setup required: add your Supabase URL and anon key in app.js.');return}
const {error}=await client.auth.signInWithPassword({email:$('email').value,password:$('password').value});notice('loginMsg',error?error.message:'');if(!error)await startApp()});
$('logout').onclick=async()=>{await client.auth.signOut();$('app').hidden=true;$('login').hidden=false};

async function startApp() {
  if (!configured) return;

  const { data: { session } } = await client.auth.getSession();

  if (!session) {
    $('app').hidden = true;
    $('login').hidden = false;
    return;
  }

  $('login').hidden = true;
  $('app').hidden = false;
  showPage('menu', 'Main Menu');

  await loadStudents();
  await loadPrograms();
  await loadDashboard();
  await renderAttendance();
  await renderWeeklyAttendance();
  await renderMonthlyAttendance();
}
// Navigation (sidebar buttons and main-menu cards)
const sidebar = $('sidebar'), scrim = $('scrim');
function closeMenu() { sidebar.classList.remove('open'); scrim.classList.remove('show'); }
$('menuBtn').onclick = () => {
  const open = sidebar.classList.toggle('open');
  scrim.classList.toggle('show', open);
};
scrim.onclick = closeMenu;

function showPage(name, title) {
  document.querySelectorAll('.page').forEach(p => p.hidden = p.id !== name);
  document.querySelectorAll('.sidebar .nav').forEach(b =>
    b.classList.toggle('active', b.dataset.page === name));
  $('pageTitle').textContent = title ||
    document.querySelector('.sidebar [data-page="' + name + '"]')
      ?.textContent.replace(/^\S+\s/, '').trim() || '';
  closeMenu();
  if (name === 'history') showHistory();
  if (name === 'users') loadUsers();
  window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-page]');
  if (b) showPage(b.dataset.page, b.dataset.title);
});
// Load students from Supabase
async function loadStudents() {
  const { data, error } = await client
    .from('students')
    .select('*')
    .order('student_code');

  if (error) {
    alert(error.message);
    return;
  }

  students = data || [];
  renderStudents();
}

function renderStudents() {
  if (!$('studentSearch')) {
    $('studentsRows').insertAdjacentHTML(
      'beforebegin',
      '<input id="studentSearch" type="text" placeholder="Search by student name, ID, semester or program..." style="width:100%;padding:12px;margin-bottom:12px;">'
    );

    $('studentSearch').addEventListener('input', renderStudents);
  }

  const term = $('studentSearch').value.toLowerCase();
  const selectedProgram = $('programFilter').value;

  const filtered = students.filter(s => {
    const matchesSearch = [
      s.full_name,
      s.student_code,
      s.class_name,
      s.program
    ].some(value =>
      String(value || '').toLowerCase().includes(term)
    );

    const matchesProgram =
      !selectedProgram || String(s.program_id) === selectedProgram;

    return matchesSearch && matchesProgram;
  });

  $('studentsRows').innerHTML = filtered.map(s => `
    <tr>
      <td>${esc(s.student_code)}</td>
      <td>${esc(s.full_name)}</td>
      <td>${esc(s.class_name || '—')}</td>
      <td>${esc(s.program || '—')}</td>
      <td>
        <button data-edit="${s.id}">Edit</button>
        <button class="danger" data-del="${s.id}">Delete</button>
      </td>
    </tr>
  `).join('');

  // Edit student
  document.querySelectorAll('[data-edit]').forEach(b => {
    b.onclick = async () => {
      const student = students.find(s => s.id == b.dataset.edit);
      if (!student) return;

      const name = prompt('Enter student full name:', student.full_name);
      if (name === null) return;

      const code = prompt('Enter student ID:', student.student_code);
      if (code === null) return;

      const semester = prompt('Enter semester:', student.class_name || '');
      if (semester === null) return;

      const program = prompt('Enter program:', student.program || '');
      if (program === null) return;

      const { error } = await client.from('students')
        .update({
          full_name: name.trim(),
          student_code: code.trim(),
          class_name: semester.trim(),
          program: program.trim()
        })
        .eq('id', student.id);

      if (error) {
        alert(error.message);
      } else {
        alert('Student updated successfully!');
        await loadStudents();
        await loadDashboard();
        await renderAttendance();
      }
    };
  });

  // Delete student
  document.querySelectorAll('[data-del]').forEach(b => {
    b.onclick = async () => {
      if (confirm('Delete this student and their attendance records?')) {
        const { error } = await client.from('students')
          .delete()
          .eq('id', b.dataset.del);

        if (error) {
          alert(error.message);
        } else {
          await loadStudents();
          await loadDashboard();
          await renderAttendance();
        }
      }
    };
  });
}



// Update list when programme changes
$('programFilter').addEventListener('change', renderStudents);

 // Open and close student registration form
$('addStudentBtn').onclick = () => {
  $('studentFormWrap').hidden = false;
};

$('cancelStudent').onclick = () => {
  $('studentFormWrap').hidden = true;
};


 // Register a new student
$('studentForm').onsubmit = async e => {
  e.preventDefault();

  const programSelect = $('studentProgram');
  const programId = programSelect.value;

  if (!programId) {
    alert('Please select a programme.');
    return;
  }

  const programName =
    programSelect.options[programSelect.selectedIndex].text;

  const row = {
    full_name: $('studentName').value.trim(),
    student_code: $('studentCode').value.trim(),
    class_name: $('studentClass').value.trim(),
    program: programName,
    program_id: Number(programId)
  };

  const { error } = await client
    .from('students')
    .insert(row);

  if (error) {
    alert(error.message);
    return;
  }

  alert('Student registered successfully!');

  e.target.reset();
  $('studentFormWrap').hidden = true;

  await loadStudents();
  await loadDashboard();
  await renderAttendance();
  await loadPrograms();
};


// Programme registration controls
$('addProgramBtn').onclick = () => {
  $('programFormWrap').hidden = false;
  $('programName').focus();
};

$('cancelProgram').onclick = () => {
  $('programFormWrap').hidden = true;
  $('programForm').reset();
  $('programMsg').textContent = '';
};

// Save a new university programme
$('programForm').onsubmit = async e => {
  e.preventDefault();

  const programName = $('programName').value.trim();

  if (!programName) {
    $('programMsg').textContent = 'Please enter a programme name.';
    return;
  }

  const { error } = await client
    .from('programs')
    .insert({ program_name: programName });

  if (error) {
    $('programMsg').textContent = error.message;
    return;
  }

  alert('Programme added successfully!');

  $('programForm').reset();
  $('programFormWrap').hidden = true;

  await loadPrograms();
  await loadDashboard();
};

// Load university programmes from Supabase
async function loadPrograms() {
  const { data, error } = await client
    .from('programs')
    .select('*')
    .order('program_name');

  if (error) {
    alert(error.message);
    return;
  }

  // Fill the student registration dropdown
  $('studentProgram').innerHTML =
    '<option value="">Select Programme</option>' +
    (data || []).map(program => `
      <option value="${program.id}">
        ${esc(program.program_name)}
      </option>
    `).join('');

  // Fill the programme filter dropdown
  $('programFilter').innerHTML =
    '<option value="">All Programmes</option>' +
    (data || []).map(program => `
      <option value="${program.id}">
        ${esc(program.program_name)}
      </option>
    `).join('');
  

  // Count students in each programme
  const { data: studentData, error: studentError } = await client
    .from('students')
    .select('program_id');

  if (studentError) {
    alert(studentError.message);
    return;
  }

  const counts = {};

  (studentData || []).forEach(student => {
    if (student.program_id) {
      counts[student.program_id] =
        (counts[student.program_id] || 0) + 1;
    }
  });

 
$('programsRows').innerHTML = (data || []).map((program, index) => `
  <tr>
    <td>${index + 1}</td>
    <td>${esc(program.program_name)}</td>
    <td>${counts[program.id] || 0}</td>
    <td>
      <button type="button" data-edit-program="${program.id}">
        Edit
      </button>
      <button type="button" class="danger" data-delete-program="${program.id}">
        Delete
      </button>
    </td>
  </tr>
`).join('');

  
  // Edit programme
  document.querySelectorAll('[data-edit-program]').forEach(button => {
    button.onclick = async () => {
      const program = (data || []).find(
        p => String(p.id) === button.dataset.editProgram
      );

      if (!program) return;

      const newName = prompt(
        'Enter the new programme name:',
        program.program_name
      );

      if (newName === null) return;

      if (!newName.trim()) {
        alert('Programme name cannot be empty.');
        return;
      }

      const { error } = await client
        .from('programs')
        .update({ program_name: newName.trim() })
        .eq('id', program.id);

      if (error) {
        alert(error.message);
        return;
      }

      // Update the programme name stored in student records
      const { error: studentError } = await client
        .from('students')
        .update({ program: newName.trim() })
        .eq('program_id', program.id);

      if (studentError) {
        alert('Programme updated, but some student records were not updated: ' + studentError.message);
      } else {
        alert('Programme updated successfully!');
      }

      await loadPrograms();
      await loadStudents();
      await loadDashboard();
    };
  });

  // Delete programme
  document.querySelectorAll('[data-delete-program]').forEach(button => {
    button.onclick = async () => {
      const program = (data || []).find(
        p => String(p.id) === button.dataset.deleteProgram
      );

      if (!program) return;

      if ((counts[program.id] || 0) > 0) {
        alert('This programme has registered students. You cannot delete it until those students are moved or removed.');
        return;
      }

      if (!confirm('Are you sure you want to delete ' + program.program_name + '?')) {
        return;
      }

      const { error } = await client
        .from('programs')
        .delete()
        .eq('id', program.id);

      if (error) {
        alert(error.message);
        return;
      }

      alert('Programme deleted successfully!');

      await loadPrograms();
      await loadDashboard();
    };
  });




// Display Programme Summary as a professional table
const totalProgramStudents = (data || []).reduce(
  (sum, program) => sum + (counts[program.id] || 0),
  0
);


$('programmeSummary').innerHTML = `
  <div style="overflow-x:auto;">
    <table style="
      width:100%;
      border-collapse:collapse;
      background:white;
      border:1px solid #dbe3f0;
      border-radius:10px;
      overflow:hidden;
    ">
      <thead>
        <tr style="background:#eaf0ff;">
          <th style="padding:14px;text-align:left;border:1px solid #dbe3f0;">Programme</th>
          <th style="padding:14px;text-align:center;border:1px solid #dbe3f0;">Students</th>
          <th style="padding:14px;text-align:center;border:1px solid #dbe3f0;">Percentage</th>
        </tr>
      </thead>
      <tbody>
        ${(data || []).map(program => {
          const studentCount = counts[program.id] || 0;
          const percentage = totalProgramStudents
            ? (studentCount / totalProgramStudents * 100).toFixed(1)
            : '0.0';

          return `
            <tr>
              <td style="padding:12px;border:1px solid #dbe3f0;">
                ${esc(program.program_name)}
              </td>
              <td style="padding:12px;text-align:center;border:1px solid #dbe3f0;">
                ${studentCount}
              </td>
              <td style="padding:12px;text-align:center;border:1px solid #dbe3f0;">
                ${percentage}%
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  </div>
`;


  
}
// Get attendance records for a selected date
async function getDayRecords(date) {
  const { data, error } = await client
    .from('attendance')
    .select('*,students(full_name,student_code,class_name)')
    .eq('attendance_date', date);

  if (error) {
    alert(error.message);
    return [];
  }

  return data || [];
}

// Load dashboard information
async function loadDashboard() {
  const { count, error } = await client
    .from('students')
    .select('*', { count: 'exact', head: true });

  if (error) return;

  const records = await getDayRecords(today());

  const present = records.filter(
    r => r.status === 'Present' || r.status === 'Late'
  ).length;

  const absent = records.filter(
    r => r.status === 'Absent'
  ).length;

  $('totalStudents').textContent = count || 0;
  $('presentToday').textContent = present;
  $('absentToday').textContent = absent;

  $('rateToday').textContent = records.length
    ? Math.round(present / records.length * 100) + '%'
    : '0%';

  
const excused = records.filter(
  r => r.status === 'Excused'
).length;

const attendanceTotal = present + absent;
const attendanceRate = attendanceTotal > 0
  ? Math.round((present / attendanceTotal) * 100)
  : 0;

$('todaySummary').innerHTML = `
  <div style="
    width:100%;
    box-sizing:border-box;
    background:#fffef1;
    border:1px solid #e5e0cf;
    border-radius:9px;
    overflow:hidden;
  ">

    <div style="
      background:#17245f;
      color:white;
      padding:8px 14px;
      display:flex;
      align-items:center;
      gap:8px;
      font-size:13px;
      font-weight:700;
    ">
      <span>▦</span>
      <span>Today's Attendance Overview</span>
    </div>

    <div style="
      display:flex;
      align-items:center;
      justify-content:space-around;
      gap:18px;
      padding:12px 18px;
      min-height:120px;
      box-sizing:border-box;
      flex-wrap:wrap;
    ">

      <div style="
        width:96px;
        height:96px;
        flex:0 0 96px;
        border-radius:50%;
        background:conic-gradient(
          #28ad70 0% ${attendanceRate}%,
          #d8d2ca ${attendanceRate}% 100%
        );
        display:flex;
        align-items:center;
        justify-content:center;
      ">
        <div style="
          width:68px;
          height:68px;
          border-radius:50%;
          background:#fffef1;
          display:flex;
          flex-direction:column;
          align-items:center;
          justify-content:center;
        ">
          <strong style="
            font-size:18px;
            line-height:1.2;
            color:#202033;
          ">${attendanceRate}%</strong>

          <span style="font-size:10px;color:#202033;">
            Present
          </span>
        </div>
      </div>

      <div style="
        display:flex;
        flex-direction:column;
        gap:12px;
        flex:1;
        min-width:125px;
        max-width:190px;
      ">

        <div style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:12px;
          font-size:12px;
          color:#292929;
        ">
          <span style="display:flex;align-items:center;gap:7px;">
            <span style="width:11px;height:11px;border-radius:50%;background:#28ad70;"></span>
            Present
          </span>
          <strong>${present}</strong>
        </div>

        <div style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:12px;
          font-size:12px;
          color:#292929;
        ">
          <span style="display:flex;align-items:center;gap:7px;">
            <span style="width:11px;height:11px;border-radius:50%;background:#d8d2ca;"></span>
            Absent
          </span>
          <strong>${absent}</strong>
        </div>

      </div>
    </div>
  </div>
`;


}


// View attendance report for selected date
$('loadReport').onclick = async () => {
  const date = $('reportDate').value;

  if (!date) {
    alert('Please select a date first.');
    return;
  }

  const records = await getDayRecords(date);

  $('reportContent').innerHTML = records.length
    ? `
      <h3>Attendance Report - ${esc(date)}</h3>
      <table>
        <thead>
          <tr>
            <th>Student ID</th>
            <th>Name</th>
            <th>Class</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${records.map(r => `
            <tr>
              <td>${esc(r.students?.student_code || '')}</td>
              <td>${esc(r.students?.full_name || '')}</td>
              <td>${esc(r.students?.class_name || '')}</td>
              <td>${esc(r.status)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `
    : 'No attendance records found for this date.';
};


 // Display and save student attendance
async function renderAttendance() {
  const date = $('attendanceDate').value || today();
  const list = $('attendanceList');

  if (!students.length) {
    list.innerHTML = 'Add students first to record attendance.';
    return;
  }

  const records = await getDayRecords(date);
  const saved = {};

  records.forEach(record => {
    saved[record.student_id] = record.status;
  });

  const statuses = ['Present', 'Absent', 'Late', 'Excused'];

  list.innerHTML = students.map(student => `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px;border-bottom:1px solid #ddd;">
      <div>
        <strong>${esc(student.full_name)}</strong>
        <small style="display:block;">${esc(student.student_code)}</small>
      </div>

      <select data-attendance-student="${student.id}">
        ${statuses.map(status => `
          <option value="${status}"
            ${saved[student.id] === status ? 'selected' : ''}>
            ${status}
          </option>
        `).join('')}
      </select>
    </div>
  `).join('');

  $('attendanceDate').onchange = renderAttendance;

  $('saveAttendance').onclick = async () => {
    const selects = list.querySelectorAll('[data-attendance-student]');

    const rows = Array.from(selects).map(select => ({
      student_id: select.dataset.attendanceStudent,
      attendance_date: $('attendanceDate').value,
      status: select.value
    }));

    const { error } = await client
      .from('attendance')
      .upsert(rows, {
        onConflict: 'student_id,attendance_date'
      });

    if (error) {
      $('recordMsg').textContent = error.message;
      return;
    }

    $('recordMsg').textContent = 'Attendance saved successfully!';

    await loadDashboard();
    await renderWeeklyAttendance();
  };
}
// Weekly attendance chart
async function renderWeeklyAttendance() {
  const container = $('weeklyChartContent');
  container.innerHTML = 'Loading weekly attendance...';

  const days = [];

  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);

    const dateString =
      date.getFullYear() + '-' +
      String(date.getMonth() + 1).padStart(2, '0') + '-' +
      String(date.getDate()).padStart(2, '0');

    const records = await getDayRecords(dateString);

    const present = records.filter(
      r => r.status === 'Present' || r.status === 'Late'
    ).length;

    const rate = records.length
      ? Math.round(present / records.length * 100)
      : 0;

    days.push({
      label: date.toLocaleDateString('en', { weekday: 'short' }),
      present,
      rate
    });
  }

  container.innerHTML = `
    <div style="display:flex;align-items:flex-end;gap:15px;height:210px;padding:15px 5px;overflow-x:auto;">
      ${days.map(day => `
        <div style="flex:1;min-width:35px;text-align:center;">
          <div style="height:160px;display:flex;align-items:flex-end;">
            <div title="${day.rate}% attendance" style="
              width:100%;
              height:${day.rate * 1.6}px;
              min-height:${day.rate ? 4 : 0}px;
              background:linear-gradient(180deg,#60a5fa,#2563eb);
              border-radius:9px 9px 0 0;
            "></div>
          </div>
          <small>${day.label}</small>
          <strong style="display:block;">${day.rate}%</strong>
        </div>
      `).join('')}
    </div>
    <p class="muted" style="margin-top:18px;">
      Daily attendance rate for the last 7 days.
    </p>
  `;
}

// MONTHLY ATTENDANCE CHART
async function renderMonthlyAttendance() {
  const container = $('monthlyChartContent');
  container.innerHTML = 'Loading monthly attendance...';

  const months = [];
  const year = new Date().getFullYear();

  for (let i = 0; i < 12; i++) {
    const monthStart =
      year + '-' + String(i + 1).padStart(2, '0') + '-01';

    const nextMonth = new Date(year, i + 1, 1);

    const monthEnd =
      nextMonth.getFullYear() + '-' +
      String(nextMonth.getMonth() + 1).padStart(2, '0') + '-' +
      String(nextMonth.getDate()).padStart(2, '0');

    const { data, error } = await client
      .from('attendance')
      .select('status, attendance_date')
      .gte('attendance_date', monthStart)
      .lt('attendance_date', monthEnd);

    if (error) {
      container.innerHTML = 'Could not load monthly attendance.';
      return;
    }

    const records = data || [];

    const present = records.filter(
      r => r.status === 'Present' || r.status === 'Late'
    ).length;

    months.push({
      label: new Date(year, i, 1).toLocaleDateString('en', {
        month: 'short'
      }),
      present
    });
  }

  const max = Math.max(1, ...months.map(m => m.present));

  container.innerHTML = `
    <div style="display:flex;align-items:flex-end;gap:12px;height:220px;overflow-x:auto;padding:15px 5px;">
      ${months.map(month => `
        <div style="flex:1;min-width:28px;text-align:center;">
          <div style="
            height:${Math.max(4, month.present / max * 165)}px;
            background:linear-gradient(180deg,#60a5fa,#2563eb);
            border-radius:7px 7px 0 0;
          "></div>
          <small>${month.label}</small>
          <div><strong>${month.present}</strong></div>
        </div>
      `).join('')}
    </div>
    <p class="muted">Total Present or Late attendance records each month.</p>
  `;
}


function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// Export attendance report to CSV
$('loadReport').insertAdjacentHTML(
  'afterend',
  '<button id="exportReport">Export Report to Excel</button>'
);

$('exportReport').onclick = async () => {
  const date = $('reportDate').value;
  const records = await getDayRecords(date);

  if (!records.length) {
    alert('No attendance records to export.');
    return;
  }

  const csv = [
    ['Student ID', 'Name', 'Class', 'Status'],
    ...records.map(r => [
      r.students?.student_code || '',
      r.students?.full_name || '',
      r.students?.class_name || '',
      r.status
    ])
  ].map(row =>
    row.map(value =>
      '"' + String(value).replace(/"/g, '""') + '"'
    ).join(',')
  ).join('\n');

  const blob = new Blob([csv], {
    type: 'text/csv;charset=utf-8;'
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = 'attendance-report-' + date + '.csv';
  link.click();

  URL.revokeObjectURL(url);
};



// Update list when programme changes
$('programFilter').addEventListener('change', renderStudents);


// Student attendance history

function showHistory() {
  $('historyContent').innerHTML = `
    <div style="margin:15px 0;padding:15px;border:1px solid #ddd;border-radius:10px;">
      <label>Select Student</label>
      <select id="historyStudent" style="width:100%;padding:10px;">
        <option value="">Select a student</option>
        ${students.map(s => `
          <option value="${s.id}">
            ${esc(s.full_name)} (${esc(s.student_code)})
          </option>
        `).join('')}
      </select>

      <button id="loadHistory" style="margin-top:10px;">
        View History
      </button>

      <div id="historyResults" style="margin-top:15px;"></div>
    </div>
  `;

  $('loadHistory').onclick = async () => {
    const id = $('historyStudent').value;

    if (!id) return alert('Please select a student.');

    const {data, error} = await client
      .from('attendance')
      .select('attendance_date,status')
      .eq('student_id', id)
      .order('attendance_date', {ascending:false});

    if (error) return alert(error.message);

    const present = data.filter(r => r.status === 'Present').length;
    const late = data.filter(r => r.status === 'Late').length;
    const absent = data.filter(r => r.status === 'Absent').length;
    const excused = data.filter(r => r.status === 'Excused').length;

    const rate = data.length
      ? Math.round((present + late) / data.length * 100)
      : 0;
$('historyResults').innerHTML = data.length
  ? `
    <h3 style="color:#6b21a8;">Attendance Statistics</h3>

    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:15px 0;">

      <div style="background:#dcfce7;padding:18px;border-radius:12px;">
        <p style="color:#166534;">Present</p>
        <h2 style="color:#15803d;">${present}</h2>
      </div>

      <div style="background:#fee2e2;padding:18px;border-radius:12px;">
        <p style="color:#991b1b;">Absent</p>
        <h2 style="color:#dc2626;">${absent}</h2>
      </div>

      <div style="background:#ffedd5;padding:18px;border-radius:12px;">
        <p style="color:#9a3412;">Late</p>
        <h2 style="color:#ea580c;">${late}</h2>
      </div>

      <div style="background:#f3e8ff;padding:18px;border-radius:12px;">
        <p style="color:#6b21a8;">Excused</p>
        <h2 style="color:#9333ea;">${excused}</h2>
      </div>

    </div>

    <div style="background:#f5f3ff;padding:18px;border-radius:12px;margin:15px 0;">
      <p><b>Attendance rate: ${rate}%</b></p>
      <div style="height:12px;background:#ddd6fe;border-radius:10px;overflow:hidden;">
        <div style="height:100%;width:${rate}%;background:#7e22ce;"></div>
      </div>
      <p>Total records: ${data.length}</p>
    </div>

    <h3 style="color:#6b21a8;">Attendance History</h3>

    <table>
      <tr><th>Date</th><th>Status</th></tr>
      ${data.map(r => `
        <tr>
          <td>${esc(r.attendance_date)}</td>
          <td>${esc(r.status)}</td>
        </tr>
      `).join('')}
    </table>
  `
  : 'No attendance history found.';
  };
}
  

// School Information Settings
const settingsForm = $('settingsForm');
const savedSchoolInfo = $('savedSchoolInfo');
const editSchoolInfo = $('editSchoolInfo');

function displaySchoolInfo() {
  const name = localStorage.getItem('schoolName') || '';
  const address = localStorage.getItem('schoolAddress') || '';
  const contact = localStorage.getItem('schoolContact') || '';

  if (name) {
    savedSchoolInfo.innerHTML = `
      <div class="panel">
        <h3>${esc(name)}</h3>
        <p>${esc(address)}</p>
        <p>Contact: ${esc(contact)}</p>
      </div>
    `;

    savedSchoolInfo.hidden = false;
    settingsForm.hidden = true;
    editSchoolInfo.hidden = false;
  } else {
    savedSchoolInfo.hidden = true;
    settingsForm.hidden = false;
    editSchoolInfo.hidden = true;
  }
}

if (settingsForm) {
  displaySchoolInfo();

  settingsForm.onsubmit = function(e) {
    e.preventDefault();

    localStorage.setItem('schoolName', $('schoolName').value.trim());
    localStorage.setItem('schoolAddress', $('schoolAddress').value.trim());
    localStorage.setItem('schoolContact', $('schoolContact').value.trim());

    settingsForm.reset();

    $('settingsMsg').textContent =
      'School information saved successfully!';

    displaySchoolInfo();
  };

  editSchoolInfo.onclick = function() {
    $('schoolName').value = localStorage.getItem('schoolName') || '';
    $('schoolAddress').value = localStorage.getItem('schoolAddress') || '';
    $('schoolContact').value = localStorage.getItem('schoolContact') || '';

    settingsForm.hidden = false;
    savedSchoolInfo.hidden = true;
    editSchoolInfo.hidden = true;
    $('settingsMsg').textContent = '';
  };
}

// Application Settings
const appSettingsForm = $('appSettingsForm');

if (appSettingsForm) {
  $('academicYear').value =
    localStorage.getItem('academicYear') || '2026';

  $('attendanceSession').value =
    localStorage.getItem('attendanceSession') || 'Morning';

  $('defaultAttendance').value =
    localStorage.getItem('defaultAttendance') || 'Present';

  $('dateFormat').value =
    localStorage.getItem('dateFormat') || 'YYYY-MM-DD';

  appSettingsForm.onsubmit = function(e) {
    e.preventDefault();

    localStorage.setItem('academicYear', $('academicYear').value);
    localStorage.setItem('attendanceSession', $('attendanceSession').value);
    localStorage.setItem('defaultAttendance', $('defaultAttendance').value);
    localStorage.setItem('dateFormat', $('dateFormat').value);

    $('appSettingsMsg').textContent =
      'Application settings saved successfully!';
  };
}  

$('printReport').addEventListener('click', function() {
  window.print();
});


// CNUC PASSWORD RECOVERY

// Show the password recovery form
$('forgotPasswordBtn').onclick = () => {
  $('loginForm').hidden = true;
  $('forgotPasswordBtn').hidden = true;
  $('resetEmailForm').hidden = false;
  $('resetEmail').value = $('email').value;
};

// Cancel password recovery
$('cancelReset').onclick = () => {
  $('resetEmailForm').hidden = true;
  $('loginForm').hidden = false;
  $('forgotPasswordBtn').hidden = false;
};

// Send password reset email
$('resetEmailForm').onsubmit = async e => {
  e.preventDefault();

  const email = $('resetEmail').value.trim();

  $('resetMsg').textContent = 'Sending recovery email...';

  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: 'https://michelodanny4-hub.github.io/attendance-recording-app/'
  });

  $('resetMsg').textContent = error
    ? error.message
    : 'Recovery email sent. Check your Gmail inbox.';
};

// Detect password recovery link
client.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    $('login').hidden = false;
    $('app').hidden = true;
    $('loginForm').hidden = true;
    $('forgotPasswordBtn').hidden = true;
    $('resetEmailForm').hidden = true;
    $('newPasswordForm').hidden = false;
  }
});

// Save the new password
$('newPasswordForm').onsubmit = async e => {
  e.preventDefault();

  const password = $('newPassword').value;
  const confirmPassword = $('confirmNewPassword').value;

  if (password !== confirmPassword) {
    $('newPasswordMsg').textContent =
      'Passwords do not match.';
    return;
  }

  if (password.length < 8) {
    $('newPasswordMsg').textContent =
      'Password must have at least 8 characters.';
    return;
  }

  $('newPasswordMsg').textContent = 'Updating password...';

  const { error } = await client.auth.updateUser({
    password: password
  });

  if (error) {
    $('newPasswordMsg').textContent = error.message;
    return;
  }

  await client.auth.signOut();

  $('newPasswordForm').hidden = true;
  $('loginForm').hidden = false;
  $('forgotPasswordBtn').hidden = false;
  $('email').value = '';
  $('password').value = '';

  $('loginMsg').textContent =
    'Password changed successfully! Sign in with your new password.';
};

if(configured)startApp();

// USER MANAGEMENT
async function loadUsers() {
  const { data, error } = await client
    .from('user_roles')
    .select('full_name, email, role')
    .order('created_at', { ascending: false });

  if (error) {
    notice('userMsg', error.message);
    return;
  }

  $('usersRows').innerHTML = (data || []).map(user => `
    <tr>
      <td>${esc(user.full_name)}</td>
      <td>${esc(user.email || '')}</td>
      <td>${esc(user.role)}</td>
    </tr>
  `).join('');
}

$('userForm').addEventListener('submit', async e => {
  e.preventDefault();

  const button = $('userForm').querySelector('button[type="submit"]');
  button.disabled = true;
  notice('userMsg', 'Sending invitation...');

  try {
    const { data, error } = await client.functions.invoke('manage-users', {
      body: {
        full_name: $('userFullName').value.trim(),
        email: $('userEmail').value.trim(),
        role: $('userRole').value
      }
    });

    if (error) throw error;
    if (data?.error) throw new Error(data.error);

    notice('userMsg', data.message || 'User invited successfully.');
    $('userForm').reset();
    await loadUsers();

  } catch (error) {
    notice('userMsg', error.message || 'Could not register user.');
  } finally {
    button.disabled = false;
  }
});


