/**
 * DBT Law 13 ComP. - Application Logic
 * พัฒนาโดย ครูบี ผ่องพรรณ จันทร์สมร
 * ระบบแบบทดสอบออนไลน์พร้อม Cloud Sync เรียลไทม์ และ Google Sheets Webhook
 */

// Initial Sample Student Roster
const DEFAULT_STUDENT_ROSTER = [
  { id: "66209010001", name: "นายกิตติศักดิ์ พรหมดี", className: "ปวช.1/1" },
  { id: "66209010002", name: "นางสาวกานต์ชนก สุขเกษม", className: "ปวช.1/1" },
  { id: "66209010003", name: "นายจิรายุ มณีโชติ", className: "ปวช.1/1" },
  { id: "66209010004", name: "นางสาวชนิกานต์ วรรณดี", className: "ปวช.1/1" },
  { id: "66209010005", name: "นายณัฐพล สมบูรณ์", className: "ปวช.1/1" },
  { id: "66209010006", name: "นางสาวทิพวรรณ ศรีสุวรรณ", className: "ปวช.1/1" },
  { id: "66209010007", name: "นายธนกฤต เจริญผล", className: "ปวช.1/1" },
  { id: "66209010008", name: "นางสาวปภาวดี สมานมิตร", className: "ปวช.1/1" },
  { id: "66209010009", name: "นายพิชญะ บุญส่ง", className: "ปวช.1/1" },
  { id: "66209010010", name: "นางสาววรัญญา รัตนพันธ์", className: "ปวช.1/1" },
  { id: "65209010001", name: "นายพงศกร สว่างภพ", className: "ปวช.2/1" },
  { id: "65209010002", name: "นางสาวสุชาดา เกรียงไกร", className: "ปวช.2/1" },
  { id: "67309010001", name: "นายอัครเดช รุ่งเรือง", className: "ปวส.1/1" },
  { id: "67309010002", name: "นางสาวกัญญาภัทร ดีจริง", className: "ปวส.1/1" }
];

// Cloud Sync Configuration (Firebase Realtime REST / Centralized Store)
const CLOUD_CONFIG = {
  // Public Open Cloud Realtime Endpoint for DBT Law 13 ComP.
  endpoint: 'https://dbt-law13-default-rtdb.asia-southeast1.firebasedatabase.app/records',
  pollIntervalMs: 4000
};

const App = {
  // Application State
  state: {
    currentView: 'student', // 'student', 'quiz', 'result', 'teacher'
    currentStudent: {
      id: '',
      name: '',
      className: 'ปวช.1/1'
    },
    quizMode: 'part1', // 'part1', 'part2', 'random10', 'full20'
    activeQuestions: [],
    currentIndex: 0,
    userAnswers: {}, // { questionId: 'ข' }
    tabSwitchCount: 0,
    startTime: null,
    elapsedSeconds: 0,
    timerInterval: null,
    cloudSyncInterval: null,
    isQuizActive: false,
    teacherPinInput: '',
    fontSizeLevel: 0,
    isTVMode: false,
    settings: {
      pin: '123456',
      passPercent: 60,
      teacherName: 'ครูบี ผ่องพรรณ จันทร์สมร',
      sheetsWebhook: '',
      cloudRoom: 'lawcom13-krubee'
    },
    studentsRoster: [],
    quizRecords: [],
    lastSubmittedRecord: null,
    lastCheatTriggerTime: 0,
    tabHiddenStartTime: null,
    isTouchActive: false
  },

  // Sound Synthesizer (Web Audio API)
  playSound: (type) => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'select') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.08);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } else if (type === 'pass') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1); // E5
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2); // G5
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.45);
        osc.start();
        osc.stop(ctx.currentTime + 0.45);
      } else if (type === 'alert') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(140, ctx.currentTime + 0.25);
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      }
    } catch (e) {
      // Audio context might be restricted before user gesture
    }
  },

  // Initialize System
  init: () => {
    // Load from LocalStorage
    const savedRoster = localStorage.getItem('dbt_law13_roster');
    App.state.studentsRoster = savedRoster ? JSON.parse(savedRoster) : [...DEFAULT_STUDENT_ROSTER];
    if (!savedRoster) {
      localStorage.setItem('dbt_law13_roster', JSON.stringify(App.state.studentsRoster));
    }

    const savedRecords = localStorage.getItem('dbt_law13_records');
    App.state.quizRecords = savedRecords ? JSON.parse(savedRecords) : [];

    const savedSettings = localStorage.getItem('dbt_law13_settings');
    if (savedSettings) {
      App.state.settings = { ...App.state.settings, ...JSON.parse(savedSettings) };
    }

    // Restore TV Mode preference if saved
    const savedTVMode = localStorage.getItem('dbt_law13_tvmode');
    if (savedTVMode === 'true') {
      App.enableTVMode(true);
    }

    // Render 13 Law Cards in Infographic Modal
    App.render13LawCards();

    // Bind Keyboard Shortcuts for Quiz
    document.addEventListener('keydown', App.handleQuizKeydown);

    // Setup Anti-Cheat Listeners
    App.setupAntiCheat();

    // Initial silent cloud fetch
    App.fetchCloudRecords(false);
  },

  // ---------------------------------------------------------------------------
  // FONT SCALING & TV/PROJECTOR DISPLAY CONTROLS
  // ---------------------------------------------------------------------------
  adjustFontSize: (delta) => {
    App.state.fontSizeLevel = Math.max(-1, Math.min(2, App.state.fontSizeLevel + delta));
    document.body.classList.remove('font-size-large', 'font-size-xlarge');
    
    if (App.state.fontSizeLevel === 1) {
      document.body.classList.add('font-size-large');
      App.showToast('ปรับขนาดตัวอักษร: ใหญ่ (Large)', 'info');
    } else if (App.state.fontSizeLevel === 2) {
      document.body.classList.add('font-size-xlarge');
      App.showToast('ปรับขนาดตัวอักษร: ใหญ่พิเศษ (Extra Large)', 'info');
    } else {
      App.showToast('ปรับขนาดตัวอักษร: ปกติ (Normal)', 'info');
    }
  },

  resetFontSize: () => {
    App.state.fontSizeLevel = 0;
    document.body.classList.remove('font-size-large', 'font-size-xlarge');
    App.showToast('รีเซ็ตขนาดตัวอักษรเป็นค่าเริ่มต้น', 'info');
  },

  toggleTVMode: () => {
    App.enableTVMode(!App.state.isTVMode);
  },

  enableTVMode: (enabled) => {
    App.state.isTVMode = enabled;
    const btn = document.getElementById('btn-tv-mode');
    if (enabled) {
      document.body.classList.add('tv-projector-mode');
      if (btn) {
        btn.classList.add('bg-amber-400', 'text-slate-950');
        btn.classList.remove('bg-white/15', 'text-white');
      }
      localStorage.setItem('dbt_law13_tvmode', 'true');
      App.showToast('📺 เปิดใช้งานโหมดจอใหญ่ / โปรเจกเตอร์แล้ว (ตัวหนังสือขยายใหญ่พิเศษ)', 'success');
    } else {
      document.body.classList.remove('tv-projector-mode');
      if (btn) {
        btn.classList.remove('bg-amber-400', 'text-slate-950');
        btn.classList.add('bg-white/15', 'text-white');
      }
      localStorage.setItem('dbt_law13_tvmode', 'false');
      App.showToast('ปิดโหมดโปรเจกเตอร์ กลับสู่ขนาดมาตรฐาน', 'info');
    }
  },

  // ---------------------------------------------------------------------------
  // NAVIGATION & TOAST
  // ---------------------------------------------------------------------------
  navigateTo: (view) => {
    App.state.currentView = view;
    document.getElementById('student-section').classList.add('hidden');
    document.getElementById('quiz-section').classList.add('hidden');
    document.getElementById('result-section').classList.add('hidden');
    document.getElementById('teacher-dashboard-section').classList.add('hidden');

    // Manage Teacher Auto Cloud Polling
    if (view === 'teacher') {
      document.getElementById('teacher-dashboard-section').classList.remove('hidden');
      App.renderTeacherTable();
      App.updateTeacherStats();
      App.fetchCloudRecords(false);
      
      // Start auto sync polling every 4 seconds in Teacher Dashboard
      if (App.state.cloudSyncInterval) clearInterval(App.state.cloudSyncInterval);
      App.state.cloudSyncInterval = setInterval(() => {
        if (App.state.currentView === 'teacher') {
          App.fetchCloudRecords(false);
        }
      }, CLOUD_CONFIG.pollIntervalMs);

      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      if (App.state.cloudSyncInterval) {
        clearInterval(App.state.cloudSyncInterval);
        App.state.cloudSyncInterval = null;
      }

      if (view === 'student') {
        document.getElementById('student-section').classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (view === 'quiz') {
        document.getElementById('quiz-section').classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (view === 'result') {
        document.getElementById('result-section').classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  },

  showToast: (message, type = 'info') => {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    const bgClass = type === 'success' ? 'bg-emerald-600' : type === 'error' ? 'bg-rose-600' : 'bg-slate-900';
    const icon = type === 'success' ? 'fa-check' : type === 'error' ? 'fa-triangle-exclamation' : 'fa-circle-info';
    
    toast.className = `${bgClass} text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center space-x-3 text-sm md:text-base font-bold transform transition-all duration-300 opacity-0 translate-y-2`;
    toast.innerHTML = `<i class="fa-solid ${icon} text-lg"></i> <span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.remove('opacity-0', 'translate-y-2');
    }, 10);

    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  },

  // ---------------------------------------------------------------------------
  // CLOUD SYNC & GOOGLE SHEETS WEBHOOK
  // ---------------------------------------------------------------------------
  pushRecordToCloud: async (record) => {
    const roomCode = App.state.settings.cloudRoom || 'lawcom13-krubee';

    // 1. Push to Central Cloud Storage (Firebase / Cloud REST)
    try {
      const cloudUrl = `${CLOUD_CONFIG.endpoint}/${roomCode}/${record.recordId}.json`;
      await fetch(cloudUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });
    } catch (err) {
      console.warn('Cloud sync error:', err);
    }

    // 2. Push to Google Sheets if Webhook is configured
    const sheetsWebhook = App.state.settings.sheetsWebhook;
    if (sheetsWebhook && sheetsWebhook.startsWith('http')) {
      try {
        await fetch(sheetsWebhook, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            studentId: record.studentId,
            studentName: record.studentName,
            className: record.className,
            quizMode: record.quizMode,
            score: record.score,
            totalScore: record.totalScore,
            percentage: record.percentage,
            isPassed: record.isPassed,
            timeSpentText: record.timeSpentText,
            tabSwitches: record.tabSwitches,
            submittedAt: record.submittedAt
          })
        });
      } catch (err) {
        console.warn('Google Sheets Webhook error:', err);
      }
    }
  },

  fetchCloudRecords: async (showNotification = false) => {
    const roomCode = App.state.settings.cloudRoom || 'lawcom13-krubee';
    const cloudUrl = `${CLOUD_CONFIG.endpoint}/${roomCode}.json`;

    try {
      const res = await fetch(cloudUrl);
      if (!res.ok) return;

      const data = await res.json();
      if (!data) return;

      const cloudRecords = Object.values(data);
      if (!Array.isArray(cloudRecords)) return;

      // Merge Cloud Records with Local Records (deduplicating by recordId)
      const existingMap = new Map();
      App.state.quizRecords.forEach(r => existingMap.set(r.recordId, r));

      let hasNewRecords = false;
      cloudRecords.forEach(r => {
        if (!existingMap.has(r.recordId)) {
          existingMap.set(r.recordId, r);
          hasNewRecords = true;
        }
      });

      if (hasNewRecords || showNotification) {
        const merged = Array.from(existingMap.values());
        // Sort newest first
        merged.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        App.state.quizRecords = merged;
        localStorage.setItem('dbt_law13_records', JSON.stringify(merged));

        if (App.state.currentView === 'teacher') {
          App.renderTeacherTable();
          App.updateTeacherStats();
        }

        if (showNotification) {
          App.showToast(`ดึงข้อมูลล่าสุดสำเร็จ (พบคะแนนทั้งหมด ${merged.length} รายการ)`, 'success');
        }
      }
    } catch (err) {
      if (showNotification) {
        App.showToast('ไม่สามารถเชื่อมต่อคลาวด์ได้ในขณะนี้ กำลังใช้ข้อมูลในเครื่อง', 'info');
      }
    }
  },

  refreshCloudRecords: (showToastMsg = true) => {
    App.fetchCloudRecords(showToastMsg);
  },

  copyGoogleAppsScriptCode: () => {
    const scriptCode = `// Google Apps Script สำหรับรับคะแนน DBT Law 13 ComP. เข้า Google Sheets
function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  
  // สร้างหัวตารางอัตโนมัติหากยังไม่มี
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "วัน-เวลาบันทึก",
      "รหัสนักศึกษา",
      "ชื่อ - นามสกุล",
      "กลุ่มเรียน",
      "ชุดแบบทดสอบ",
      "คะแนนที่ได้",
      "คะแนนเต็ม",
      "ร้อยละ (%)",
      "ผลการประเมิน",
      "เวลาที่ใช้",
      "จำนวนสลับจอ (ครั้ง)",
      "เวลาที่ส่ง"
    ]);
  }
  
  var data = JSON.parse(e.postData.contents);
  sheet.appendRow([
    new Date(),
    data.studentId,
    data.studentName,
    data.className,
    data.quizMode,
    data.score,
    data.totalScore,
    data.percentage + '%',
    data.isPassed ? 'ผ่าน' : 'ไม่ผ่าน',
    data.timeSpentText,
    data.tabSwitches,
    data.submittedAt
  ]);
  
  return ContentService.createTextOutput(JSON.stringify({ status: "success" }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

    navigator.clipboard.writeText(scriptCode).then(() => {
      App.showToast('คัดลอกโค้ด Google Apps Script เรียบร้อยแล้ว!', 'success');
      alert(`วิธีนำไปใช้ใน Google Sheets:\n1. เปิด Google Sheets ใหม่\n2. ไปที่เมนู ส่วนขยาย (Extensions) > Apps Script\n3. ลบโค้ดเดิมทั้งหมดออก แล้ววางโค้ดที่คัดลอกนี้ลงไป\n4. กดปุ่ม 'ทำให้ใช้งานได้ (Deploy)' > 'การทำให้ใช้งานได้ใหม่ (New deployment)'\n5. ตรงช่อง 'ผู้ที่มีสิทธิ์เข้าถึง (Who has access)' ให้เลือกเป็น 'ทุกคน (Anyone)' แล้วกด Deploy\n6. คัดลอก Web App URL ที่ได้ มาวางในช่อง Google Sheets Webhook ในระบบนี้`);
    }).catch(() => {
      prompt('กรุณาคัดลอกโค้ดนี้ไปวางใน Google Apps Script:', scriptCode);
    });
  },

  // ---------------------------------------------------------------------------
  // STUDENT INPUT HANDLING (ONLY STUDENT ID & FULL NAME)
  // ---------------------------------------------------------------------------
  onStudentIdInput: (idVal) => {
    const trimmedId = idVal.trim();
    if (!trimmedId) return;

    // Optional Auto-complete Name from Roster if ID matches
    const matched = App.state.studentsRoster.find(s => s.id === trimmedId);
    const nameInput = document.getElementById('student-name-input');
    if (matched && nameInput && !nameInput.value.trim()) {
      nameInput.value = matched.name;
    }
  },

  onModeChanged: (mode) => {
    App.state.quizMode = mode;
  },

  // ---------------------------------------------------------------------------
  // QUIZ ENGINE
  // ---------------------------------------------------------------------------
  startQuiz: () => {
    const idInput = document.getElementById('student-id-input').value.trim();
    const nameInput = document.getElementById('student-name-input').value.trim();

    if (!idInput || !nameInput) {
      App.showToast('กรุณากรอกรหัสนักศึกษา และชื่อ-นามสกุล ให้ครบถ้วน', 'error');
      App.playSound('alert');
      return;
    }

    // Auto-detect class from roster if available, otherwise default to '-'
    const matched = App.state.studentsRoster.find(s => s.id === idInput);
    const resolvedClass = matched ? matched.className : '-';

    // Save Student State
    App.state.currentStudent = {
      id: idInput,
      name: nameInput,
      className: resolvedClass
    };

    // Prepare Questions based on Mode
    let questions = [];
    const mode = App.state.quizMode;
    if (mode === 'part1') {
      questions = QUESTION_BANK.filter(q => q.part === 1);
    } else if (mode === 'part2') {
      questions = QUESTION_BANK.filter(q => q.part === 2);
    } else if (mode === 'random10') {
      const shuffled = [...QUESTION_BANK].sort(() => 0.5 - Math.random());
      questions = shuffled.slice(0, 10);
    } else if (mode === 'full20') {
      questions = [...QUESTION_BANK];
    } else {
      questions = QUESTION_BANK.filter(q => q.part === 1);
    }

    App.state.activeQuestions = questions;
    App.state.currentIndex = 0;
    App.state.userAnswers = {};
    App.state.tabSwitchCount = 0;
    App.state.elapsedSeconds = 0;
    App.state.startTime = new Date();
    App.state.isQuizActive = true;

    // Update Quiz Header Info
    document.getElementById('quiz-student-name').textContent = App.state.currentStudent.name;
    document.getElementById('quiz-student-id').textContent = `รหัส ${App.state.currentStudent.id}`;
    
    const modeLabels = {
      'part1': 'ชุดที่ 1: ความรู้ทั่วไป (10 ข้อ)',
      'part2': 'ชุดที่ 2: สถานการณ์ (10 ข้อ)',
      'random10': 'สุ่ม 10 ข้อ',
      'full20': 'ชุดเต็ม 20 ข้อ'
    };
    document.getElementById('quiz-mode-label').textContent = modeLabels[mode] || '10 ข้อ';
    document.getElementById('quiz-tab-switches').textContent = '0';
    App.updateAntiCheatBadge(0);

    // Start Timer
    if (App.state.timerInterval) clearInterval(App.state.timerInterval);
    App.state.timerInterval = setInterval(App.updateTimer, 1000);
    App.updateTimerDisplay();

    // Render Question & Palette
    App.renderQuestion();
    App.renderPalette();
    App.navigateTo('quiz');
  },

  updateTimer: () => {
    App.state.elapsedSeconds++;
    App.updateTimerDisplay();
  },

  updateTimerDisplay: () => {
    const mins = Math.floor(App.state.elapsedSeconds / 60).toString().padStart(2, '0');
    const secs = (App.state.elapsedSeconds % 60).toString().padStart(2, '0');
    document.getElementById('quiz-timer-display').textContent = `${mins}:${secs}`;
  },

  renderQuestion: () => {
    const q = App.state.activeQuestions[App.state.currentIndex];
    const total = App.state.activeQuestions.length;
    const currentNum = App.state.currentIndex + 1;

    // Progress
    document.getElementById('quiz-progress-text').textContent = `ข้อที่ ${currentNum} จาก ${total}`;
    const percent = Math.round((currentNum / total) * 100);
    document.getElementById('quiz-progress-percent').textContent = `${percent}%`;
    document.getElementById('quiz-progress-bar').style.width = `${percent}%`;

    // Question content
    document.getElementById('quiz-qnum-badge').textContent = currentNum;
    document.getElementById('quiz-part-tag').textContent = q.partTitle || (q.part === 1 ? 'ตอนที่ 1: ความรู้ทั่วไป' : 'ตอนที่ 2: สถานการณ์วิเคราะห์');
    document.getElementById('quiz-question-text').textContent = q.question;

    // Options rendering (Prominent Large Cards)
    const container = document.getElementById('quiz-options-container');
    container.innerHTML = '';

    const selectedKey = App.state.userAnswers[q.id];

    q.options.forEach((opt, idx) => {
      const isSelected = selectedKey === opt.key;
      const card = document.createElement('div');
      card.className = `option-card rounded-2xl p-4 sm:p-5 flex items-center space-x-3.5 sm:space-x-4 ${
        isSelected ? 'selected' : 'bg-slate-50'
      }`;
      card.onclick = () => App.selectOption(opt.key);

      card.innerHTML = `
        <div class="option-badge w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center font-black font-kanit text-lg sm:text-xl shrink-0 transition-all ${
          isSelected ? 'bg-blue-600 text-white shadow-md' : 'bg-white border-2 border-slate-300 text-slate-800'
        }">
          ${opt.key}
        </div>
        <div class="text-base sm:text-lg md:text-xl font-medium text-slate-900 flex-grow leading-relaxed">
          ${opt.text}
        </div>
        <div class="text-slate-400 text-xs font-mono font-bold hidden lg:block">
          [กด ${idx + 1}]
        </div>
      `;
      container.appendChild(card);
    });

    // Navigation buttons state
    document.getElementById('btn-prev-question').disabled = App.state.currentIndex === 0;

    const isLast = App.state.currentIndex === total - 1;
    if (isLast) {
      document.getElementById('btn-next-question').classList.add('hidden');
      document.getElementById('btn-submit-quiz').classList.remove('hidden');
    } else {
      document.getElementById('btn-next-question').classList.remove('hidden');
      document.getElementById('btn-submit-quiz').classList.add('hidden');
    }

    App.renderPalette();
  },

  selectOption: (key) => {
    const q = App.state.activeQuestions[App.state.currentIndex];
    App.state.userAnswers[q.id] = key;
    App.playSound('select');
    App.renderQuestion();
  },

  prevQuestion: () => {
    if (App.state.currentIndex > 0) {
      App.state.currentIndex--;
      App.renderQuestion();
    }
  },

  nextQuestion: () => {
    if (App.state.currentIndex < App.state.activeQuestions.length - 1) {
      App.state.currentIndex++;
      App.renderQuestion();
    }
  },

  jumpToQuestion: (index) => {
    if (index >= 0 && index < App.state.activeQuestions.length) {
      App.state.currentIndex = index;
      App.renderQuestion();
    }
  },

  renderPalette: () => {
    const palette = document.getElementById('quiz-palette');
    palette.innerHTML = '';

    App.state.activeQuestions.forEach((q, idx) => {
      const isAnswered = App.state.userAnswers[q.id] !== undefined;
      const isCurrent = idx === App.state.currentIndex;
      
      const btn = document.createElement('button');
      btn.className = `w-9 h-9 sm:w-10 sm:h-10 rounded-xl text-sm font-bold font-kanit transition-all flex items-center justify-center ${
        isCurrent
          ? 'ring-4 ring-blue-500 ring-offset-2 bg-blue-600 text-white font-black scale-110 shadow'
          : isAnswered
          ? 'bg-blue-100 text-blue-900 border-2 border-blue-300 font-bold'
          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
      }`;
      btn.textContent = idx + 1;
      btn.onclick = () => App.jumpToQuestion(idx);
      palette.appendChild(btn);
    });
  },

  handleQuizKeydown: (e) => {
    if (!App.state.isQuizActive || App.state.currentView !== 'quiz') return;

    const q = App.state.activeQuestions[App.state.currentIndex];
    if (!q) return;

    if (e.key === '1' || e.key.toLowerCase() === 'a') App.selectOption(q.options[0]?.key);
    else if (e.key === '2' || e.key.toLowerCase() === 'b') App.selectOption(q.options[1]?.key);
    else if (e.key === '3' || e.key.toLowerCase() === 'c') App.selectOption(q.options[2]?.key);
    else if (e.key === '4' || e.key.toLowerCase() === 'd') App.selectOption(q.options[3]?.key);
    else if (e.key === 'ArrowRight' || e.key === 'Enter') {
      if (App.state.currentIndex < App.state.activeQuestions.length - 1) {
        App.nextQuestion();
      }
    } else if (e.key === 'ArrowLeft') {
      App.prevQuestion();
    }
  },

  confirmSubmitQuiz: () => {
    const total = App.state.activeQuestions.length;
    const answered = Object.keys(App.state.userAnswers).length;

    if (answered < total) {
      const confirmUnfinished = confirm(`คุณยังตอบไม่ครบ (ตอบแล้ว ${answered} จาก ${total} ข้อ)\nคุณแน่ใจหรือไม่ว่าต้องการส่งคำตอบทันที?`);
      if (!confirmUnfinished) return;
    } else {
      const confirmSubmit = confirm(`คุณตอบครบทั้ง ${total} ข้อแล้ว\nยืนยันการส่งคำตอบหรือไม่?`);
      if (!confirmSubmit) return;
    }

    App.finishQuiz();
  },

  finishQuiz: () => {
    if (App.state.timerInterval) clearInterval(App.state.timerInterval);
    App.state.isQuizActive = false;

    // Calculate Scores
    let correctCount = 0;
    const details = [];

    App.state.activeQuestions.forEach(q => {
      const userChoice = App.state.userAnswers[q.id] || null;
      const isCorrect = userChoice === q.correctAnswer;
      if (isCorrect) correctCount++;

      details.push({
        id: q.id,
        part: q.part,
        question: q.question,
        options: q.options,
        userAnswer: userChoice,
        correctAnswer: q.correctAnswer,
        isCorrect: isCorrect,
        explanation: q.explanation
      });
    });

    const total = App.state.activeQuestions.length;
    const percentage = Math.round((correctCount / total) * 100);
    const passThreshold = App.state.settings.passPercent || 60;
    const isPassed = percentage >= passThreshold;

    // Format duration
    const mins = Math.floor(App.state.elapsedSeconds / 60).toString().padStart(2, '0');
    const secs = (App.state.elapsedSeconds % 60).toString().padStart(2, '0');
    const durationText = `${mins}:${secs} นาที`;

    // Record Object
    const record = {
      recordId: 'REC-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      studentId: App.state.currentStudent.id,
      studentName: App.state.currentStudent.name,
      className: App.state.currentStudent.className,
      quizMode: App.state.quizMode,
      score: correctCount,
      totalScore: total,
      percentage: percentage,
      isPassed: isPassed,
      timeSpentText: durationText,
      timeSpentSeconds: App.state.elapsedSeconds,
      tabSwitches: App.state.tabSwitchCount,
      submittedAt: new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }),
      timestamp: Date.now(),
      details: details
    };

    // 1. Save to LocalStorage
    App.state.quizRecords.unshift(record);
    localStorage.setItem('dbt_law13_records', JSON.stringify(App.state.quizRecords));
    App.state.lastSubmittedRecord = record;

    // 2. Push to Cloud Realtime & Google Sheets
    App.pushRecordToCloud(record);

    // 3. Render Result
    App.renderResultScreen(record);
    App.navigateTo('result');

    // Confetti effect if passed
    if (isPassed && window.confetti) {
      App.playSound('pass');
      window.confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 }
      });
    }
  },

  // ---------------------------------------------------------------------------
  // RESULT SCREEN & REVIEW
  // ---------------------------------------------------------------------------
  renderResultScreen: (record) => {
    document.getElementById('result-student-summary').textContent = record.className && record.className !== '-'
      ? `${record.studentName} (รหัส ${record.studentId}) • ${record.className}`
      : `${record.studentName} (รหัส ${record.studentId})`;
    
    document.getElementById('result-metric-percent').textContent = `${record.percentage}%`;
    document.getElementById('result-metric-time').textContent = record.timeSpentText;
    document.getElementById('result-metric-switches').textContent = `${record.tabSwitches} ครั้ง`;

    // Status Badge & Circle Color
    const statusBadge = document.getElementById('result-status-badge');
    const scoreCircle = document.getElementById('result-score-circle');
    const greetingText = document.getElementById('result-greeting-text');
    const gradeMetric = document.getElementById('result-metric-grade');

    if (record.isPassed) {
      statusBadge.className = "absolute -bottom-3 left-1/2 transform -translate-x-1/2 px-5 py-1.5 rounded-full text-xs sm:text-sm font-black font-kanit uppercase shadow-lg bg-emerald-500 text-white whitespace-nowrap";
      statusBadge.textContent = "ผ่านการประเมิน (PASSED)";
      scoreCircle.className = "w-36 h-36 sm:w-44 sm:h-44 rounded-full border-8 border-emerald-500 flex flex-col items-center justify-center bg-emerald-50 mx-auto shadow-inner";
      document.getElementById('result-score-number').className = "text-5xl sm:text-6xl font-black font-kanit text-emerald-700 leading-none";
      greetingText.textContent = record.percentage >= 80 ? "ยอดเยี่ยมมาก! มีความรู้ความเข้าใจดีเลิศ" : "ยินดีด้วย! คุณผ่านการทดสอบ";

      let grade = "ผ่านเกณฑ์";
      if (record.percentage >= 80) grade = "ดีเยี่ยม";
      else if (record.percentage >= 70) grade = "ดี";
      gradeMetric.textContent = grade;
      gradeMetric.className = "text-xl sm:text-2xl font-black text-emerald-600 font-kanit";
    } else {
      statusBadge.className = "absolute -bottom-3 left-1/2 transform -translate-x-1/2 px-5 py-1.5 rounded-full text-xs sm:text-sm font-black font-kanit uppercase shadow-lg bg-rose-500 text-white whitespace-nowrap";
      statusBadge.textContent = "ยังไม่ผ่านเกณฑ์ (FAILED)";
      scoreCircle.className = "w-36 h-36 sm:w-44 sm:h-44 rounded-full border-8 border-rose-500 flex flex-col items-center justify-center bg-rose-50 mx-auto shadow-inner";
      document.getElementById('result-score-number').className = "text-5xl sm:text-6xl font-black font-kanit text-rose-700 leading-none";
      greetingText.textContent = "พยายามอีกนิด! ทบทวน 13 ข้อกฎหมายแล้วลองใหม่อีกครั้ง";
      gradeMetric.textContent = "ต้องปรับปรุง";
      gradeMetric.className = "text-xl sm:text-2xl font-black text-rose-600 font-kanit";
    }

    // Render Review List
    App.renderReviewList(record.details);
  },

  renderReviewList: (details) => {
    const list = document.getElementById('result-review-list');
    list.innerHTML = '';

    details.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = `p-4 sm:p-6 rounded-2xl border-2 ${
        item.isCorrect ? 'bg-emerald-50/50 border-emerald-300' : 'bg-rose-50/50 border-rose-300'
      }`;

      let optionsHtml = '';
      item.options.forEach(opt => {
        const isUser = opt.key === item.userAnswer;
        const isCorrect = opt.key === item.correctAnswer;
        
        let optStyle = 'border-slate-200 bg-white text-slate-800';
        let badge = '';

        if (isCorrect) {
          optStyle = 'border-2 border-emerald-500 bg-emerald-100 text-emerald-950 font-bold';
          badge = '<span class="text-xs px-2.5 py-1 rounded-md bg-emerald-600 text-white ml-2">✓ คำตอบที่ถูกต้อง</span>';
        } else if (isUser && !isCorrect) {
          optStyle = 'border-2 border-rose-400 bg-rose-100 text-rose-950 font-bold';
          badge = '<span class="text-xs px-2.5 py-1 rounded-md bg-rose-600 text-white ml-2">✗ คุณเลือกข้อนี้</span>';
        }

        optionsHtml += `
          <div class="p-3 sm:p-3.5 rounded-xl border text-sm sm:text-base flex items-center justify-between ${optStyle}">
            <div><strong>${opt.key}.</strong> ${opt.text}</div>
            <div>${badge}</div>
          </div>
        `;
      });

      card.innerHTML = `
        <div class="flex items-start justify-between gap-2 mb-3">
          <div class="flex items-center space-x-2.5">
            <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold ${
              item.isCorrect ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
            }">
              ${item.isCorrect ? '<i class="fa-solid fa-check"></i>' : '<i class="fa-solid fa-xmark"></i>'}
            </span>
            <span class="font-black font-kanit text-base sm:text-lg text-slate-900">ข้อที่ ${index + 1}</span>
          </div>
          <span class="text-xs sm:text-sm font-bold px-3 py-1 rounded-full ${item.isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
            ${item.isCorrect ? '+1 คะแนน' : '0 คะแนน'}
          </span>
        </div>
        <p class="font-bold text-slate-900 text-base sm:text-lg mb-4 leading-relaxed">${item.question}</p>
        <div class="space-y-2.5 mb-4">
          ${optionsHtml}
        </div>
        <div class="bg-white/90 p-4 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-700 leading-relaxed">
          <strong class="text-blue-800 flex items-center gap-1.5 mb-1 font-bold"><i class="fa-solid fa-lightbulb text-amber-500"></i> คำอธิบาย:</strong>
          ${item.explanation}
        </div>
      `;

      list.appendChild(card);
    });
  },

  toggleReviewAnswers: () => {
    const container = document.getElementById('result-review-container');
    container.classList.toggle('hidden');
    if (!container.classList.contains('hidden')) {
      container.scrollIntoView({ behavior: 'smooth' });
    }
  },

  printCertificate: () => {
    window.print();
  },

  // ---------------------------------------------------------------------------
  // ANTI-CHEAT (TAB SWITCH & APP SWITCH DETECTION - OPTIMIZED FOR MOBILE)
  // ---------------------------------------------------------------------------
  setupAntiCheat: () => {
    // 1. Detect actual tab / app switching via visibilitychange (Standard W3C)
    document.addEventListener('visibilitychange', () => {
      if (!App.state.isQuizActive || App.state.currentView !== 'quiz') return;

      if (document.visibilityState === 'hidden' || document.hidden) {
        // Record timestamp when the user leaves the tab or switches app
        App.state.tabHiddenStartTime = Date.now();
      } else if (document.visibilityState === 'visible' && !document.hidden) {
        // When student returns to the tab
        if (App.state.tabHiddenStartTime) {
          const durationHidden = Date.now() - App.state.tabHiddenStartTime;
          App.state.tabHiddenStartTime = null;

          // Must actually be out of the tab for more than 1.2 seconds to avoid scroll/viewport bounce glitches
          if (durationHidden >= 1200) {
            App.triggerAntiCheatEvent();
          }
        }
      }
    });

    // 2. Track touch activity to ensure smooth mobile scrolling without false alarms
    window.addEventListener('touchstart', () => { App.state.isTouchActive = true; }, { passive: true });
    window.addEventListener('touchend', () => { 
      setTimeout(() => { App.state.isTouchActive = false; }, 400); 
    }, { passive: true });
    window.addEventListener('touchcancel', () => { App.state.isTouchActive = false; }, { passive: true });

    // Note: NEVER use window.onblur on mobile browsers as it triggers during normal scrolling,
    // address bar collapse, overscroll bounce, and virtual keyboard events.
  },

  triggerAntiCheatEvent: () => {
    // Cooldown check (prevent multiple triggers within 3 seconds)
    const now = Date.now();
    if (now - (App.state.lastCheatTriggerTime || 0) < 3000) return;
    App.state.lastCheatTriggerTime = now;

    App.state.tabSwitchCount++;
    document.getElementById('quiz-tab-switches').textContent = App.state.tabSwitchCount;
    App.updateAntiCheatBadge(App.state.tabSwitchCount);
    
    // Show warning modal
    document.getElementById('anticheat-modal-count').textContent = App.state.tabSwitchCount;
    document.getElementById('anti-cheat-modal').classList.remove('hidden');
    App.playSound('alert');
  },

  dismissAntiCheatModal: () => {
    document.getElementById('anti-cheat-modal').classList.add('hidden');
  },

  updateAntiCheatBadge: (count) => {
    const badge = document.getElementById('quiz-anticheat-badge');
    if (!badge) return;
    if (count === 0) {
      badge.className = "px-3 sm:px-4 py-2 rounded-xl bg-emerald-50 text-emerald-800 border-2 border-emerald-300 flex items-center space-x-1.5 font-bold";
    } else {
      badge.className = "px-3 sm:px-4 py-2 rounded-xl bg-rose-50 text-rose-800 border-2 border-rose-300 flex items-center space-x-1.5 font-bold animate-pulse";
    }
  },

  // ---------------------------------------------------------------------------
  // 13 LAW SUMMARY & INFOGRAPHIC MODAL
  // ---------------------------------------------------------------------------
  openInfographicModal: () => {
    document.getElementById('infographic-modal').classList.remove('hidden');
  },

  closeInfographicModal: () => {
    document.getElementById('infographic-modal').classList.add('hidden');
  },

  switchInfographicView: (mode) => {
    const cardsView = document.getElementById('info-cards-container');
    const imageView = document.getElementById('info-image-container');
    const btnCards = document.getElementById('btn-view-cards');
    const btnImage = document.getElementById('btn-view-image');

    if (mode === 'cards') {
      cardsView.classList.remove('hidden');
      imageView.classList.add('hidden');
      btnCards.className = "px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold font-kanit bg-blue-600 text-white shadow-md";
      btnImage.className = "px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold font-kanit bg-slate-100 text-slate-700 hover:bg-slate-200";
    } else {
      cardsView.classList.add('hidden');
      imageView.classList.remove('hidden');
      btnCards.className = "px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold font-kanit bg-slate-100 text-slate-700 hover:bg-slate-200";
      btnImage.className = "px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold font-kanit bg-blue-600 text-white shadow-md";
    }
  },

  render13LawCards: () => {
    const container = document.getElementById('info-cards-container');
    if (!container || !LAW_13_SUMMARY) return;

    container.innerHTML = '';
    LAW_13_SUMMARY.forEach(law => {
      const card = document.createElement('div');
      card.className = "bg-slate-50 p-4 sm:p-5 rounded-2xl border-2 border-slate-200 flex items-start space-x-4 hover:border-blue-400 transition-all";
      card.innerHTML = `
        <div class="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black font-kanit text-base shrink-0 shadow-sm">
          ${law.no}
        </div>
        <div>
          <h4 class="font-bold text-slate-900 text-base sm:text-lg mb-1">${law.title}</h4>
          <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">${law.desc}</p>
        </div>
      `;
      container.appendChild(card);
    });
  },

  // ---------------------------------------------------------------------------
  // TEACHER AUTH & DASHBOARD
  // ---------------------------------------------------------------------------
  openTeacherAuth: () => {
    App.state.teacherPinInput = '';
    App.updatePinDisplay();
    document.getElementById('pin-error-msg').textContent = '';
    document.getElementById('teacher-auth-modal').classList.remove('hidden');
  },

  closeTeacherAuth: () => {
    document.getElementById('teacher-auth-modal').classList.add('hidden');
  },

  enterPinDigit: (digit) => {
    if (App.state.teacherPinInput.length < 6) {
      App.state.teacherPinInput += digit;
      App.updatePinDisplay();
      if (App.state.teacherPinInput.length === 6) {
        setTimeout(App.checkPin, 150);
      }
    }
  },

  deletePinDigit: () => {
    if (App.state.teacherPinInput.length > 0) {
      App.state.teacherPinInput = App.state.teacherPinInput.slice(0, -1);
      App.updatePinDisplay();
    }
  },

  clearPin: () => {
    App.state.teacherPinInput = '';
    App.updatePinDisplay();
  },

  updatePinDisplay: () => {
    const len = App.state.teacherPinInput.length;
    for (let i = 1; i <= 6; i++) {
      const dot = document.getElementById(`pin-dot-${i}`);
      if (i <= len) {
        dot.className = "w-4 h-4 rounded-full border-2 border-blue-600 bg-blue-600 shadow-sm transition-all";
      } else {
        dot.className = "w-4 h-4 rounded-full border-2 border-slate-300 bg-slate-100 transition-all";
      }
    }
  },

  checkPin: () => {
    const currentPin = App.state.settings.pin || '123456';
    if (App.state.teacherPinInput === currentPin) {
      App.closeTeacherAuth();
      App.showToast('เข้าสู่ระบบครูผู้สอนเรียบร้อยแล้ว', 'success');
      App.navigateTo('teacher');
    } else {
      document.getElementById('pin-error-msg').textContent = 'รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง';
      App.playSound('alert');
      App.clearPin();
    }
  },

  logoutTeacher: () => {
    App.showToast('ออกจากระบบผู้สอนแล้ว', 'info');
    App.navigateTo('student');
  },

  // ---------------------------------------------------------------------------
  // TEACHER SCORE TABLE & STATS
  // ---------------------------------------------------------------------------
  updateTeacherStats: () => {
    const records = App.state.quizRecords;
    const total = records.length;

    let passed = 0;
    let failed = 0;
    let sumScore = 0;
    let sumSwitches = 0;

    records.forEach(r => {
      if (r.isPassed) passed++;
      else failed++;
      sumScore += r.score;
      sumSwitches += (r.tabSwitches || 0);
    });

    document.getElementById('stat-total-submissions').textContent = total;
    document.getElementById('stat-pass-count').textContent = passed;
    document.getElementById('stat-pass-rate').textContent = total ? `${Math.round((passed / total) * 100)}% ผ่าน` : '0%';
    
    document.getElementById('stat-fail-count').textContent = failed;
    document.getElementById('stat-fail-rate').textContent = total ? `${Math.round((failed / total) * 100)}% ไม่ผ่าน` : '0%';

    document.getElementById('stat-avg-score').textContent = total ? (sumScore / total).toFixed(1) : '0.0';
    document.getElementById('stat-avg-switches').textContent = total ? (sumSwitches / total).toFixed(1) : '0.0';
  },

  renderTeacherTable: () => {
    const tbody = document.getElementById('teacher-score-tbody');
    const search = document.getElementById('teacher-search-input').value.toLowerCase().trim();
    const classFilter = document.getElementById('teacher-filter-class').value;
    const statusFilter = document.getElementById('teacher-filter-status').value;

    let filtered = App.state.quizRecords.filter(r => {
      const matchSearch = !search || 
        r.studentName.toLowerCase().includes(search) || 
        r.studentId.includes(search);

      const matchClass = classFilter === 'all' || r.className === classFilter;
      const matchStatus = statusFilter === 'all' || 
        (statusFilter === 'pass' && r.isPassed) || 
        (statusFilter === 'fail' && !r.isPassed);

      return matchSearch && matchClass && matchStatus;
    });

    tbody.innerHTML = '';

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="12" class="text-center py-8 text-slate-400 text-sm">
            <i class="fa-solid fa-inbox text-3xl mb-2 block"></i>
            ยังไม่มีข้อมูลคะแนนที่ตรงกับเงื่อนไข หรือกำลังรอการซิงค์จากผู้เรียน...
          </td>
        </tr>
      `;
      return;
    }

    filtered.forEach((r, idx) => {
      const tr = document.createElement('tr');
      tr.className = "hover:bg-slate-50 transition-colors";

      const modeThai = {
        'part1': 'ชุดที่ 1 (10 ข้อ)',
        'part2': 'ชุดที่ 2 (10 ข้อ)',
        'random10': 'สุ่ม 10 ข้อ',
        'full20': 'ชุดเต็ม 20 ข้อ'
      }[r.quizMode] || r.quizMode;

      tr.innerHTML = `
        <td class="py-3 px-4 text-center font-mono text-xs">${idx + 1}</td>
        <td class="py-3 px-4 font-mono font-bold text-slate-900">${r.studentId}</td>
        <td class="py-3 px-4 font-bold text-slate-900">${r.studentName}</td>
        <td class="py-3 px-4 text-xs"><span class="px-2.5 py-1 bg-slate-100 text-slate-800 rounded-lg font-bold">${r.className}</span></td>
        <td class="py-3 px-4 text-xs text-slate-600 font-medium">${modeThai}</td>
        <td class="py-3 px-4 text-center font-black text-slate-900">${r.score}/${r.totalScore}</td>
        <td class="py-3 px-4 text-center font-mono font-bold ${r.isPassed ? 'text-emerald-600' : 'text-rose-600'}">${r.percentage}%</td>
        <td class="py-3 px-4 text-center font-mono text-xs text-slate-600">${r.timeSpentText}</td>
        <td class="py-3 px-4 text-center">
          <span class="px-2.5 py-1 rounded-full text-xs font-black ${
            r.tabSwitches > 0 ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
          }">${r.tabSwitches}</span>
        </td>
        <td class="py-3 px-4 text-center">
          <span class="px-3 py-1 rounded-full text-xs font-bold ${
            r.isPassed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
          }">${r.isPassed ? 'ผ่าน' : 'ไม่ผ่าน'}</span>
        </td>
        <td class="py-3 px-4 text-center text-xs text-slate-500 font-medium">${r.submittedAt}</td>
        <td class="py-3 px-4 text-center">
          <div class="flex items-center justify-center space-x-2">
            <button onclick="App.viewStudentDetail('${r.recordId}')" class="p-2 text-blue-600 hover:bg-blue-50 rounded-xl transition-all" title="ดูข้อที่ตอบ">
              <i class="fa-solid fa-eye text-base"></i>
            </button>
            <button onclick="App.deleteRecord('${r.recordId}')" class="p-2 text-rose-500 hover:bg-rose-50 rounded-xl transition-all" title="ลบข้อมูล">
              <i class="fa-solid fa-trash-can text-base"></i>
            </button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    });
  },

  viewStudentDetail: (recordId) => {
    const record = App.state.quizRecords.find(r => r.recordId === recordId);
    if (!record) return;

    document.getElementById('student-detail-title').textContent = `ผลการสอบ: ${record.studentName}`;
    document.getElementById('student-detail-sub').textContent = `รหัส ${record.studentId} • ${record.className} • ได้ ${record.score}/${record.totalScore} คะแนน (${record.percentage}%) • สลับจอ ${record.tabSwitches} ครั้ง`;

    const body = document.getElementById('student-detail-body');
    body.innerHTML = '';

    if (!record.details || record.details.length === 0) {
      body.innerHTML = '<div class="p-4 text-center text-slate-500">ไม่มีข้อมูลรายละเอียดข้อสอบสำหรับรายการนี้</div>';
    } else {
      record.details.forEach((d, idx) => {
        const item = document.createElement('div');
        item.className = `p-4 rounded-2xl border-2 ${d.isCorrect ? 'bg-emerald-50/60 border-emerald-300' : 'bg-rose-50/60 border-rose-300'}`;
        
        const userOpt = d.options.find(o => o.key === d.userAnswer);
        const correctOpt = d.options.find(o => o.key === d.correctAnswer);

        item.innerHTML = `
          <div class="flex justify-between font-bold text-sm mb-1.5">
            <span>ข้อที่ ${idx + 1}: ${d.question}</span>
            <span class="${d.isCorrect ? 'text-emerald-700' : 'text-rose-700'}">${d.isCorrect ? '✓ ถูกต้อง' : '✗ ไม่ถูกต้อง'}</span>
          </div>
          <div class="text-slate-700 space-y-1 font-medium text-xs sm:text-sm">
            <div>ผู้เรียนตอบ: <strong class="${d.isCorrect ? 'text-emerald-700' : 'text-rose-700'}">${d.userAnswer || '-'} (${userOpt ? userOpt.text : 'ไม่ได้ตอบ'})</strong></div>
            <div>เฉลยที่ถูกต้อง: <strong class="text-emerald-700">${d.correctAnswer} (${correctOpt ? correctOpt.text : ''})</strong></div>
          </div>
          <div class="text-xs text-slate-600 mt-2 bg-white/80 p-2.5 rounded-xl border border-slate-200">
            💡 คำอธิบาย: ${d.explanation}
          </div>
        `;
        body.appendChild(item);
      });
    }

    document.getElementById('student-detail-modal').classList.remove('hidden');
  },

  closeStudentDetailModal: () => {
    document.getElementById('student-detail-modal').classList.add('hidden');
  },

  deleteRecord: async (recordId) => {
    if (confirm('คุณต้องการลบผลคะแนนรายการนี้ใช่หรือไม่?')) {
      App.state.quizRecords = App.state.quizRecords.filter(r => r.recordId !== recordId);
      localStorage.setItem('dbt_law13_records', JSON.stringify(App.state.quizRecords));
      
      // Delete from Cloud
      const roomCode = App.state.settings.cloudRoom || 'lawcom13-krubee';
      try {
        await fetch(`${CLOUD_CONFIG.endpoint}/${roomCode}/${recordId}.json`, { method: 'DELETE' });
      } catch (e) {}

      App.renderTeacherTable();
      App.updateTeacherStats();
      App.showToast('ลบรายการคะแนนเรียบร้อยแล้ว', 'info');
    }
  },

  confirmClearRecords: async () => {
    if (confirm('คำเตือน: คุณต้องการล้างประวัติคะแนนของนักศึกษาทั้งหมดใช่หรือไม่? (การกระทำนี้ไม่สามารถย้อนกลับได้)')) {
      App.state.quizRecords = [];
      localStorage.setItem('dbt_law13_records', JSON.stringify([]));

      // Clear Cloud Records
      const roomCode = App.state.settings.cloudRoom || 'lawcom13-krubee';
      try {
        await fetch(`${CLOUD_CONFIG.endpoint}/${roomCode}.json`, { method: 'DELETE' });
      } catch (e) {}

      App.renderTeacherTable();
      App.updateTeacherStats();
      App.showToast('ล้างข้อมูลคะแนนทั้งหมดแล้ว', 'info');
    }
  },

  // ---------------------------------------------------------------------------
  // EXCEL EXPORT (.xlsx) VIA SheetJS
  // ---------------------------------------------------------------------------
  exportToExcel: () => {
    if (!window.XLSX) {
      alert('ไลบรารี Excel กำลังโหลด กรุณาลองใหม่อีกครั้ง');
      return;
    }

    const records = App.state.quizRecords;
    if (records.length === 0) {
      App.showToast('ไม่มีข้อมูลคะแนนสำหรับส่งออก Excel', 'error');
      return;
    }

    // Format Data for Sheet
    const excelData = records.map((r, i) => ({
      "ลำดับ": i + 1,
      "รหัสนักศึกษา": r.studentId,
      "ชื่อ - นามสกุล": r.studentName,
      "กลุ่มเรียน": r.className,
      "ชุดแบบทดสอบ": r.quizMode,
      "คะแนนที่ได้": r.score,
      "คะแนนเต็ม": r.totalScore,
      "ร้อยละ (%)": r.percentage,
      "ผลการประเมิน": r.isPassed ? "ผ่าน" : "ไม่ผ่าน",
      "เวลาที่ใช้": r.timeSpentText,
      "จำนวนครั้งสลับหน้าจอ (ครั้ง)": r.tabSwitches,
      "วัน-เวลาที่ส่งข้อสอบ": r.submittedAt
    }));

    const worksheet = XLSX.utils.json_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "คะแนน พ.ร.บ.คอมพิวเตอร์");

    // Auto-fit column widths
    const max_widths = [
      { wch: 8 },  // ลำดับ
      { wch: 16 }, // รหัส
      { wch: 28 }, // ชื่อ
      { wch: 12 }, // ห้อง
      { wch: 16 }, // ชุด
      { wch: 12 }, // คะแนน
      { wch: 12 }, // เต็ม
      { wch: 12 }, // ร้อยละ
      { wch: 14 }, // ผล
      { wch: 14 }, // เวลา
      { wch: 26 }, // สลับจอ
      { wch: 22 }  // วันเวลา
    ];
    worksheet['!cols'] = max_widths;

    // Export File
    const today = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `DBT_Law13_Score_Report_${today}.xlsx`);
    App.showToast('ส่งออกไฟล์ Excel เรียบร้อยแล้ว!', 'success');
  },

  // ---------------------------------------------------------------------------
  // PRINT-READY ACADEMIC SCORE REPORT (รายคาบ / รายวิชา)
  // ---------------------------------------------------------------------------
  printReport: () => {
    const records = App.state.quizRecords;
    if (records.length === 0) {
      App.showToast('ไม่มีข้อมูลสำหรับพิมพ์รายงานคะแนน', 'error');
      return;
    }

    const classFilter = document.getElementById('teacher-filter-class').value;
    const selectedClassName = classFilter === 'all' ? 'ทุกกลุ่มเรียน' : classFilter;

    const filtered = classFilter === 'all' ? records : records.filter(r => r.className === classFilter);

    // Populate Printable Header Meta
    document.getElementById('print-report-class').innerHTML = `<strong>ระดับชั้น/กลุ่มเรียน:</strong> ${selectedClassName}`;
    document.getElementById('print-report-teacher').innerHTML = `<strong>ครูผู้สอน/ผู้ประเมิน:</strong> ${App.state.settings.teacherName || 'ครูบี ผ่องพรรณ จันทร์สมร'}`;
    document.getElementById('print-report-date').innerHTML = `<strong>วันที่พิมพ์:</strong> ${new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}`;
    document.getElementById('print-report-count').innerHTML = `<strong>จำนวนผู้เข้าทดสอบ:</strong> ${filtered.length} คน`;

    // Populate Printable Table
    const tbody = document.getElementById('print-report-tbody');
    tbody.innerHTML = '';

    let passCount = 0;
    let failCount = 0;
    let sum = 0;

    filtered.forEach((r, idx) => {
      if (r.isPassed) passCount++;
      else failCount++;
      sum += r.score;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="text-align: center;">${idx + 1}</td>
        <td style="text-align: center; font-family: monospace;">${r.studentId}</td>
        <td>${r.studentName}</td>
        <td style="text-align: center;">${r.className}</td>
        <td style="text-align: center; font-weight: bold;">${r.score}/${r.totalScore}</td>
        <td style="text-align: center;">${r.percentage}%</td>
        <td style="text-align: center;">${r.tabSwitches}</td>
        <td style="text-align: center; font-weight: bold;">${r.isPassed ? 'ผ่าน' : 'ไม่ผ่าน'}</td>
      `;
      tbody.appendChild(tr);
    });

    // Populate Printable Stats Box
    const total = filtered.length;
    document.getElementById('print-stat-total').textContent = total;
    document.getElementById('print-stat-pass').textContent = passCount;
    document.getElementById('print-stat-passrate').textContent = total ? `${Math.round((passCount / total) * 100)}%` : '0%';
    document.getElementById('print-stat-fail').textContent = failCount;
    document.getElementById('print-stat-avg').textContent = total ? (sum / total).toFixed(1) : '0.0';

    // Show Print Container and Trigger Browser Print
    const printContainer = document.getElementById('print-report-container');
    printContainer.classList.remove('hidden');

    setTimeout(() => {
      window.print();
    }, 200);
  },

  // ---------------------------------------------------------------------------
  // ROSTER MANAGEMENT
  // ---------------------------------------------------------------------------
  openRosterManager: () => {
    App.renderRosterPreview();
    document.getElementById('roster-modal').classList.remove('hidden');
  },

  closeRosterModal: () => {
    document.getElementById('roster-modal').classList.add('hidden');
  },

  renderRosterPreview: () => {
    const list = document.getElementById('roster-list-preview');
    const roster = App.state.studentsRoster;
    document.getElementById('roster-count-display').textContent = roster.length;

    list.innerHTML = '';
    if (roster.length === 0) {
      list.innerHTML = '<div class="p-3 text-center text-slate-400">ยังไม่มีรายชื่อในระบบ</div>';
      return;
    }

    roster.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between p-2.5 hover:bg-slate-50';
      row.innerHTML = `
        <div>
          <strong>${s.id}</strong> - ${s.name} <span class="text-slate-500 font-medium">(${s.className})</span>
        </div>
        <button onclick="App.deleteRosterStudent(${idx})" class="text-rose-500 hover:text-rose-700 p-1.5">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      `;
      list.appendChild(row);
    });
  },

  addSingleStudent: () => {
    const id = document.getElementById('roster-add-id').value.trim();
    const name = document.getElementById('roster-add-name').value.trim();
    const className = document.getElementById('roster-add-class').value;

    if (!id || !name) {
      App.showToast('กรุณาระบุรหัสและชื่อนักศึกษา', 'error');
      return;
    }

    App.state.studentsRoster.push({ id, name, className });
    localStorage.setItem('dbt_law13_roster', JSON.stringify(App.state.studentsRoster));
    
    document.getElementById('roster-add-id').value = '';
    document.getElementById('roster-add-name').value = '';
    App.renderRosterPreview();
    App.showToast(`เพิ่ม ${name} เข้าระบบแล้ว`, 'success');
  },

  importBulkStudents: () => {
    const text = document.getElementById('roster-bulk-textarea').value.trim();
    if (!text) {
      App.showToast('กรุณาวางข้อความรายชื่อนักศึกษาก่อน', 'error');
      return;
    }

    const lines = text.split('\n');
    let added = 0;

    lines.forEach(line => {
      const parts = line.split(',').map(p => p.trim());
      if (parts.length >= 2) {
        const id = parts[0];
        const name = parts[1];
        const className = parts[2] || 'ปวช.1/1';
        if (id && name) {
          App.state.studentsRoster.push({ id, name, className });
          added++;
        }
      }
    });

    localStorage.setItem('dbt_law13_roster', JSON.stringify(App.state.studentsRoster));
    document.getElementById('roster-bulk-textarea').value = '';
    App.renderRosterPreview();
    App.showToast(`นำเข้ารายชื่อสำเร็จ ${added} คน`, 'success');
  },

  deleteRosterStudent: (index) => {
    App.state.studentsRoster.splice(index, 1);
    localStorage.setItem('dbt_law13_roster', JSON.stringify(App.state.studentsRoster));
    App.renderRosterPreview();
  },

  resetDefaultRoster: () => {
    if (confirm('คุณต้องการรีเซ็ตรายชื่อเป็นข้อมูลตัวอย่างเริ่มต้นใช่หรือไม่?')) {
      App.state.studentsRoster = [...DEFAULT_STUDENT_ROSTER];
      localStorage.setItem('dbt_law13_roster', JSON.stringify(App.state.studentsRoster));
      App.renderRosterPreview();
      App.showToast('โหลดรายชื่อตัวอย่างเริ่มต้นแล้ว', 'info');
    }
  },

  clearAllRoster: () => {
    if (confirm('คุณต้องการลบรายชื่อนักศึกษาทั้งหมดใช่หรือไม่?')) {
      App.state.studentsRoster = [];
      localStorage.setItem('dbt_law13_roster', JSON.stringify([]));
      App.renderRosterPreview();
      App.showToast('ล้างรายชื่อนักศึกษาทั้งหมดแล้ว', 'info');
    }
  },

  // ---------------------------------------------------------------------------
  // SETTINGS MODAL
  // ---------------------------------------------------------------------------
  openSettingsModal: () => {
    document.getElementById('setting-new-pin').value = App.state.settings.pin;
    document.getElementById('setting-pass-percent').value = App.state.settings.passPercent;
    document.getElementById('setting-teacher-name').value = App.state.settings.teacherName;
    document.getElementById('setting-sheets-webhook').value = App.state.settings.sheetsWebhook || '';
    document.getElementById('setting-cloud-room').value = App.state.settings.cloudRoom || 'lawcom13-krubee';
    document.getElementById('settings-modal').classList.remove('hidden');
  },

  closeSettingsModal: () => {
    document.getElementById('settings-modal').classList.add('hidden');
  },

  saveSettings: () => {
    const pin = document.getElementById('setting-new-pin').value.trim();
    const passPercent = parseInt(document.getElementById('setting-pass-percent').value, 10) || 60;
    const teacherName = document.getElementById('setting-teacher-name').value.trim() || 'ครูบี ผ่องพรรณ จันทร์สมร';
    const sheetsWebhook = document.getElementById('setting-sheets-webhook').value.trim();
    const cloudRoom = document.getElementById('setting-cloud-room').value.trim() || 'lawcom13-krubee';

    if (pin && pin.length !== 6) {
      App.showToast('รหัส PIN ต้องมีความยาว 6 หลัก', 'error');
      return;
    }

    App.state.settings = {
      pin: pin || App.state.settings.pin,
      passPercent: passPercent,
      teacherName: teacherName,
      sheetsWebhook: sheetsWebhook,
      cloudRoom: cloudRoom
    };

    localStorage.setItem('dbt_law13_settings', JSON.stringify(App.state.settings));
    App.closeSettingsModal();
    App.showToast('บันทึกการตั้งค่าระบบเรียบร้อยแล้ว', 'success');
  }
};

// Initialize App on DOM Ready
document.addEventListener('DOMContentLoaded', App.init);
