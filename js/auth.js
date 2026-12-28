/**
 * 睿立集團 ERP｜Supabase Auth 雙入口登入與權限控制 (js/auth.js)
 * 修正版：對齊 index.html 現行元素（user-email-display、switchModule、handleLogout）
 * 注意：前端不寫死任何密碼，所有驗證皆由 Supabase Auth 與 RLS 保護
 */

const supabaseClient = window.supabase.createClient(
    window.RUILI_CONFIG.SUPABASE_URL,
    window.RUILI_CONFIG.SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
);
// 清掉舊版留在瀏覽器的登入憑證，避免自動登入
Object.keys(localStorage).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token')).forEach(k => localStorage.removeItem(k));
window.supabaseClient = supabaseClient; // index.html 的 handleLogout 會用到

let selectedBranch = 'hq'; // 預設入口：高雄總公司 ('hq' | 'renwu')
window.ruiliBranch = selectedBranch;

// DOM 元素（只抓 index.html 真的有的）
const loginScreen = document.getElementById('login-screen');
const branchTabs = document.querySelectorAll('.branch-tab');
const loginSubmitBtn = document.getElementById('login-submit-btn');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const userEmailDisplay = document.getElementById('user-email-display');

// 1. 切換「高雄總公司」與「仁武直營店」入口
branchTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        branchTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        selectedBranch = tab.dataset.branch;
        window.ruiliBranch = selectedBranch;
        loginSubmitBtn.textContent = selectedBranch === 'hq' ? '登入高雄總公司' : '登入仁武直營店';
        loginError.textContent = '';
    });
});

// 2. 登入表單送出
loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.textContent = '';
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;

    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = '驗證中...';

    const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
    });

    loginSubmitBtn.disabled = false;
    loginSubmitBtn.textContent = selectedBranch === 'hq' ? '登入高雄總公司' : '登入仁武直營店';

    if (error) {
        loginError.textContent = '登入失敗：' + error.message;
        return;
    }

    sessionStorage.setItem('ruili_branch', selectedBranch);
    await enterSystem(data.user, selectedBranch);
});

// 3. 讀取使用者角色（若尚未建立 user_profiles 表，預設以登入入口顯示）
async function fetchUserRole(userId) {
    try {
        const { data, error } = await supabaseClient
            .from('user_profiles')
            .select('role')
            .eq('user_id', userId)
            .single();
        if (error || !data) return null;
        return data.role; // 'hq_admin' | 'renwu_staff'
    } catch {
        return null;
    }
}

// 4. 進入系統主畫面
async function enterSystem(user, branch) {
    const role = await fetchUserRole(user.id);
    const isRenwuOnly = role === 'renwu_staff';
    const displayBranch = isRenwuOnly ? 'renwu' : branch;
    window.ruiliBranch = displayBranch;
    window.ruiliUser = user;
    window.ruiliRole = role;

    // 仁武員工：隱藏總部選單與全部案件，只留仁武
    if (isRenwuOnly) {
        document.querySelectorAll('.nav-btn').forEach(btn => {
            const oc = btn.getAttribute('onclick') || '';
            if (oc.includes("'hq-")) btn.style.display = 'none';
        });
        document.querySelectorAll('button[onclick*="exportRuiliBackup"]').forEach(b => b.style.display = 'none');
        document.querySelectorAll('*').forEach(el => { if (el.children.length === 0 && el.textContent.trim() === '總部案件管理') el.closest('div')?.style.setProperty('display','none'); });
    }
    loginScreen.classList.add('hidden');
    if (userEmailDisplay) userEmailDisplay.textContent = user.email;

    // 登入後直接進戰情室總覽（index.html 的 switchModule）
    const firstBtn = document.querySelector('.nav-btn');
    if (typeof window.switchModule === 'function') {
        window.switchModule('war-room', firstBtn);
    }
}

// 5. 不自動登入：每次開啟或重新整理都要輸入帳號密碼
