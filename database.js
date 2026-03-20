/* =========================================
   DATABASE MODULE - CONFIG, UI, CORE LOGIC & ADAPTER
   Phase: 6 - Auto-Load on Boot (Persistence Logic)
   ========================================= */

// --- 0. CẤU HÌNH MẶC ĐỊNH ---
const TEACHER_CONFIG = {
    DEFAULT_URL: "" 
};

// --- HELPER: SECURITY ---
const Security = {
    encode(str) {
        try {
            return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        } catch (e) { return str; }
    },
    decode(str) {
        try {
            str = str.replace(/-/g, '+').replace(/_/g, '/');
            while (str.length % 4) str += '=';
            return atob(str);
        } catch (e) { return null; }
    }
};

// --- MODULE 1: GAME DATA ADAPTER ---
const GameDataAdapter = {
    normalizeSheetData(rows) {
        const normalizedQuestions = [];
        rows.forEach((row, index) => {
            const cells = row.c;
            if (!cells) return;

            const getVal = (i) => (cells[i] && cells[i].v !== null && cells[i].v !== undefined) ? cells[i].v.toString() : "";

            const rawType = getVal(1).trim(); 
            const qContent = getVal(2).trim();
            const correctAnswer = getVal(3).trim();
            
            if (qContent.toLowerCase().includes("nội dung") || !qContent || !correctAnswer) return;

            let type = (rawType.toLowerCase().includes('điền') || rawType.toLowerCase() === 'sa') ? 'SA' : 'MC';

            const finalObject = {
                "q_id": 1000 + index, 
                "content": qContent,
                "type": type,
                "answers": [],       
                "correct_index": 0   
            };

            if (type === 'SA') {
                finalObject.answers = [correctAnswer]; 
            } else {
                let answerPool = [correctAnswer];
                [4, 5, 6].forEach(i => { const w = getVal(i).trim(); if(w) answerPool.push(w); });
                
                const shuffledPool = this.shuffleArray(answerPool);
                finalObject.answers = shuffledPool;
                finalObject.correct_index = shuffledPool.indexOf(correctAnswer);
            }
            normalizedQuestions.push(finalObject);
        });
        return normalizedQuestions;
    },

    shuffleArray(array) {
        let currentIndex = array.length, randomIndex;
        while (currentIndex != 0) {
            randomIndex = Math.floor(Math.random() * currentIndex);
            currentIndex--;
            [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
        }
        return array;
    },

    saveSheetId(url) {
        const id = GoogleSheetService.extractSheetId(url);
        if (id) localStorage.setItem("custom_game_cfg", Security.encode(id)); 
    },

    getStoredId() {
        const encoded = localStorage.getItem("custom_game_cfg");
        return encoded ? Security.decode(encoded) : localStorage.getItem("custom_game_data_id");
    },

    clearStoredId() {
        console.warn("🧹 Clearing invalid data from Storage.");
        localStorage.removeItem("custom_game_cfg");
        localStorage.removeItem("custom_game_data_id");
    }
};

// --- MODULE 2: GOOGLE SHEET SERVICE (HYBRID) ---
const GoogleSheetService = {
    extractSheetId(url) {
        const regex = /spreadsheets\/d\/([a-zA-Z0-9-_]+)/;
        const match = url.match(regex);
        return match ? match[1] : null;
    },

    async fetchSheetData(rawUrl) {
        const sheetId = this.extractSheetId(rawUrl);
        if (!sheetId) throw new Error("Link không hợp lệ! Vui lòng kiểm tra lại URL.");

        try {
            console.log("🚀 [Phase 1] Đang thử kết nối trực tiếp (JSONP)...");
            return await this.fetchViaJSONP(sheetId);
        } catch (jsonpError) {
            console.warn("⚠️ JSONP thất bại. Đang chuyển sang Proxy...", jsonpError);
            try {
                console.log("🐢 [Phase 2] Đang thử kết nối qua Proxy...");
                return await this.fetchViaProxy(sheetId);
            } catch (proxyError) {
                console.error("❌ Tất cả các phương pháp đều thất bại.");
                throw new Error("Không thể tải dữ liệu. Hãy đảm bảo:\n1. Link Sheet CÔNG KHAI (Anyone with the link).\n2. Kết nối mạng ổn định.");
            }
        }
    },

    fetchViaJSONP(sheetId) {
        return new Promise((resolve, reject) => {
            const callbackName = 'googleViz_' + Math.floor(Math.random() * 1000000);
            const timeoutId = setTimeout(() => {
                cleanup();
                reject(new Error("JSONP Timeout"));
            }, 5000);

            function cleanup() {
                if (window[callbackName]) delete window[callbackName];
                const script = document.getElementById(callbackName);
                if (script) script.remove();
                clearTimeout(timeoutId);
            }

            window[callbackName] = function(response) {
                cleanup();
                if (response && response.status === 'ok' && response.table) {
                    resolve(response);
                } else {
                    reject(new Error("Google Error"));
                }
            };

            const script = document.createElement('script');
            script.id = callbackName;
            script.src = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=responseHandler:${callbackName}`;
            script.onerror = () => { cleanup(); reject(new Error("Script Error")); };
            document.body.appendChild(script);
        });
    },

    async fetchViaProxy(sheetId) {
        const googleUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json`;
        const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(googleUrl)}`;
        return await this._performFetch(proxyUrl);
    },

    async _performFetch(url) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
        const textData = await response.text();
        const start = textData.indexOf('{');
        const end = textData.lastIndexOf('}') + 1;
        if (start === -1 || end === -1) throw new Error("Format lỗi");
        return JSON.parse(textData.substring(start, end));
    }
};

// --- MODULE 3: UI MANAGER (AUTO-LOAD IMPLEMENTED) ---
const DatabaseUI = {
    overlay: null, input: null, statusMsg: null, btnClose: null, btnLoad: null,

    init() {
        this.overlay = document.getElementById('db-modal-overlay');
        this.input = document.getElementById('sheet-url-input');
        this.statusMsg = document.getElementById('db-status-msg');
        this.btnClose = document.getElementById('btn-close-db');
        this.btnLoad = document.getElementById('btn-load-db');

        if (!this.overlay) return;

        this.btnClose.onclick = () => this.close();
        this.btnLoad.onclick = () => this.handleLoadClick();
        this.overlay.onclick = (e) => { if (e.target === this.overlay) this.close(); };

        // GỌI LOGIC AUTO-LOAD MỚI
        this.attemptAutoLoad();
    },

    // --- PHASE 6: LOGIC TỰ ĐỘNG TẢI ---
    async attemptAutoLoad() {
        const urlParams = new URLSearchParams(window.location.search);
        const encodedCfg = urlParams.get('cfg');
        const legacySheet = urlParams.get('sheet');
        let targetId = encodedCfg ? Security.decode(encodedCfg) : legacySheet;

        // Ưu tiên 1: Link trên thanh địa chỉ
        if (targetId) {
            console.log("🔗 Phát hiện ID trên URL, đang tải...");
            await this.executeFetch(`https://docs.google.com/spreadsheets/d/${targetId}/edit`, true);
            return;
        }

        // Ưu tiên 2: LocalStorage (Dữ liệu cũ)
        const storedId = GameDataAdapter.getStoredId();
        if (storedId) {
            console.log("💾 Phát hiện dữ liệu cũ, đang khôi phục...");
            const savedUrl = `https://docs.google.com/spreadsheets/d/${storedId}/edit`;
            
            // Cập nhật giao diện input để giáo viên thấy
            if(this.input) this.input.value = savedUrl;

            // Tự động tải luôn (Silent Mode)
            const success = await this.executeFetch(savedUrl, true);
            
            // Nếu thất bại (ví dụ: Sheet bị xóa), xóa luôn khỏi bộ nhớ để lần sau không lỗi nữa
            if (!success) {
                GameDataAdapter.clearStoredId();
                if(this.input) this.input.value = ""; // Xóa input
                this.setStatus("Dữ liệu cũ không còn khả dụng. Đã reset.", "idle");
            }
        } else {
            console.log("📂 Không có dữ liệu cũ. Dùng mặc định.");
            if (typeof TEACHER_CONFIG !== 'undefined' && TEACHER_CONFIG.DEFAULT_URL) {
                this.executeFetch(TEACHER_CONFIG.DEFAULT_URL, true);
            }
        }
    },

    show() {
        if (this.overlay) {
            this.overlay.classList.remove('hidden');
            this.resetStatus();
            setTimeout(() => this.input.focus(), 100); 
        }
    },

    close() { if (this.overlay) this.overlay.classList.add('hidden'); },

    handleLoadClick() {
        const url = this.input.value.trim();
        if (!url) {
            this.setStatus("⚠️ Thầy/Cô chưa dán đường link!", "error");
            return;
        }
        this.executeFetch(url, false);
    },

    // Sửa hàm này trả về TRUE/FALSE để biết kết quả
    async executeFetch(url, isSilentMode) {
        if (!isSilentMode) {
            this.setStatus("⏳ Đang kết nối...", "loading");
            if (this.btnLoad) this.btnLoad.disabled = true;
        }

        try {
            const rawData = await GoogleSheetService.fetchSheetData(url);
            
            if (!rawData.table || !rawData.table.rows) throw new Error("WRONG_STRUCTURE");

            const gameData = GameDataAdapter.normalizeSheetData(rawData.table.rows);

            if (gameData.length === 0) throw new Error("EMPTY_DATA");

            if (typeof window.loadQuizData === 'function') {
                window.loadQuizData(gameData);
                GameDataAdapter.saveSheetId(url);
                
                const sheetId = GoogleSheetService.extractSheetId(url);
                if (sheetId) {
                    const secureCode = Security.encode(sheetId);
                    const newUrl = window.location.pathname + '?cfg=' + secureCode;
                    window.history.replaceState({path: newUrl}, '', newUrl);
                }

                if (!isSilentMode) {
                    this.setStatus(`✅ Thành công! (${gameData.length} câu)`, "success");
                    setTimeout(() => this.close(), 1500);
                }
                return true; // THÀNH CÔNG
            } 
            return false;

        } catch (err) {
            console.error("Fetch Error:", err);
            const friendlyMessage = this.diagnoseErrorForTeachers(err);
            if (!isSilentMode) this.setStatus(friendlyMessage, "error");
            return false; // THẤT BẠI
        } finally {
            if (this.btnLoad) this.btnLoad.disabled = false;
        }
    },

    diagnoseErrorForTeachers(error) {
        const msg = error.message || "";
        if (msg.includes("Script") || msg.includes("Network") || msg.includes("JSONP")) return `⛔ Mất kết nối hoặc Sheet chưa mở công khai.`;
        if (msg.includes("Link") || msg.includes("404")) return `🔗 Link sai.`;
        if (msg === "WRONG_STRUCTURE") return `Excel sai mẫu.`;
        if (msg === "EMPTY_DATA") return `Sheet trống.`;
        return `❌ Lỗi: ${msg}`;
    },

    setStatus(msg, type) {
        if (!this.statusMsg) return;
        this.statusMsg.innerText = msg;
        this.statusMsg.className = ''; 
        this.statusMsg.classList.add(`status-${type}`);
        this.statusMsg.style.whiteSpace = "pre-wrap"; 
    },

    resetStatus() {
        this.setStatus("Sẵn sàng! Dán link Google Sheet vào đây.", "idle");
    }
};

// --- MODULE 4: SECRET TRIGGER ---
const SecretTrigger = {
    targetKey: 'q', requiredPresses: 5, resetTime: 1000, _count: 0, _timer: null,
    init() { window.addEventListener('keydown', (e) => this.handleKeydown(e)); },
    handleKeydown(e) {
        if (e.target.tagName === 'INPUT') return;
        if (e.key.toLowerCase() === this.targetKey) {
            if (this._timer) { clearTimeout(this._timer); this._timer = null; }
            this._count++;
            if (this._count >= this.requiredPresses) { this.openDatabaseModal(); this.resetTrigger(); }
            else { this._timer = setTimeout(() => this.resetTrigger(), this.resetTime); }
        }
    },
    resetTrigger() { this._count = 0; if (this._timer) clearTimeout(this._timer); },
    openDatabaseModal() { DatabaseUI.show(); }
};

document.addEventListener('DOMContentLoaded', () => {
    DatabaseUI.init();
    SecretTrigger.init();
});