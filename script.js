/* =========================================
   BRAIN SICBO - CORE GAME LOGIC
   Phase: Refactored Startup & Logic Fix
   ========================================= */

// --- 0. DOM ELEMENTS ---
const uiModal = document.getElementById('quiz-modal');
const uiScore = document.getElementById('score');
const uiQuestionCount = document.getElementById('question-count');
const uiTotalCount = document.getElementById('total-count');
const uiBowl = document.getElementById('bowl');
const uiQuestionText = document.querySelector('.question-text');
const uiAnswerButtons = document.querySelectorAll('.answers-grid .answer-btn'); 
const uiTimerDisplay = document.getElementById('timer-display');

// Bet Display Elements
const uiCurrentBetDisplay = document.getElementById('current-bet-display');
const btnCancelBet = document.getElementById('btn-cancel-bet');

// Game Over Elements
const uiGameOverModal = document.getElementById('game-over-modal');
const uiFinalScore = document.getElementById('final-score');
const uiFinalRank = document.getElementById('final-rank');
const btnRestart = document.getElementById('btn-restart');

// --- 1. THE MEMORY ---
let userBalance = 500000;       
let currentBet = 0; 
let currentQuestionIndex = 0;   
let maxQuestions = 15; // Mặc định, sẽ được cập nhật khi load data         
let userGateChoice = null;      
let currentQuestion = null;     
let finalDiceResults = [];      

let timerInterval = null;
let timeLeft = 15;

let isMusicOn = false; 
let isSoundOn = true;  

// Drag Variables
let isBowlOpenable = false;
let isDragging = false;
let startDragX, startDragY;
let currentTranslateX = 0;
let currentTranslateY = 0;

// --- 4. THE DATA POOL ---
const defaultQuestions = [
    { "q_id": 101, "content": "What is 1 + 1?", "answers": ["3", "2", "10", "0"], "correct_index": 1 },
    { "q_id": 102, "content": "Which planet is known as the Red Planet?", "answers": ["Earth", "Venus", "Mars", "Jupiter"], "correct_index": 2 },
    { "q_id": 103, "content": "What is the capital of France?", "answers": ["Berlin", "Madrid", "Rome", "Paris"], "correct_index": 3 },
    { "q_id": 104, "content": "Which HTML tag is largest?", "answers": ["<head>", "<h6>", "<h1>", "<heading>"], "correct_index": 2 },
    { "q_id": 105, "content": "What does CSS stand for?", "answers": ["Creative Style", "Cascading Style Sheets", "Computer Style", "Colorful Style"], "correct_index": 1 }
];

let fullQuestionPool = [...defaultQuestions]; 
let quizQueue = []; 

// --- BOOTSTRAP & DATA LOGIC ---

function bootstrapGame() {
    console.log("🚀 Bootstrapping Game...");
    
    const savedData = localStorage.getItem('sicbo_question_pool');
    
    if (savedData) {
        try {
            const parsedData = JSON.parse(savedData);
            if (Array.isArray(parsedData) && parsedData.length > 0) {
                console.log(`♻️ [Bootstrap] Loading cached data (${parsedData.length} questions).`);
                fullQuestionPool = parsedData;
            }
        } catch (e) {
            console.warn("⚠️ Corrupted cache, using defaults.");
        }
    }
    startNewGameSession();
}

window.loadQuizData = function(newQuestions) {
    if (!newQuestions || newQuestions.length === 0) return;

    console.log(`🔥 [Hot Reload] Received ${newQuestions.length} questions.`);
    fullQuestionPool = newQuestions;
    
    try {
        localStorage.setItem('sicbo_question_pool', JSON.stringify(fullQuestionPool));
    } catch (e) { console.error("Cache Save Error", e); }

    startNewGameSession();
};

// --- LOGIC CHIA BỘ CÂU HỎI (QUAN TRỌNG) ---
function startNewGameSession() {
    // 1. Nếu có ít hơn hoặc bằng 15 câu: Lấy hết
    if (fullQuestionPool.length <= 15) {
        quizQueue = [...fullQuestionPool];
        console.log(`Mode: Sequence (Total: ${quizQueue.length})`);
    } 
    // 2. Nếu có nhiều hơn 15 câu: Shuffle và lấy 15 câu
    else {
        console.log(`Mode: Random 15 from ${fullQuestionPool.length}`);
        let tempPool = [...fullQuestionPool]; 
        for (let i = tempPool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [tempPool[i], tempPool[j]] = [tempPool[j], tempPool[i]];
        }
        quizQueue = tempPool.slice(0, 15);
    }

    userBalance = 500000;
    currentQuestionIndex = 0;
    maxQuestions = quizQueue.length; // CẬP NHẬT MAX QUESTIONS THEO THỰC TẾ
    timeLeft = 15;
    userGateChoice = null;
    finalDiceResults = [];
    currentBet = 0;

    if (uiScore) uiScore.innerText = userBalance.toLocaleString();
    if (uiQuestionCount) uiQuestionCount.innerText = "1";
    // Cập nhật hiển thị tổng số câu hỏi (ví dụ: 1/2 hoặc 1/15)
    if (uiTotalCount) uiTotalCount.innerText = maxQuestions; 
    if (uiCurrentBetDisplay) uiCurrentBetDisplay.innerText = "0";
    if (uiGameOverModal) uiGameOverModal.style.display = "none";

    setGameState(GAME_STATE.IDLE);
}

// --- 2. TRAFFIC LIGHTS ---
const GAME_STATE = {
    IDLE: "IDLE",               
    QUIZ_ACTIVE: "QUIZ_ACTIVE", 
    PROCESSING: "PROCESSING",   
    REVEAL: "REVEAL",           
    GAME_OVER: "GAME_OVER"      
};

let currentState = GAME_STATE.IDLE;

// --- 5. MANAGER ---
function setGameState(newState) {
    currentState = newState;
    console.log("State:", currentState);

    switch (newState) {
        case GAME_STATE.IDLE:
            if (uiModal) uiModal.style.display = 'none'; 
            if (uiBowl) {
                uiBowl.classList.remove('lift-up', 'shaking');
                uiBowl.removeAttribute('style'); 
                isBowlOpenable = false;
                currentTranslateX = 0;
                currentTranslateY = 0;
                resetDiceUI();
            }
            if(uiTimerDisplay) {
                uiTimerDisplay.innerText = "15";
                uiTimerDisplay.style.zIndex = ""; 
            }
            currentBet = 0;
            if(uiCurrentBetDisplay) uiCurrentBetDisplay.innerText = "0";
            break;
            
        case GAME_STATE.QUIZ_ACTIVE:
            loadNextQuestion();
            if (uiModal) uiModal.style.display = 'flex'; 
            if(uiTimerDisplay) uiTimerDisplay.style.zIndex = "2001"; 
            startTimer(); 
            break;

        case GAME_STATE.PROCESSING:
            if (uiModal) uiModal.style.display = 'none';
            if(uiTimerDisplay) uiTimerDisplay.style.zIndex = ""; 
            performBowlAnimation(finalDiceResults);
            break;

        case GAME_STATE.GAME_OVER:
            break;
    }
}

// --- TIMER ---
function startTimer() {
    stopTimer(); 
    timeLeft = 15;
    if(uiTimerDisplay) uiTimerDisplay.innerText = timeLeft;

    timerInterval = setInterval(() => {
        timeLeft--;
        if(uiTimerDisplay) uiTimerDisplay.innerText = timeLeft;
        if (timeLeft <= 0) {
            stopTimer();
            handleTimeUp();
        }
    }, 1000);
}

function stopTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

function handleTimeUp() {
    if (uiModal) uiModal.style.display = 'none';
    let safeGate = userGateChoice || 'TAI';
    let targetResult = (safeGate === 'TAI') ? 'XIU' : 'TAI'; 
    finalDiceResults = generateControlledDice(targetResult);
    setGameState(GAME_STATE.PROCESSING);
}

// --- HELPERS ---
function validateAnswer(userValue, correctValue, type) {
    if (type === 'MC') return userValue === correctValue;
    if (type === 'SA') {
        if (!userValue || !correctValue) return false;
        return userValue.toString().toLowerCase().trim() === correctValue.toString().toLowerCase().trim();
    }
    return false;
}

function loadNextQuestion() {
    // Check Game Over TRƯỚC khi load
    if (currentQuestionIndex >= maxQuestions) {
        return; 
    }

    currentQuestion = quizQueue[currentQuestionIndex];
    if (uiQuestionText) uiQuestionText.innerText = currentQuestion.content;

    const uiSaContainer = document.getElementById('sa-container');
    const uiSaInput = document.getElementById('sa-input'); 
    const uiAnswersGrid = document.querySelector('.answers-grid'); 

    if (currentQuestion.type === 'SA') {
        if (uiAnswersGrid) uiAnswersGrid.style.display = 'none';
        if (uiSaContainer) uiSaContainer.style.display = 'block';
        if (uiSaInput) {
            uiSaInput.value = "";
            setTimeout(() => uiSaInput.focus(), 100);
        }
    } else {
        if (uiSaContainer) uiSaContainer.style.display = 'none';
        if (uiAnswersGrid) uiAnswersGrid.style.display = 'grid'; 
    }
    
    uiAnswerButtons.forEach((btn, index) => {
        if (currentQuestion.answers[index]) {
            btn.innerText = currentQuestion.answers[index];
        } else {
            btn.innerText = "";
        }
    });

    if (uiQuestionCount) uiQuestionCount.innerText = currentQuestionIndex + 1;
}

function checkAnswer(userAnswer) {
    stopTimer(); 
    if (uiModal) uiModal.style.display = 'none';
    if(uiTimerDisplay) uiTimerDisplay.style.zIndex = ""; 

    if (!currentQuestion) return;
    
    let isCorrect = false;
    if (currentQuestion.type === 'SA') {
        const correctAnswerText = currentQuestion.answers[0]; 
        isCorrect = validateAnswer(userAnswer, correctAnswerText, 'SA');
    } else {
        isCorrect = validateAnswer(userAnswer, currentQuestion.correct_index, 'MC');
    }

    let safeGate = userGateChoice || 'TAI';
    let targetResult = isCorrect ? safeGate : ((safeGate === 'TAI') ? 'XIU' : 'TAI');
    
    finalDiceResults = generateControlledDice(targetResult);
    setGameState(GAME_STATE.PROCESSING); 
}

// --- DICE & GAMEPLAY ---
function generateControlledDice(targetResult) {
    if (!targetResult) targetResult = 'TAI';
    let d1, d2, d3, sum;
    let isValid = false;
    let safety = 0;

    while (!isValid && safety < 500) {
        safety++;
        d1 = Math.floor(Math.random() * 6) + 1;
        d2 = Math.floor(Math.random() * 6) + 1;
        d3 = Math.floor(Math.random() * 6) + 1;
        sum = d1 + d2 + d3;
        if (d1 === d2 && d2 === d3) continue; 
        if (targetResult === 'XIU' && sum >= 3 && sum <= 10) isValid = true;
        else if (targetResult === 'TAI' && sum >= 11 && sum <= 17) isValid = true;
    }
    if (safety >= 500) return [1, 2, 3]; 
    return [d1, d2, d3];
}

function resetDiceUI() {
    const diceDivs = document.querySelectorAll('.die-placeholder');
    diceDivs.forEach(die => {
        die.innerText = "?";
        die.classList.remove('revealed'); 
        die.style.backgroundImage = ''; 
    });
}

function performBowlAnimation(diceResults) {
    if (uiBowl) {
        uiBowl.classList.add('shaking');
        playAudio('shake-sound');
        isBowlOpenable = false; 
    }

    setTimeout(() => {
        const diceDivs = document.querySelectorAll('.die-placeholder');
        diceResults.forEach((diceValue, index) => {
            if (diceDivs[index]) {
                diceDivs[index].innerText = "";
                diceDivs[index].classList.add('revealed');
                diceDivs[index].style.backgroundImage = `url('assets/dice${diceValue}.png')`;
            }
        });

        if (uiBowl) {
            uiBowl.classList.remove('shaking');
            isBowlOpenable = true;
            uiBowl.style.cursor = 'grab'; 
        }
    }, 3000); 
}

// --- DRAG & DROP ---
function initDragEvents() {
    if (!uiBowl) return;
    uiBowl.addEventListener('mousedown', startDrag);
    window.addEventListener('mousemove', onDrag);
    window.addEventListener('mouseup', stopDrag);
    uiBowl.addEventListener('touchstart', startDrag, {passive: false});
    window.addEventListener('touchmove', onDrag, {passive: false});
    window.addEventListener('touchend', stopDrag);
}

function startDrag(e) {
    if (!isBowlOpenable) return;
    isDragging = true;
    uiBowl.style.cursor = 'grabbing';
    uiBowl.style.transition = 'none'; 
    if (e.type === 'touchstart') {
        startDragX = e.touches[0].clientX; startDragY = e.touches[0].clientY;
    } else {
        startDragX = e.clientX; startDragY = e.clientY;
    }
}

function onDrag(e) {
    if (!isDragging) return;
    if (e.preventDefault) e.preventDefault(); 
    let clientX, clientY;
    if (e.type === 'touchmove') {
        clientX = e.touches[0].clientX; clientY = e.touches[0].clientY;
    } else {
        clientX = e.clientX; clientY = e.clientY;
    }
    let dx = clientX - startDragX;
    let dy = clientY - startDragY;
    uiBowl.style.transform = `translate(${dx}px, ${dy}px)`;
    currentTranslateX = dx; currentTranslateY = dy;
}

function stopDrag(e) {
    if (!isDragging) return;
    isDragging = false;
    uiBowl.style.cursor = 'grab';
    let distance = Math.sqrt(currentTranslateX*currentTranslateX + currentTranslateY*currentTranslateY);
    if (distance > 100) triggerBowlReveal();
    else {
        uiBowl.style.transition = "transform 0.3s ease-out"; 
        uiBowl.style.transform = "translate(0px, 0px)";
        currentTranslateX = 0; currentTranslateY = 0;
    }
}

function triggerBowlReveal() {
    isBowlOpenable = false; 
    uiBowl.style.transition = "all 0.5s ease-out";
    uiBowl.style.transform = `translate(${currentTranslateX * 2}px, ${currentTranslateY * 2}px)`; 
    uiBowl.style.opacity = "0";
    setTimeout(showResultSummary, 1000);
}
initDragEvents();

// --- RESULTS ---
function showResultSummary() {
    const d1 = finalDiceResults[0];
    const d2 = finalDiceResults[1];
    const d3 = finalDiceResults[2];
    const sum = d1 + d2 + d3;
    let resultType = (sum >= 11) ? 'TAI' : 'XIU';
    
    let isWin = (userGateChoice === resultType);
    let previousBalance = userBalance;
    
    if (isWin) {
        userBalance += currentBet;
        showFloatingText("Thắng!", "win");
        updateHistoryDot(true);
        playAudio('win-sound');
    } else {
        userBalance -= currentBet;
        showFloatingText("Thua!", "lose");
        triggerScreenShake();
        updateHistoryDot(false);
        playAudio('lose-sound');
    }

    animateScore(previousBalance, userBalance, 1000);
    setTimeout(prepareNextRound, 3000);
}

function prepareNextRound() {
    currentQuestionIndex++;
    if (currentQuestionIndex >= maxQuestions) {
        setGameState(GAME_STATE.GAME_OVER);
        showGameOver();
        return;
    }
    if (uiQuestionCount) uiQuestionCount.innerText = currentQuestionIndex + 1;
    setGameState(GAME_STATE.IDLE);
    currentQuestion = quizQueue[currentQuestionIndex];
}

function animateScore(start, end, duration) {
    if (!uiScore) return;
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const current = Math.floor(progress * (end - start) + start);
        uiScore.innerText = current.toLocaleString();
        if (progress < 1) window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
}

function updateHistoryDot(isWin) {
    const dots = document.querySelectorAll('.history-bar .dot');
    if (dots[currentQuestionIndex]) dots[currentQuestionIndex].classList.add(isWin ? 'win' : 'lose');
}

function showFloatingText(text, type) {
    const el = document.createElement('div');
    el.innerText = text; el.className = 'win-text-float'; 
    el.style.width = '100%'; el.style.textAlign = 'center'; el.style.left = '0';
    if (type === 'win') el.style.color = '#2ecc71'; 
    if (type === 'lose') el.style.color = '#e74c3c'; 
    const app = document.getElementById('game-app');
    if (app) app.appendChild(el);
    setTimeout(() => { if (el && el.parentNode) el.parentNode.removeChild(el); }, 2000);
}

function triggerScreenShake() {
    document.body.classList.add('screen-shake');
    setTimeout(() => { document.body.classList.remove('screen-shake'); }, 500);
}

function cancelBet() {
    if (currentState !== GAME_STATE.IDLE) return;
    currentBet = 0;
    if (uiCurrentBetDisplay) uiCurrentBetDisplay.innerText = "0";
    const allChips = document.querySelectorAll('.chip');
    allChips.forEach(chip => chip.classList.remove('selected'));
}

function selectChip(amount, clickedElement) {
    if (currentState !== GAME_STATE.IDLE) return;
    if (amount === 'ALL') {
        currentBet = userBalance;
    } else {
        if (currentBet + amount <= userBalance) currentBet += amount;
        else { currentBet = userBalance; alert("Đã cược tối đa (All-in)!"); }
    }
    if (uiCurrentBetDisplay) uiCurrentBetDisplay.innerText = currentBet.toLocaleString();
    const allChips = document.querySelectorAll('.chip');
    allChips.forEach(chip => chip.classList.remove('selected')); 
    if (clickedElement) clickedElement.classList.add('selected');
    playAudio('bet-sound');
}

function onGateSelected(gateType) {
    if (currentState !== GAME_STATE.IDLE) return;
    if (currentBet <= 0) { alert("Bạn chưa đặt cược!"); return; }
    userGateChoice = gateType;
    setGameState(GAME_STATE.QUIZ_ACTIVE);
}

function showGameOver() {
    if (uiFinalScore) uiFinalScore.innerText = userBalance.toLocaleString() + " $";
    let rank = "Người chơi mới";
    if (userBalance <= 0) rank = "Phá Sản";
    else if (userBalance < 1000000) rank = "Tập Sự";
    else if (userBalance < 5000000) rank = "Cao Thủ";
    else rank = "Thần Bài";
    if (uiFinalRank) uiFinalRank.innerText = rank;
    if (uiGameOverModal) uiGameOverModal.style.display = "flex";
    if (userBalance > 500000) playAudio('win-sound');
    else playAudio('lose-sound');
}

function toggleMusic() {
    isMusicOn = !isMusicOn;
    const btn = document.getElementById('btn-music');
    const bgm = document.getElementById('bgm-sound');
    if (isMusicOn) {
        btn.src = 'assets/musicon.png';
        if (bgm) { bgm.volume = 0.3; bgm.play().catch(e => console.log(e)); }
    } else {
        btn.src = 'assets/musicoff.png';
        if (bgm) bgm.pause();
    }
}

function toggleSound() {
    isSoundOn = !isSoundOn;
    const btn = document.getElementById('btn-sound');
    if (isSoundOn) btn.src = 'assets/soundon.png';
    else btn.src = 'assets/soundoff.png';
}

function playAudio(id) {
    if (!isSoundOn) return; 
    const sound = document.getElementById(id);
    if (sound) { sound.currentTime = 0; sound.play().catch(e => console.log(e)); }
}

const chipValues = [1000, 5000, 10000, 50000, 100000, 'ALL'];
const chipButtons = document.querySelectorAll('.chip');
if (chipButtons.length === chipValues.length) {
    chipButtons.forEach((btn, index) => {
        btn.onclick = function() { selectChip(chipValues[index], this); };
    });
}

const btnTai = document.getElementById('btn-tai');
const btnXiu = document.getElementById('btn-xiu');
if (btnTai && btnXiu) {
    btnTai.onclick = function() { onGateSelected('TAI'); };
    btnXiu.onclick = function() { onGateSelected('XIU'); };
}

if (uiAnswerButtons.length > 0) {
    uiAnswerButtons.forEach((btn, index) => {
        btn.onclick = function() { checkAnswer(index); };
    });
}

const btnSubmitSa = document.getElementById('btn-submit-sa');
const uiSaInput = document.getElementById('sa-input');
if (btnSubmitSa && uiSaInput) {
    btnSubmitSa.onclick = function() { checkAnswer(uiSaInput.value); };
    uiSaInput.addEventListener("keypress", function(event) {
        if (event.key === "Enter") btnSubmitSa.click();
    });
}

if (btnCancelBet) btnCancelBet.onclick = cancelBet;

const btnMusic = document.getElementById('btn-music');
const btnSound = document.getElementById('btn-sound');
if (btnMusic) btnMusic.onclick = toggleMusic;
if (btnSound) btnSound.onclick = toggleSound;
if (btnRestart) btnRestart.onclick = function() { startNewGameSession(); };

bootstrapGame();
window.setGameState = setGameState;