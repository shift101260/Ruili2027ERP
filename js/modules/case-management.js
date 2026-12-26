// ==========================================
// 1. Supabase 雲端同步（含 Session 檢查、嚴格分部正規化、寫入驗證）
// ==========================================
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
    const pending = getPendingDeletes();
    if (pending.length === 0) return;

    try {
        const { error } = await client.from('cases').delete().in('id', pending);
        if (error) throw error;
        setPendingDeletes([]);
    } catch (err) {
        console.warn('待重試刪除佇列同步失敗：', err.message);
    }
}

async function fetchCasesFromSupabase() {
    const pendingSet = new Set(getPendingDeletes());
    const client = await getActiveSupabaseClient();

    if (!client) {
        const raw = localStorage.getItem(CASES_CACHE_KEY);
        const cached = raw ? JSON.parse(raw) : [];
        allCasesStore = cached.filter(c => !pendingSet.has(c.id));
        return allCasesStore;
    }

    await flushPendingDeletes();

    try {
        const { data, error } = await client
            .from('cases')
            .select('*')
            .order('updated_at', { ascending: false });

        if (error) throw error;

        const remainingPending = new Set(getPendingDeletes());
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
                quotePrice: row.quote_amount || 0,
                contractPrice: row.contract_amount || 0,
                note: row.note || '',
                data: row.data || {}
            }));
        saveCasesCache();
    } catch (err) {
        console.warn('Supabase 讀取失敗，暫用本機快取：', err.message);
        const raw = localStorage.getItem(CASES_CACHE_KEY);
        const cached = raw ? JSON.parse(raw) : [];
        allCasesStore = cached.filter(c => !pendingSet.has(c.id));
    }
    return allCasesStore;
}

async function upsertCaseToSupabase(caseObj) {
    const branch = normalizeBranch(
        caseObj.branch || caseObj.data?.branch || currentModuleBranch,
        currentModuleTitle
    );

    const normalized = {
        ...caseObj,
        branch,
        data: {
            ...(caseObj.data || {}),
            branch
        }
    };

    const idx = allCasesStore.findIndex(c => c.id === normalized.id);
    if (idx >= 0) allCasesStore[idx] = normalized;
    else allCasesStore.unshift(normalized);
    saveCasesCache();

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
            name: normalized.name,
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
