// ==========================================
// 1. Supabase 雲端同步（含 Session 檢查、嚴格分部正規化、寫入驗證）
// ==========================================
const CASES_CACHE_KEY = typeof window.CASES_CACHE_KEY === 'string'
    ? window.CASES_CACHE_KEY
    : 'RUILI_SYSTEM_CASES_2026';

const PENDING_DELETES_KEY = 'RUILI_PENDING_DELETES_2026';

let allCasesStore = Array.isArray(window.allCasesStore) ? window.allCasesStore : [];
let currentModuleBranch = window.currentModuleBranch || 'HQ';
let currentModuleTitle = window.currentModuleTitle || '總部｜案件評估';

function getPendingDeletesSafe() {
    if (typeof window.getPendingDeletes === 'function') {
        const list = window.getPendingDeletes();
        return Array.isArray(list) ? list : [];
    }
    try {
        const raw = localStorage.getItem(PENDING_DELETES_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function setPendingDeletesSafe(ids) {
    const normalizedIds = Array.isArray(ids) ? ids : [];
    if (typeof window.setPendingDeletes === 'function') {
        window.setPendingDeletes(normalizedIds);
        return;
    }
    try {
        localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(normalizedIds));
    } catch (_) {
        // 忽略儲存空間受限例外
    }
}

function saveCasesCacheSafe() {
    if (typeof window.saveCasesCache === 'function') {
        window.saveCasesCache();
        return;
    }
    try {
        localStorage.setItem(CASES_CACHE_KEY, JSON.stringify(allCasesStore));
    } catch (_) {
        // 忽略儲存空間受限例外
    }
}

function readCachedCasesSafe() {
    try {
        const raw = localStorage.getItem(CASES_CACHE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function normalizeBranch(rawBranch, fallbackTitle = '') {
    const val = String(rawBranch || '').trim().toUpperCase();
    if (val === 'RENWU' || val === '仁武' || String(fallbackTitle).includes('仁武')) {
        return 'RENWU';
    }
    return 'HQ';
}

async function getActiveSupabaseClient() {
    const client = window.supabaseClient;
    if (!client) {
        console.warn('尚未偵測到 window.supabaseClient，僅使用本機快取。');
        return null;
    }
    try {
        const { data: { session }, error } = await client.auth.getSession();
        if (error) {
            console.warn('取得 Supabase Session 失敗：', error.message);
        }
        if (!session) {
            console.warn('目前沒有 Supabase Auth Session（尚未登入或已過期），RLS 會擋住寫入。');
        }
    } catch (e) {
        console.warn('檢查 Session 例外：', e);
    }
    return client;
}

async function flushPendingDeletes() {
    const client = await getActiveSupabaseClient();
    if (!client) return;
    const pending = getPendingDeletesSafe();
    if (pending.length === 0) return;

    try {
        const { error } = await client.from('cases').delete().in('id', pending);
        if (error) throw error;
        setPendingDeletesSafe([]);
    } catch (err) {
        console.warn('待重試刪除佇列同步失敗：', err.message || err);
    }
}

async function fetchCasesFromSupabase() {
    const pendingSet = new Set(getPendingDeletesSafe());
    const client = await getActiveSupabaseClient();

    if (!client) {
        const cached = readCachedCasesSafe();
        allCasesStore = cached.filter(c => !pendingSet.has(c.id));
        window.allCasesStore = allCasesStore;
        return allCasesStore;
    }

    await flushPendingDeletes();

    try {
        const { data, error } = await client
            .from('cases')
            .select('*')
            .order('updated_at', { ascending: false });

        if (error) throw error;

        const remainingPending = new Set(getPendingDeletesSafe());
        allCasesStore = (data || [])
            .filter(row => !remainingPending.has(row.id))
            .map(row => ({
                id: row.id,
                branch: normalizeBranch(row.branch || row.data?.branch),
                clientName: row.client_name || '',
                name: row.name || '',
                serviceDetail: row.service_detail || '',
                progressStatus: row.work_progress || '評估中',
                sectionStatus: row.status || 'EVALUATION',
                quotePrice: Number(row.quote_amount) || 0,
                contractPrice: Number(row.contract_amount) || 0,
                note: row.note || '',
                data: row.data || {}
            }));
        saveCasesCacheSafe();
    } catch (err) {
        console.warn('Supabase 讀取失敗，暫用本機快取：', err.message || err);
        const cached = readCachedCasesSafe();
        allCasesStore = cached.filter(c => !pendingSet.has(c.id));
    }
    window.allCasesStore = allCasesStore;
    return allCasesStore;
}

async function upsertCaseToSupabase(caseObj) {
    const branch = normalizeBranch(
        caseObj?.branch || caseObj?.data?.branch || currentModuleBranch,
        currentModuleTitle
    );

    const normalized = {
        ...caseObj,
        branch,
        data: {
            ...(caseObj?.data || {}),
            branch
        }
    };

    const idx = allCasesStore.findIndex(c => c.id === normalized.id);
    if (idx >= 0) allCasesStore[idx] = normalized;
    else allCasesStore.unshift(normalized);
    window.allCasesStore = allCasesStore;
    saveCasesCacheSafe();

    const client = await getActiveSupabaseClient();
    if (!client) {
        alert('尚未連線 Supabase（window.supabaseClient 不存在），目前僅存於本機。');
        return false;
    }

    try {
        const payload = {
            id: normalized.id,
            branch,
            client_name: normalized.clientName || '',
            name: normalized.name || '',
            status: normalized.sectionStatus || 'EVALUATION',
            work_progress: normalized.progressStatus || '評估中',
            service_detail: normalized.serviceDetail || '',
            quote_amount: Number(normalized.quotePrice) || 0,
            contract_amount: Number(normalized.contractPrice) || 0,
            note: normalized.note || '',
            data: normalized.data || {},
            updated_at: new Date().toISOString()
        };

        const { data, error } = await client
            .from('cases')
            .upsert(payload, { onConflict: 'id' })
            .select();

        if (error) throw error;
        if (!data || data.length === 0) {
            throw new Error('寫入被 RLS 政策阻擋或未回傳資料列（請確認已登入且 user_profiles 已設定角色）');
        }
        return true;
    } catch (err) {
        console.error('Supabase 寫入失敗：', err);
        alert('雲端同步失敗（已暫存本機）：' + (err.message || err));
        return false;
    }
}

async function renderCaseManagementView(status = 'ALL', title = '案件管理') {
    currentModuleTitle = title;
    currentModuleBranch = normalizeBranch(currentModuleBranch, title);
    window.currentModuleTitle = currentModuleTitle;
    window.currentModuleBranch = currentModuleBranch;

    const viewContent = document.getElementById('view-content');
    if (!viewContent) return;

    const cases = await fetchCasesFromSupabase();
    const filtered = status === 'ALL'
        ? cases.filter(c => c.branch === currentModuleBranch)
        : cases.filter(c => c.branch === currentModuleBranch && c.sectionStatus === status);

    const rowsHtml = filtered.length
        ? filtered.map(c => `
            <tr class="border-b border-stone-100 hover:bg-[#FAF9F6]">
                <td class="py-2.5 px-3 font-medium text-stone-800">${escapeCaseHtml(c.name || '未命名案件')}</td>
                <td class="py-2.5 px-3 text-stone-600">${escapeCaseHtml(c.clientName || '-')}</td>
                <td class="py-2.5 px-3 text-stone-600">${escapeCaseHtml(c.serviceDetail || '-')}</td>
                <td class="py-2.5 px-3 text-stone-700">${escapeCaseHtml(c.progressStatus || '-')}</td>
                <td class="py-2.5 px-3 text-right font-mono text-stone-800">NT$ ${Number(c.contractPrice || 0).toLocaleString()}</td>
            </tr>
        `).join('')
        : `<tr><td colspan="5" class="py-6 text-center text-stone-400">目前尚無符合條件的案件資料</td></tr>`;

    viewContent.innerHTML = `
        <div class="space-y-4">
            <div class="flex items-center justify-between gap-3">
                <div>
                    <h2 class="text-base font-bold text-[#2C2A29] m-0">${escapeCaseHtml(title)}</h2>
                    <p class="case-header-desc text-xs text-stone-500 m-0">分部：${currentModuleBranch}</p>
                </div>
                <button type="button" onclick="if(typeof window.openEditModal==='function'){window.openEditModal('editCaseModal');}" class="px-3.5 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">
                    新增案件
                </button>
            </div>
            <div class="overflow-x-auto bg-white border border-[#E5E2DC] rounded-xl">
                <table class="w-full text-left text-xs border-collapse">
                    <thead class="bg-[#F5F4F0] text-stone-600 border-b border-[#E5E2DC]">
                        <tr>
                            <th class="py-2.5 px-3">案件名稱</th>
                            <th class="py-2.5 px-3">客戶名稱</th>
                            <th class="py-2.5 px-3">服務細項</th>
                            <th class="py-2.5 px-3">工作進度</th>
                            <th class="py-2.5 px-3 text-right">簽約金額</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}

function escapeCaseHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.normalizeBranch = normalizeBranch;
window.getActiveSupabaseClient = getActiveSupabaseClient;
window.flushPendingDeletes = flushPendingDeletes;
window.fetchCasesFromSupabase = fetchCasesFromSupabase;
window.upsertCaseToSupabase = upsertCaseToSupabase;
window.renderCaseManagementView = renderCaseManagementView;
