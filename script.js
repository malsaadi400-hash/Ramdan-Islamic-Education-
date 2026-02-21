import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import { getFirestore, doc, setDoc, getDoc } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

let currentGrade = 5;
let gradesData = {}; 
let currentCategory = null; 
let timerInterval;
let timeLeft;
let user = null;
let db = null;
let auth = null;
const appId = typeof __app_id !== 'undefined' ? __app_id : 'ramadan-quiz-cobihi-2024-v2';

const gradeNames = {5: "الخامس", 6: "السادس", 7: "السابع", 8: "الثامن", 9: "التاسع", 10: "العاشر"};
const gradeIcons = {5: "🎒", 6: "📚", 7: "🖋️", 8: "🧪", 9: "📐", 10: "🎓"};
const categories = ["القرآن الكريم وتجويده", "السنة النبوية", "العقيدة", "الفقه", "السيرة", "القيم والأخلاق"];

function playSound(type) {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const now = context.currentTime;
    if (type === 'correct') {
        const numClaps = 30; 
        for(let j=0; j<numClaps; j++) {
            const clapTime = now + (j * 0.08) + (Math.random() * 0.05);
            const bufferSize = context.sampleRate * 0.25;
            const buffer = context.createBuffer(1, bufferSize, context.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
            const noise = context.createBufferSource(); noise.buffer = buffer;
            const filter = context.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 1100 + (Math.random() * 400);
            const gain = context.createGain(); gain.gain.setValueAtTime(0, clapTime); gain.gain.linearRampToValueAtTime(0.8, clapTime + 0.01); gain.gain.exponentialRampToValueAtTime(0.01, clapTime + 0.18);
            noise.connect(filter); filter.connect(gain); gain.connect(context.destination); noise.start(clapTime);
        }
        [523.25, 659.25, 783.99, 1046.50].forEach((f, i) => {
            const osc = context.createOscillator(); const g = context.createGain(); osc.type = 'sine'; osc.frequency.setValueAtTime(f, now);
            g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.4, now + 0.2); g.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
            osc.connect(g); g.connect(context.destination); osc.start(now); osc.stop(now + 2.0);
        });
    } else if (type === 'wrong') {
        const osc = context.createOscillator(); const g = context.createGain(); const osc2 = context.createOscillator();
        osc.type = 'triangle'; osc.frequency.setValueAtTime(220, now); osc.frequency.exponentialRampToValueAtTime(80, now + 1.2);
        osc2.type = 'sine'; osc2.frequency.setValueAtTime(215, now); osc2.frequency.exponentialRampToValueAtTime(75, now + 1.2);
        g.gain.setValueAtTime(0.4, now); g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
        osc.connect(g); osc2.connect(g); g.connect(context.destination);
        osc.start(now); osc2.start(now); osc.stop(now + 1.5); osc2.stop(now + 1.5);
    }
}

async function initializeFirebase() {
    try {
        const firebaseConfig = JSON.parse(__firebase_config);
        const app = initializeApp(firebaseConfig);
        auth = getAuth(app);
        db = getFirestore(app);
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) { await signInWithCustomToken(auth, __initial_auth_token); } 
        else { await signInAnonymously(auth); }
        onAuthStateChanged(auth, async (au) => {
            if (au) {
                user = au; await loadData();
                const overlay = document.getElementById('loading-overlay');
                if (overlay) { overlay.style.opacity = '0'; setTimeout(() => overlay.style.display = 'none', 500); }
            }
        });
    } catch (err) {
        loadLocalData();
        refreshView();
        renderGradeTabs();
        const overlay = document.getElementById('loading-overlay');
        if (overlay) overlay.style.display = 'none';
    }
    populateDropdowns();
}

function populateDropdowns() {
    const limitSel = document.getElementById('admin-q-limit');
    const catQSel = document.getElementById('admin-cat-q-count');
    if (limitSel) {
        limitSel.innerHTML = '';
        for(let i=1; i<=20; i++) {
            const opt = document.createElement('option'); opt.value = i; opt.innerText = `${i} أسئلة`; limitSel.appendChild(opt);
        }
        const unlim = document.createElement('option'); unlim.value = 999; unlim.innerText = "بدون حد"; limitSel.appendChild(unlim);
    }
    if (catQSel) {
        catQSel.innerHTML = '';
        for(let i=1; i<=20; i++) {
            const opt = document.createElement('option'); opt.value = i; opt.innerText = `${i} سؤال`; catQSel.appendChild(opt);
        }
    }
}

async function loadData() {
    if (!user) return;
    try {
        const quizDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'quizData', 'main_state');
        const docSnap = await getDoc(quizDocRef);
        if (docSnap.exists()) { Object.assign(gradesData, docSnap.data()); } 
        else { createDefaultData(); }
    } catch (err) { loadLocalData(); }
    refreshView(); renderGradeTabs();
}

async function saveToCloud() {
    if (!user) return;
    try {
        const quizDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'quizData', 'main_state');
        await setDoc(quizDocRef, gradesData); showToast("✅ تم الحفظ بنجاح!");
    } catch (err) { showToast("❌ خطأ في الحفظ!"); }
}

function createDefaultData() {
    for (let g = 5; g <= 10; g++) {
        gradesData[g] = {
            activeBankIndex: 0,
            banks: [{
                name: "بنك الأسئلة الموحد",
                questions: Array.from({length: 120}, (_, i) => ({ id: i + 1, text: "", options: ["", "", "", ""], correct: 0 })),
                openedBoxes: []
            }],
            config: {
                totalQuestions: 120, 
                catCounts: [20, 20, 20, 20, 20, 20],
                timerDuration: 30, teamCount: 3, qPerTeam: 5,
                teams: [
                    { id: 0, name: `فريق أ`, score: 0, answered: 0 },
                    { id: 1, name: `فريق ب`, score: 0, answered: 0 },
                    { id: 2, name: `فريق ج`, score: 0, answered: 0 }
                ],
                activeTeamId: 0, isTieBreaker: false, tieRoundResults: []
            }
        };
    }
}

function loadLocalData() {
    const saved = localStorage.getItem('ramadan_quiz_ultimate_v1');
    if (saved) Object.assign(gradesData, JSON.parse(saved)); else createDefaultData();
}

function saveToStorage() {
    localStorage.setItem('ramadan_quiz_ultimate_v1', JSON.stringify(gradesData));
    if (user) saveToCloud();
}

function getActiveBank() { 
    if (!gradesData[currentGrade]) return null;
    return gradesData[currentGrade].banks[gradesData[currentGrade].activeBankIndex]; 
}

function getEligibleTeams() {
    const data = gradesData[currentGrade].config;
    if (data.isTieBreaker) return data.teams;
    const maxScore = Math.max(...data.teams.map(t => t.score));
    return data.teams.filter(team => (team.score + Math.max(0, data.qPerTeam - team.answered) * 10) >= maxScore);
}

function renderGradeTabs() {
    const container = document.getElementById('grade-switcher');
    if (!container) return;
    container.innerHTML = '';
    [5, 6, 7, 8, 9, 10].forEach(g => {
        const tab = document.createElement('div'); tab.id = `tab-${g}`; tab.onclick = () => window.switchGrade(g);
        tab.className = `grade-tab ${g === currentGrade ? 'active' : ''} p-3 md:p-4 rounded-2xl flex flex-col items-center min-w-[70px] md:min-w-[90px] shadow-xl`;
        tab.innerHTML = `<span class="text-2xl md:text-4xl">${gradeIcons[g]}</span><span class="text-[10px] md:text-sm mt-2 font-black text-white">صف ${g}</span>`;
        container.appendChild(tab);
    });
}

window.gradesData = gradesData;
window.currentGrade = currentGrade;
window.getActiveBank = getActiveBank;

window.switchGrade = (gradeNum) => {
    currentGrade = gradeNum; window.currentGrade = gradeNum;
    currentCategory = null;
    renderGradeTabs();
    const title = document.getElementById('current-grade-title');
    const icon = document.getElementById('grade-icon-main');
    if (title) title.innerText = `مسابقة الصف ${gradeNames[gradeNum]}`;
    if (icon) icon.innerText = gradeIcons[gradeNum];
    refreshView();
}

window.updateTeamName = (idx, val) => { gradesData[currentGrade].config.teams[idx].name = val; }
window.updateQuestionText = (idx, val) => { getActiveBank().questions[idx].text = val; }
window.updateOptionText = (qIdx, optIdx, val) => { getActiveBank().questions[qIdx].options[optIdx] = val; }
window.updateCorrectOption = (qIdx, optIdx) => { getActiveBank().questions[qIdx].correct = optIdx; }

window.deleteSpecificQuestion = (idx) => {
    const bank = getActiveBank();
    if (!bank) return;
    bank.questions[idx].text = "";
    bank.questions[idx].options = ["", "", "", ""];
    bank.questions[idx].correct = 0;
    window.updateAdminPanel();
    showToast("🗑️ تم مسح بيانات السؤال!");
};

window.resetSessionUI = () => { currentCategory = null; refreshView(); }

window.resetSession = async () => {
    const data = gradesData[currentGrade];
    const bank = getActiveBank();
    clearInterval(timerInterval);
    data.config.teams.forEach(team => { team.score = 0; team.answered = 0; });
    data.config.activeTeamId = 0;
    data.config.isTieBreaker = false;
    data.config.tieRoundResults = [];
    bank.openedBoxes = [];
    currentCategory = null;
    document.getElementById('winner-modal')?.classList.add('hidden');
    document.getElementById('question-modal')?.classList.add('hidden');
    saveToStorage();
    refreshView();
    showToast("🏁 بدأت دورة جديدة!");
};

window.handleIndividualCatCountChange = (val) => {
    const data = gradesData[currentGrade].config;
    const catIdx = parseInt(document.getElementById('admin-category-select').value);
    if (!data.catCounts) data.catCounts = [20, 20, 20, 20, 20, 20];
    data.catCounts[catIdx] = parseInt(val);
    window.updateAdminPanel();
}

function refreshView() {
    const data = gradesData[currentGrade]; if (!data) return;
    const tie = document.getElementById('tie-breaker-indicator');
    if (tie) tie.classList.toggle('hidden', !data.config.isTieBreaker);
    renderTeams(); renderBoxes(); window.updateAdminPanel();
}

function renderTeams() {
    const data = gradesData[currentGrade].config;
    const board = document.getElementById('teams-board');
    const selector = document.getElementById('active-team-selector');
    if (!board || !selector) return;
    board.innerHTML = ''; selector.innerHTML = '';
    const eligibleIds = getEligibleTeams().map(t => t.id);

    data.teams.forEach(team => {
        const isActive = team.id === data.activeTeamId;
        const isEligible = eligibleIds.includes(team.id);
        const card = document.createElement('div');
        card.className = `p-4 rounded-2xl border-4 transition-all flex flex-col items-center team-card shadow-xl ${isActive ? 'team-active scale-105' : 'border-sky-300'} ${!isEligible ? 'team-excluded' : ''}`;
        card.innerHTML = `<span class="font-black mb-1 text-sm ${isActive ? 'text-black' : 'text-sky-100'}">نقاط ${team.name}</span>
            <span class="text-3xl md:text-5xl font-black ${isActive ? 'text-white' : 'text-fbbf24'}">${team.score}</span>
            <span class="mt-2 text-xs md:text-sm font-black ${isActive ? 'text-black' : 'text-white'}">${team.name}</span>
            <div class="mt-2 px-2 py-0.5 rounded-full bg-sky-900 text-[8px] font-black text-white border border-fbbf24">
                ${!isEligible ? '❌ مستبعد' : (data.isTieBreaker ? 'جولة الحسم ⚡' : `الأسئلة: ${team.answered}/${data.qPerTeam === 999 ? '∞' : data.qPerTeam}`)}
            </div>`;
        board.appendChild(card);
        if (isEligible) {
            const opt = document.createElement('option'); opt.value = team.id; opt.innerText = team.name; opt.selected = isActive;
            selector.appendChild(opt);
        }
    });
}

function renderBoxes() {
    const container = document.getElementById('boxes-container');
    const bank = getActiveBank();
    const config = gradesData[currentGrade].config;
    if (!container) return;
    container.innerHTML = '';

    if (currentCategory === null) {
        container.className = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 w-full";
        categories.forEach((catName, index) => {
            const box = document.createElement('div');
            box.className = "category-box shadow-2xl box-card";
            box.innerText = catName;
            box.onclick = () => { currentCategory = index; refreshView(); };
            container.appendChild(box);
        });
    } else {
        container.className = "grid grid-cols-4 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 gap-3 w-full";
        const backBtn = document.createElement('div');
        backBtn.className = "box-card cursor-pointer rounded-xl p-3 flex items-center justify-center bg-sky-800 border-sky-200 text-white font-black col-span-2 sm:col-span-1";
        backBtn.innerHTML = "🔙 عودة";
        backBtn.onclick = () => { currentCategory = null; refreshView(); };
        container.appendChild(backBtn);
        const startIdx = currentCategory * 20;
        const catCounts = config.catCounts || [20, 20, 20, 20, 20, 20];
        const qLimit = catCounts[currentCategory];
        for (let i = startIdx; i < startIdx + qLimit; i++) {
            const q = bank.questions[i]; if (!q) break;
            const box = document.createElement('div');
            box.className = `box-card cursor-pointer rounded-xl p-3 flex items-center justify-center shadow-xl ${bank.openedBoxes.includes(q.id) ? 'box-opened' : ''}`;
            box.onclick = () => window.openQuestion(q.id);
            box.innerHTML = `<span class="text-2xl font-black text-white">${(i - startIdx) + 1}</span>`;
            container.appendChild(box);
        }
    }
}

window.openQuestion = (id) => {
    const data = gradesData[currentGrade];
    const activeTeam = data.config.teams.find(t => t.id === data.config.activeTeamId);
    if (!data.config.isTieBreaker && activeTeam.answered >= data.config.qPerTeam) return;
    const q = getActiveBank().questions.find(item => item.id === id);
    const teamTurn = document.getElementById('modal-team-turn');
    const qTitle = document.getElementById('modal-question-title');
    const cont = document.getElementById('options-container');
    const feedback = document.getElementById('feedback');
    if (teamTurn) teamTurn.innerText = `دور: ${activeTeam.name}`;
    if (qTitle) qTitle.innerText = q.text || `سؤال في محور ${categories[currentCategory]}`;
    if (feedback) feedback.classList.add('hidden');
    if (cont) {
        cont.innerHTML = '';
        q.options.forEach((opt, idx) => {
            const btn = document.createElement('button');
            // CSS: Updated class to 'option-button' for consistent sizing
            btn.className = "option-button w-full rounded-2xl border-4 border-sky-300 text-right font-black transition bg-sky-900 text-white hover:bg-fbbf24 hover:text-black shadow-xl";
            btn.innerText = opt || `خيار ${idx + 1}`;
            btn.onclick = () => window.checkAnswer(id, idx, btn);
            cont.appendChild(btn);
        });
    }
    document.getElementById('question-modal')?.classList.remove('hidden');
    startTimer(id);
}

function startTimer(qId) {
    clearInterval(timerInterval);
    timeLeft = gradesData[currentGrade].config.timerDuration;
    const bar = document.getElementById('timer-bar');
    const txt = document.getElementById('modal-timer-text');
    const glow = document.getElementById('timer-glow');
    const tick = () => {
        const perc = (timeLeft / gradesData[currentGrade].config.timerDuration) * 100;
        if (bar) { bar.style.width = perc + "%"; bar.className = `h-full ${timeLeft <= 10 ? 'bg-red-600' : 'bg-fbbf24'} w-full transition-all duration-1000`; }
        if (txt) { txt.innerText = `00:${timeLeft.toString().padStart(2, '0')}`; if (timeLeft <= 10) txt.classList.add('timer-warning'); else txt.classList.remove('timer-warning'); }
        if (glow) glow.style.opacity = timeLeft <= 10 ? "1" : "0";
        if (timeLeft <= 0) { clearInterval(timerInterval); playSound('wrong'); handleTimeOut(qId); }
        timeLeft--;
    };
    tick(); timerInterval = setInterval(tick, 1000);
}

function handleTimeOut(qId) {
    const feedback = document.getElementById('feedback');
    document.querySelectorAll('#options-container button').forEach(b => b.disabled = true);
    if (feedback) {
        feedback.innerText = "⌛ انتهى الوقت!";
        feedback.className = "mt-6 text-2xl font-black text-red-500 bg-sky-950 p-6 rounded-[2rem] block border-4 border-red-500 shadow-2xl";
    }
    getActiveBank().openedBoxes.push(qId);
    const team = gradesData[currentGrade].config.teams.find(t => t.id === gradesData[currentGrade].config.activeTeamId);
    team.answered++;
    if (gradesData[currentGrade].config.isTieBreaker) gradesData[currentGrade].config.tieRoundResults.push({teamId: team.id, correct: false});
    saveToStorage(); renderTeams();
    setTimeout(() => { finishInteraction(); }, 4000);
}

window.checkAnswer = (qId, selectedIdx, btn) => {
    clearInterval(timerInterval);
    const data = gradesData[currentGrade];
    const bank = getActiveBank();
    const q = bank.questions.find(item => item.id === qId);
    const feedback = document.getElementById('feedback');
    const buttons = document.querySelectorAll('#options-container button');
    buttons.forEach(b => b.disabled = true);
    const team = data.config.teams.find(t => t.id === data.config.activeTeamId);
    team.answered++;
    let isCorrect = (selectedIdx === q.correct);
    if (isCorrect) {
        playSound('correct');
        btn.className = "option-button w-full rounded-2xl border-8 border-green-400 text-right font-black bg-green-500 text-white scale-105 shadow-2xl";
        if (feedback) { feedback.innerText = "✨ إجابة صحيحة!"; feedback.className = "mt-6 text-2xl font-black text-green-400 bg-sky-950 p-6 rounded-[2rem] block border-8 border-green-500 shadow-2xl"; }
        team.score += 10;
    } else {
        playSound('wrong');
        btn.className = "option-button w-full rounded-2xl border-8 border-red-500 text-right font-black bg-red-600 text-white shadow-2xl";
        if (buttons[q.correct]) buttons[q.correct].className = "option-button w-full rounded-2xl border-8 border-green-400 text-right font-black bg-green-500 text-white scale-105 shadow-2xl";
        if (feedback) { feedback.innerText = "❌ إجابة خاطئة!"; feedback.className = "mt-6 text-2xl font-black text-red-700 bg-sky-950 p-6 rounded-[2rem] block border-8 border-red-100 shadow-2xl"; }
    }
    if (data.config.isTieBreaker) data.config.tieRoundResults.push({teamId: team.id, correct: isCorrect});
    bank.openedBoxes.push(qId);
    renderTeams(); saveToStorage();
    setTimeout(() => { finishInteraction(); }, 4000);
}

function finishInteraction() {
    const data = gradesData[currentGrade];
    const eligible = getEligibleTeams();
    if (data.config.isTieBreaker && data.config.tieRoundResults.length === data.config.teams.length) {
        const winners = data.config.tieRoundResults.filter(r => r.correct);
        if (winners.length === 1) { data.config.teams = data.config.teams.filter(t => t.id === winners[0].teamId); window.endCompetition(); return; }
        else if (winners.length > 1) { data.config.teams = data.config.teams.filter(t => winners.some(w => w.teamId === t.id)); data.config.tieRoundResults = []; }
        else { data.config.tieRoundResults = []; }
    }
    const qLimit = data.config.qPerTeam;
    const allFinished = data.config.teams.every(t => t.answered >= qLimit || !eligible.map(e => e.id).includes(t.id));
    if (allFinished && !data.config.isTieBreaker) {
        const max = Math.max(...data.config.teams.map(t => t.score));
        const top = data.config.teams.filter(t => t.score === max);
        if (top.length > 1) {
            data.config.isTieBreaker = true; data.config.teams = top; data.config.activeTeamId = top[0].id;
            data.config.tieRoundResults = []; refreshView(); showToast("⚡ بدأت جولة الحسم تلقائياً!");
            closeModal(); renderBoxes(); return;
        } else { window.endCompetition(); return; }
    }
    if (eligible.length === 1 && !data.config.isTieBreaker) { window.endCompetition(); } 
    else { window.rotateTeam(); closeModal(); renderBoxes(); }
}

window.rotateTeam = () => {
    const data = gradesData[currentGrade].config;
    const eligibleTeams = getEligibleTeams();
    if (eligibleTeams.length <= 1) return;
    let currIdx = data.teams.findIndex(t => t.id === data.activeTeamId);
    for (let i = 1; i <= data.teams.length; i++) {
        let nextIdx = (currIdx + i) % data.teams.length;
        if (eligibleTeams.some(et => et.id === data.teams[nextIdx].id)) {
            data.activeTeamId = data.teams[nextIdx].id; break;
        }
    }
    renderTeams(); saveToStorage();
}

function closeModal() {
    clearInterval(timerInterval);
    document.getElementById('question-modal')?.classList.add('hidden');
    const txt = document.getElementById('modal-timer-text');
    if (txt) txt.classList.remove('timer-warning');
}

window.endCompetition = () => {
    const data = gradesData[currentGrade];
    const max = Math.max(...data.config.teams.map(t => t.score));
    const top = data.config.teams.filter(t => t.score === max);
    if (top.length > 1 && !data.config.isTieBreaker) {
        data.config.isTieBreaker = true; data.config.teams = top; data.config.activeTeamId = top[0].id;
        refreshView(); return;
    }
    let win = data.config.teams.reduce((prev, current) => (prev.score > current.score) ? prev : current);
    const wName = document.getElementById('winner-name');
    const wScore = document.getElementById('winner-score');
    if (wName) wName.innerText = win.name;
    if (wScore) wScore.innerText = `بمجموع ${win.score} نقطة`;
    document.getElementById('winner-modal')?.classList.remove('hidden');
}

window.toggleAdmin = () => { const p = document.getElementById('admin-panel'); if (p) { p.classList.toggle('hidden'); if(!p.classList.contains('hidden')) window.updateAdminPanel(); } }

window.addNewBank = () => {
    const name = prompt("اسم بنك الأسئلة:"); if (!name) return;
    gradesData[currentGrade].banks.push({ name: name, questions: Array.from({length: 120}, (_, i) => ({ id: i + 1, text: "", options: ["", "", "", ""], correct: 0 })), openedBoxes: [] });
    saveToStorage(); window.updateAdminPanel();
}

window.selectBank = (idx) => { gradesData[currentGrade].activeBankIndex = idx; saveToStorage(); refreshView(); }

window.exportCurrentBank = () => {
    const bank = getActiveBank();
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(bank));
    const dl = document.createElement('a'); dl.setAttribute("href", dataStr); dl.setAttribute("download", `${bank.name}.json`); dl.click();
}

window.saveToCloud = saveToCloud;

window.handleTeamCountChange = (val) => {
    const count = parseInt(val); const data = gradesData[currentGrade].config; const newTeams = [];
    for (let i = 0; i < count; i++) { newTeams.push({ id: i, name: data.teams[i] ? data.teams[i].name : `فريق ${i+1}`, score: 0, answered: 0 }); }
    data.teams = newTeams; data.teamCount = count; window.updateAdminPanel();
}

window.saveAllSettings = () => {
    const data = gradesData[currentGrade];
    const tSel = document.getElementById('admin-timer-select');
    const qSel = document.getElementById('admin-q-limit');
    if (tSel) data.config.timerDuration = parseInt(tSel.value);
    if (qSel) data.config.qPerTeam = parseInt(qSel.value);
    saveToStorage(); window.toggleAdmin(); refreshView();
}

window.updateAdminPanel = () => {
    const data = gradesData[currentGrade]; const bank = getActiveBank(); if(!data || !bank) return;
    const gradeLabel = document.getElementById('admin-grade-label');
    const tSel = document.getElementById('admin-timer-select');
    const tcSel = document.getElementById('admin-teams-count');
    const qlSel = document.getElementById('admin-q-limit');
    const tcont = document.getElementById('team-names-inputs');
    const cSel = document.getElementById('admin-category-select');
    const cqSel = document.getElementById('admin-cat-q-count');
    const qList = document.getElementById('admin-questions-list');

    if (gradeLabel) gradeLabel.innerText = `صف ${gradeNames[currentGrade]}`;
    if (tSel) tSel.value = data.config.timerDuration;
    if (tcSel) tcSel.value = data.config.teamCount;
    if (qlSel) qlSel.value = data.config.qPerTeam || 5;

    const catIdx = parseInt(cSel?.value || 0);
    const currentCatCount = (data.config.catCounts && data.config.catCounts[catIdx]) ? data.config.catCounts[catIdx] : 20;
    if (cqSel) cqSel.value = currentCatCount;
    
    if (tcont) {
        tcont.innerHTML = '';
        data.config.teams.forEach((team, idx) => {
            const div = document.createElement('div'); div.innerHTML = `<label class="text-sm text-fbbf24 font-black">فريق ${idx+1}:</label>
                <input type="text" value="${team.name}" class="w-full vibrant-input p-2 rounded-xl mt-1 outline-none font-bold" onchange="window.updateTeamName(${idx}, this.value)">`;
            tcont.appendChild(div);
        });
    }

    if (qList && cSel) {
        qList.innerHTML = '';
        const start = catIdx * 20;
        for(let i = start; i < start + currentCatCount; i++) {
            const q = bank.questions[i]; if (!q) break;
            const qDiv = document.createElement('div'); qDiv.className = "bg-sky-950/40 p-5 rounded-[2rem] border-2 border-sky-300 shadow-xl text-white relative";
            const delBtn = document.createElement('button');
            delBtn.className = "absolute top-3 left-3 bg-red-600 hover:bg-red-700 text-white p-2 rounded-xl transition shadow-lg flex items-center gap-2 text-xs font-black";
            delBtn.innerHTML = "🗑️ مسح";
            delBtn.onclick = () => window.deleteSpecificQuestion(i);
            qDiv.appendChild(delBtn);

            qDiv.innerHTML += `<div class="mb-3"><label class="block text-fbbf24 font-black mb-1.5 text-lg underline">سؤال المحور رقم ${(i-start)+1}:</label>
                <input type="text" value="${q.text}" class="w-full vibrant-input p-3 rounded-xl outline-none font-bold" onchange="window.updateQuestionText(${i}, this.value)"></div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    ${q.options.map((opt, oIdx) => `
                        <div class="flex items-center gap-2 bg-sky-900/60 p-2 rounded-xl border border-sky-300">
                            <input type="radio" name="correct_${i}" ${q.correct === oIdx ? 'checked' : ''} onchange="window.updateCorrectOption(${i}, ${oIdx})" class="w-5 h-5 accent-fbbf24">
                            <input type="text" value="${opt}" class="w-full bg-transparent border-none font-black text-white outline-none text-sm" onchange="window.updateOptionText(${i}, ${oIdx}, this.value)">
                        </div>`).join('')}
                </div>`;
            qList.appendChild(qDiv);
        }
    }
}

window.changeActiveTeam = () => { 
    const sel = document.getElementById('active-team-selector');
    if (sel) { gradesData[currentGrade].config.activeTeamId = parseInt(sel.value); renderTeams(); saveToStorage(); }
}
function showToast(msg) {
    const t = document.createElement('div'); t.className = "fixed bottom-10 left-1/2 -translate-x-1/2 bg-sky-900 text-white px-10 py-5 rounded-2xl font-black text-2xl shadow-2xl border-4 border-fbbf24 z-[100]";
    t.innerText = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3000);
}
window.onload = initializeFirebase;