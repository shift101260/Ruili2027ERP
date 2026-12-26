/**
 * 睿立集團 ERP｜Supabase Auth 雙入口登入與權限控制 (js/auth.js)
 * 注意：前端不寫死任何密碼，所有驗證皆由 Supabase Auth 與 RLS 保護
 */

const supabaseClient = window.supabase.createClient(
    window.RUILI_CONFIG.SUPABASE_URL,
    window.RUILI_CONFIG.SUPABASE_ANON_KEY
);

let selectedBranch = 'hq'; // 預設入口：高雄總公司 ('hq' | 'renwu')

// DOM 元素
const loginScreen = document.getElementById('login-screen');
const sidebar = document.getElementById('ruili-sidebar');
const mainArea = document.getElementById('ruili-main');
const branchTabs = document.querySelectorAll('.branch-tab');
const loginSubmitBtn = document.getElementById('login-submit-btn');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const branchBadge = document.getElementById('current-branch-badge');
const userDisplay = document.getElementById('user-display');
const logoutBtn = document.getElementById('logout-btn');
const navItems = document.querySelectorAll('.nav-item');
const hqMenuBtn = document.querySelector('.nav-item[data-view="hq-cases"]');
const pageTitle = document.getElementById('page-title');
const mobilePageTitle = document.getElementById('mobile-page-title');
const viewContent = document.getElementById('view-content');

// 手機版選單控制
const mobileMenuBtn = document.getElementById('mobile-menu-btn');
const mobileOverlay = document.getElementById('mobile-overlay');

function toggleMobileMenu(open) {
    sidebar.classList.toggle('mobile-open', open);
    mobileOverlay.classList.toggle('show', open);
}
mobileMenuBtn?.addEventListener('click', () => toggleMobileMenu(true));
mobileOverlay?.addEventListener('click', () => toggleMobileMenu(false));

// 1. 切換「高雄總公司」與「仁武直營店」入口
branchTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        branchTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        selectedBranch = tab.dataset.branch;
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
        loginError.textContent = '帳號或密碼錯誤，請重新確認。';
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

    loginScreen.classList.add('hidden');
    sidebar.classList.remove('hidden');
    mainArea.classList.remove('hidden');

    // 若角色確定是仁武員工，強制隱藏「總部案件管理」選單
    const isRenwuOnly = role === 'renwu_staff';
    if (hqMenuBtn) {
        hqMenuBtn.classList.toggle('hidden', isRenwuOnly);
    }

    const displayBranch = isRenwuOnly ? 'renwu' : branch;
    branchBadge.textContent = displayBranch === 'renwu' ? '仁武直營店' : '高雄總公司';
    userDisplay.textContent = user.email;

    const defaultView = displayBranch === 'renwu' ? 'renwu-cases' : 'hq-cases';
    switchView(defaultView);
}

// 5. 切換左側 7 大功能頁面
function switchView(viewKey) {
    navItems.forEach(btn => {
        const isActive = btn.dataset.view === viewKey;
        btn.classList.toggle('active', isActive);
        if (isActive) {
            const label = btn.textContent.trim();
            pageTitle.textContent = label;
            mobilePageTitle.textContent = label;
            viewContent.innerHTML = `<p style="margin:0; color:#6b6661;">目前檢視模組：<strong>${label}</strong>（已通過安全驗證，可開始串接 Supabase 資料表）</p>`;
        }
    });
    toggleMobileMenu(false);
}

navItems.forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
});

// 6. 安全登出
logoutBtn.addEventListener('click', async () => {
    await supabaseClient.auth.signOut();
    sessionStorage.removeItem('ruili_branch');
    sidebar.classList.add('hidden');
    mainArea.classList.add('hidden');
    loginScreen.classList.remove('hidden');
    loginForm.reset();
});

// 7. 頁面重整時自動檢查 Session
(async function checkSession() {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session?.user) {
        const savedBranch = sessionStorage.getItem('ruili_branch') || 'hq';
        await enterSystem(session.user, savedBranch);
    }
})();
