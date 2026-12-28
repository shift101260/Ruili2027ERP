// =========================================================================
// 睿立集團 ERP - 案件管理與案場計算整合模組 (js/modules/case-management.js)
// 已整合：案件管理(5大狀態) + 土地基本 + 土地變更回饋金 + 報價分期
//        + 保存建物 + 未保存建物 + 太陽能試算
// 已修復：防洗白、分部欄位(HQ/RENWU)、刪除防呆與重試佇列、批次鎖定、
//        多欄位搜尋、安全 DOM 刪除、textarea 自動撐開
// =========================================================================

// 全域案件記憶體資料庫（從 Supabase 讀取後快取）
let allCasesStore = [];
Object.defineProperty(window, 'allCasesStore', { get: () => allCasesStore });
let currentModuleStatus = 'ALL';
let currentModuleTitle = '全集團案件管理中心';
let currentModuleBranch = 'HQ';
let isBatchBusy = false;

const PENDING_DELETES_KEY = 'ruili_pending_deletes_v1';
const CASES_CACHE_KEY = 'ruili_cases_fallback';

// ==========================================
// 0. 共用工具函式
// ==========================================
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        modal.style.setProperty('display', 'none', 'important');
    }
}

function openModalSafe(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        modal.style.setProperty('display', 'flex', 'important');
        if (typeof window.autoGrowTextareas === 'function') {
            requestAnimationFrame(() => window.autoGrowTextareas(modal));
        }
    } else {
        console.warn(`找不到彈窗元素：#${modalId}`);
    }
}

function setElText(elementId, text) {
    const el = document.getElementById(elementId);
    if (el) el.textContent = text;
}

function detectBranchFromTitle(titleText = '') {
    return String(titleText).includes('仁武') ? 'RENWU' : 'HQ';
}

function getPendingDeletes() {
    try {
        const raw = localStorage.getItem(PENDING_DELETES_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function setPendingDeletes(ids = []) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(unique));
}

function saveCasesCache() {
    localStorage.setItem(CASES_CACHE_KEY, JSON.stringify(allCasesStore));
}

// ==========================================
// 1. Supabase 雲端同步（含刪除重試佇列與安全降級）
// ==========================================
async function flushPendingDeletes() {
    if (!window.supabaseClient) return;
    const pending = getPendingDeletes();
    if (pending.length === 0) return;

    try {
        const { error } = await window.supabaseClient.from('cases').delete().in('id', pending);
        if (error) throw error;
        setPendingDeletes([]);
    } catch (err) {
        console.warn('待重試刪除佇列同步失敗：', err.message);
    }
}

async function fetchCasesFromSupabase() {
    const pendingSet = new Set(getPendingDeletes());

    if (!window.supabaseClient) {
        const raw = localStorage.getItem(CASES_CACHE_KEY);
        const cached = raw ? JSON.parse(raw) : [];
        allCasesStore = cached.filter(c => !pendingSet.has(c.id));
        return allCasesStore;
    }

    await flushPendingDeletes();

    try {
        const { data, error } = await window.supabaseClient
            .from('cases')
            .select('*')
            .order('updated_at', { ascending: false });

        if (error) throw error;

        const remainingPending = new Set(getPendingDeletes());
        // 本機有、雲端沒有的案件（連線修好前輸入的）先補傳雲端，避免被雲端空資料蓋掉
        try {
            const rawLocal = localStorage.getItem(CASES_CACHE_KEY);
            const localCases = rawLocal ? JSON.parse(rawLocal) : [];
            const cloudIds = new Set((data || []).map(r => r.id));
            const localOnly = localCases.filter(c => c && c.id && !cloudIds.has(c.id) && !remainingPending.has(c.id));
            for (const c of localOnly) {
                const payload = {
                    id: c.id,
                    branch: c.branch || c.data?.branch || 'HQ',
                    client_name: c.clientName || '',
                    name: c.name || '',
                    status: c.sectionStatus || 'EVALUATION',
                    work_progress: c.progressStatus || '案件評估',
                    service_detail: c.serviceDetail || '',
                    quote_amount: Number(c.quotePrice) || 0,
                    contract_amount: Number(c.contractPrice) || 0,
                    note: c.note || '',
                    data: c.data || {},
                    updated_at: new Date().toISOString()
                };
                const { error: upErr } = await window.supabaseClient.from('cases').upsert(payload);
                if (upErr) console.warn('本機案件補傳失敗：', c.id, upErr.message);
                else (data = data || []).push(payload);
            }
        } catch (e) { console.warn('本機案件補傳檢查失敗：', e.message); }
        allCasesStore = (data || [])
            .filter(row => !remainingPending.has(row.id))
            .map(row => ({
                id: row.id,
                branch: row.branch || row.data?.branch || 'HQ',
                clientName: row.client_name || '',
                name: row.name || '',
                serviceDetail: row.service_detail || '',
                progressStatus: row.work_progress || '案件評估',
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

async function writeAuditLog(action, caseObj) {
    try {
        if (!window.supabaseClient) return;
        const { data } = await window.supabaseClient.auth.getUser();
        await window.supabaseClient.from('audit_logs').insert({
            user_email: data?.user?.email || '',
            action,
            case_id: String(caseObj?.id || ''),
            case_name: caseObj?.name || caseObj?.clientName || '',
            branch: caseObj?.branch || 'HQ'
        });
    } catch (e) { /* 操作紀錄表未建時不影響系統 */ }
}
async function upsertCaseToSupabase(caseObj) {
    const normalized = {
        ...caseObj,
        branch: caseObj.branch || caseObj.data?.branch || currentModuleBranch || 'HQ',
        data: {
            ...(caseObj.data || {}),
            branch: caseObj.branch || caseObj.data?.branch || currentModuleBranch || 'HQ'
        }
    };

    const idx = allCasesStore.findIndex(c => c.id === normalized.id);
    if (idx >= 0) allCasesStore[idx] = normalized;
    else allCasesStore.unshift(normalized);
    saveCasesCache();

    if (!window.supabaseClient) return true;

    try {
        const payload = {
            id: normalized.id,
            branch: normalized.branch,
            client_name: normalized.clientName || '',
            name: normalized.name,
            status: normalized.sectionStatus,
            work_progress: normalized.progressStatus,
            service_detail: normalized.serviceDetail || '',
            quote_amount: Number(normalized.quotePrice) || 0,
            contract_amount: Number(normalized.contractPrice) || 0,
            note: normalized.note || '',
            data: normalized.data || {},
            updated_at: new Date().toISOString()
        };
        const { error } = await window.supabaseClient.from('cases').upsert(payload);
        if (error) throw error;
        return true;
    } catch (err) {
        console.error('Supabase 寫入失敗：', err.message);
        alert('雲端同步失敗，已暫存於本機：' + err.message);
        return false;
    }
}

async function deleteCasesFromSupabase(ids = []) {
    if (!Array.isArray(ids) || ids.length === 0) return true;

    allCasesStore = allCasesStore.filter(c => !ids.includes(c.id));
    saveCasesCache();

    const nextPending = getPendingDeletes().concat(ids);
    setPendingDeletes(nextPending);

    if (!window.supabaseClient) return true;

    try {
        const { error } = await window.supabaseClient.from('cases').delete().in('id', ids);
        if (error) throw error;
        setPendingDeletes(getPendingDeletes().filter(id => !ids.includes(id)));
        return true;
    } catch (err) {
        console.error('Supabase 刪除失敗：', err.message);
        alert('雲端刪除失敗，已先於本機移除並列入待重試佇列（下次同步會自動重試）：' + err.message);
        return false;
    }
}

// ==========================================
// 2. 案件管理主畫面渲染（保留原本 5 大狀態卡片款式）
// ==========================================
async function renderCaseManagementView(targetStatus = 'ALL', titleText = '全集團案件管理中心') {
    currentModuleStatus = targetStatus;
    currentModuleTitle = titleText;
    currentModuleBranch = detectBranchFromTitle(titleText);

    const container = document.getElementById('view-content');
    if (!container) return;

    container.classList.add('tools-mode');

    const pageTitle = document.getElementById('page-title');
    if (pageTitle) pageTitle.textContent = titleText;

    const showAddBtn = (targetStatus === 'EVALUATION' || targetStatus === 'ALL');

    container.innerHTML = `
        <div class="space-y-4 w-full">
            <!-- 頂部控制列 -->
            <div class="bg-white border border-[#E5E2DC] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row justify-between lg:items-center gap-3 shadow-sm">
                <div class="flex items-center gap-3 w-full lg:w-auto">
                    <div class="shrink-0">
                        <h3 class="text-sm sm:text-base font-bold text-[#2C2A29] m-0 whitespace-nowrap">${escapeHtml(titleText)}</h3>
                        <p class="hidden lg:block text-xs text-stone-400 m-0 mt-0.5">管理全集團案件，支援關鍵字搜尋、勾選、刪除、雲端同步與狀態跨區塊拋轉。</p>
                    </div>
                    <div class="relative flex-1 lg:hidden">
                        <input type="text" id="case-search-input-mobile" oninput="filterCases(this.value)" placeholder="搜尋案件、客戶、地址..." class="pl-3 pr-8 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#C59B63] transition w-full">
                        <i class="fa-solid fa-magnifying-glass absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 text-xs"></i>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                    <div class="relative hidden lg:block">
                        <input type="text" id="case-search-input-inner" oninput="filterCases(this.value)" placeholder="搜尋案件、客戶、地址..." class="pl-3 pr-8 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#C59B63] transition w-48">
                        <i class="fa-solid fa-magnifying-glass absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 text-xs"></i>
                    </div>

                    <select id="batch-action-select" onchange="batchTransferCases(this.value)" class="px-2.5 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#C59B63] text-stone-700 cursor-pointer">
                        <option value="">-- 拋轉至 --</option>
                        <option value="EVALUATION">案件評估</option>
                        <option value="CONTRACTING">簽約案件</option>
                        <option value="CLOSED">結案中心</option>
                        <option value="JUNK">廢件專區</option>
                        <option value="FAILED">案件失敗</option>
                    </select>

                    <button type="button" id="btn-batch-delete" onclick="batchDeleteCases()" class="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-medium border border-stone-300 transition flex items-center gap-1 cursor-pointer">
                        <i class="fa-solid fa-trash-can text-stone-500"></i>刪除
                    </button>
                    <button type="button" onclick="openDeletedCases()" class="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-medium border border-stone-300 transition flex items-center gap-1 cursor-pointer">
                        <i class="fa-solid fa-trash-arrow-up text-stone-500"></i>恢復誤刪</button>
                    <button type="button" id="btn-sync-cases" onclick="refreshCasesFromCloud()" class="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-medium border border-stone-300 transition flex items-center gap-1 cursor-pointer">
                        <i class="fa-solid fa-rotate text-stone-500"></i>同步
                    </button>
                    <button type="button" id="btn-add-case" onclick="openAddCaseModal()" class="${showAddBtn ? '' : 'hidden'} px-4 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-lg text-xs font-bold shadow-sm transition flex items-center gap-1 cursor-pointer whitespace-nowrap">
                        <i class="fa-solid fa-plus"></i>新增
                    </button>
                </div>
            </div>

            <!-- 五大狀態分區卡片 -->
            <div class="space-y-4">
                ${renderSectionShell('EVALUATION', '案件評估', 'bg-amber-500', 'bg-amber-50 text-amber-700 border-amber-200/60')}
                ${renderSectionShell('CONTRACTING', '簽約案件', 'bg-blue-500', 'bg-blue-50 text-blue-700 border-blue-200/60')}
                ${renderSectionShell('CLOSED', '結案中心', 'bg-emerald-500', 'bg-emerald-50 text-emerald-700 border-emerald-200/60')}
                ${renderSectionShell('JUNK', '廢件專區', 'bg-stone-400', 'bg-stone-100 text-stone-600 border-stone-200')}
                ${renderSectionShell('FAILED', '案件失敗', 'bg-rose-500', 'bg-rose-50 text-rose-700 border-rose-200/60')}
            </div>
        </div>
    `;

    applySectionVisibility(targetStatus);
    await fetchCasesFromSupabase();
    renderAllSections();
}

function renderSectionShell(status, label, dotClass, badgeClass) {
    return `
        <div id="section-${status}" class="bg-white border border-[#E5E2DC] rounded-2xl overflow-hidden shadow-sm case-status-section">
            <div class="px-5 py-3 border-b border-stone-100 flex items-center justify-between bg-white">
                <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full ${dotClass}"></span>
                    <h3 class="text-xs font-bold text-stone-800 m-0">${label}</h3>
                </div>
                <span id="count-${status}" class="text-xs font-semibold ${badgeClass} px-2.5 py-0.5 rounded-full border">0 件</span>
            </div>
            <div id="container-${status}" class="p-4 text-xs text-stone-400 text-center py-6">載入中...</div>
        </div>
    `;
}

function applySectionVisibility(targetStatus) {
    document.querySelectorAll('.case-status-section').forEach(section => {
        if (targetStatus === 'ALL' || section.id === `section-${targetStatus}`) {
            section.style.display = 'block';
        } else {
            section.style.display = 'none';
        }
    });
}

async function refreshCasesFromCloud() {
    if (isBatchBusy) return;
    isBatchBusy = true;
    try {
        await fetchCasesFromSupabase();
        renderAllSections();
    } finally {
        isBatchBusy = false;
    }
}

function renderAllSections() {
    const sections = ['EVALUATION', 'CONTRACTING', 'CLOSED', 'JUNK', 'FAILED'];
    const defaultTexts = {
        'EVALUATION': '目前無案件評估紀錄',
        'CONTRACTING': '目前無簽約案件紀錄',
        'CLOSED': '目前無結案紀錄',
        'JUNK': '目前無相關廢件紀錄',
        'FAILED': '目前無相關失敗紀錄'
    };

    sections.forEach(status => {
        const container = document.getElementById(`container-${status}`);
        const countBadge = document.getElementById(`count-${status}`);
        if (!container || !countBadge) return;

        const filtered = allCasesStore.filter(c => !c.data?.deleted).filter(c => {
            if (c.sectionStatus !== status) return false;
            if (currentModuleTitle.includes('總部') && (c.branch || 'HQ') !== 'HQ') return false;
            if (currentModuleTitle.includes('仁武') && (c.branch || 'HQ') !== 'RENWU') return false;
            return true;
        });

        countBadge.textContent = `${filtered.length} 件`;

        if (filtered.length === 0) {
            container.innerHTML = `<div class="p-4 text-xs text-stone-400 text-center py-6">${defaultTexts[status]}</div>`;
        } else {
            const rowsHtml = filtered.map(c => {
                const searchBlob = [
                    c.name,
                    c.clientName,
                    c.note,
                    c.data?.address,
                    c.data?.landNo,
                    c.data?.description,
                    c.data?.hqEval
                ].filter(Boolean).join(' ').toLowerCase();

                return `
                    <tr class="border-b border-stone-50 hover:bg-stone-50/60 transition case-item-row" data-search="${escapeHtml(searchBlob)}">
                        <td class="py-2.5 px-3"><input type="checkbox" class="case-checkbox" value="${escapeHtml(c.id)}"></td>
                        <td class="py-2.5 font-semibold text-stone-800">
                            <button type="button" onclick="openAddCaseModal('${escapeHtml(c.id)}')" class="bg-transparent border-0 hover:text-[#C59B63] hover:underline text-left font-bold cursor-pointer whitespace-nowrap p-0">
                                ${escapeHtml(c.name)}
                            </button>
                        </td>
                        <td class="py-2.5 whitespace-nowrap">
                            <span class="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded text-[10px]">${escapeHtml(c.progressStatus || '案件評估')}</span>
                        </td>
                        <td class="py-2.5 font-mono whitespace-nowrap">NT$ ${Number(c.quotePrice || 0).toLocaleString()}</td>
                        <td class="py-2.5 font-mono text-rose-600 font-semibold whitespace-nowrap">NT$ ${Number(c.contractPrice || 0).toLocaleString()}</td>
                        <td class="py-2.5 text-stone-600 break-words whitespace-normal max-w-md">${(() => { const log = c.data?.progressLog || []; const last = log[log.length-1]; const letters = log.filter(r=>['發文','補正通知','退件'].includes(r.type)).length; return last ? escapeHtml((last.date||'') + ' ' + (last.text||'')) + (last.owner ? '｜目前：' + escapeHtml(last.owner) : '') + (letters ? ` <span class="text-stone-400">（寄件${letters}次）</span>` : '') : escapeHtml(c.note || '-'); })()}</td>
                    </tr>
                `;
            }).join('');

            container.innerHTML = `
                <div class="w-full overflow-x-auto">
                    <table class="w-full text-left border-collapse min-w-[600px]">
                        <thead>
                            <tr class="text-[11px] text-stone-400 border-b border-stone-100">
                                <th class="py-2 w-8 px-3"><input type="checkbox" onclick="toggleSelectAll('${status}', this)"></th>
                                <th class="py-2">案件名稱</th>
                                <th class="py-2">工作進度</th>
                                <th class="py-2">報價金額</th>
                                <th class="py-2">簽約金額</th>
                                <th class="py-2">案件即時說明</th>
                            </tr>
                        </thead>
                        <tbody class="text-xs text-stone-700">${rowsHtml}</tbody>
                    </table>
                </div>
            `;
        }
    });

    const currentKeyword = (document.getElementById('case-search-input-mobile')?.value || document.getElementById('case-search-input-inner')?.value || '');
    if (currentKeyword.trim()) filterCases(currentKeyword);
}

function toggleSelectAll(sectionStatus, masterCheckbox) {
    const container = document.getElementById(`container-${sectionStatus}`);
    if (!container) return;
    container.querySelectorAll('.case-checkbox').forEach(cb => cb.checked = masterCheckbox.checked);
}

function getSelectedCaseIds() {
    return Array.from(document.querySelectorAll('.case-checkbox:checked')).map(cb => cb.value);
}

function setBatchControlsDisabled(disabled) {
    ['batch-action-select', 'btn-batch-delete', 'btn-sync-cases'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = disabled;
    });
}

async function batchTransferCases(targetStatus) {
    if (!targetStatus || isBatchBusy) return;
    const selectedIds = getSelectedCaseIds();
    const sel = document.getElementById('batch-action-select');

    if (selectedIds.length === 0) {
        alert('請先勾選要拋轉的案件！');
        if (sel) sel.value = '';
        return;
    }

    isBatchBusy = true;
    setBatchControlsDisabled(true);
    try {
        const targets = allCasesStore.filter(c => selectedIds.includes(c.id));
        for (const c of targets) {
            c.sectionStatus = targetStatus;
            await upsertCaseToSupabase(c);
        }
        renderAllSections();
    } finally {
        isBatchBusy = false;
        setBatchControlsDisabled(false);
        if (sel) sel.value = '';
    }
}

async function batchDeleteCases() {
    if (isBatchBusy) return;
    const selectedIds = getSelectedCaseIds();
    if (selectedIds.length === 0) {
        alert('請先勾選要刪除的案件！');
        return;
    }

    if (confirm(`確定要刪除選取的 ${selectedIds.length} 筆案件嗎？（系統不顯示，Supabase 保留）`)) {
        isBatchBusy = true;
        setBatchControlsDisabled(true);
        try {
            for (const id of selectedIds) {
                const c = allCasesStore.find(x => x.id === id);
                if (c) { c.data = { ...(c.data || {}), deleted: true, deletedAt: new Date().toISOString() }; await upsertCaseToSupabase(c); writeAuditLog('刪除案件', c); }
            }
            renderAllSections();
        } finally {
            isBatchBusy = false;
            setBatchControlsDisabled(false);
        }
    }
}

function filterCases(keywordInput) {
    const keyword = (keywordInput !== undefined ? keywordInput : ((document.getElementById('case-search-input-mobile')?.value || document.getElementById('case-search-input-inner')?.value || ''))).toLowerCase().trim();
    document.querySelectorAll('.case-item-row').forEach(row => {
        const hay = (row.getAttribute('data-search') || '').toLowerCase();
        row.style.display = hay.includes(keyword) ? '' : 'none';
    });
}

// ==========================================
// 3. 案件建檔 / 編輯彈窗 (整合 case-edit.js，保留既有 data 欄位)
// ==========================================

let currentProgressLog = [];
function renderProgressLog() {
    const box = document.getElementById('progress-log-list');
    if (!box) return;
    if (!currentProgressLog.length) { box.innerHTML = '<div class="text-[11px] text-stone-400">尚無進度紀錄</div>'; return; }
    box.innerHTML = [...currentProgressLog].reverse().map((r, ri) => {
        const i = currentProgressLog.length - 1 - ri;
        return `<div class="flex items-start gap-2 text-xs bg-[#FAFAF8] border border-[#E5E2DC] rounded-xl px-3 py-2">
            <span class="font-mono text-stone-500 whitespace-nowrap">${escapeHtml(r.date || '')}</span>
            <span class="bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap">${escapeHtml(r.type || '')}</span>
            <span class="flex-1 text-stone-700">${r.handler ? escapeHtml(r.handler) + '：' : ''}${escapeHtml(r.text || '')}${r.owner ? ` <span class="text-stone-400">→ 交給 ${escapeHtml(r.owner)}</span>` : ''}${r.by ? ` <span class="text-stone-400">（${escapeHtml(r.by)}）</span>` : ''}</span>
            <button type="button" onclick="removeProgressLog(${i})" class="text-stone-300 hover:text-rose-500 bg-transparent border-0 cursor-pointer">×</button>
        </div>`;
    }).join('');
}
window.addProgressLog = function() {
    const text = document.getElementById('progress-text')?.value.trim();
    if (!text) { alert('請輸入進度說明'); return; }
    currentProgressLog.push({
        date: document.getElementById('progress-date')?.value || new Date().toISOString().slice(0,10),
        type: document.getElementById('progress-type')?.value || '其他',
        handler: document.getElementById('progress-handler')?.value.trim() || '',
        owner: document.getElementById('progress-owner')?.value.trim() || '',
        text,
        by: window.ruiliUser?.email || ''
    });
    document.getElementById('progress-text').value = '';
    renderProgressLog();
};
window.removeProgressLog = function(i) { currentProgressLog.splice(i,1); renderProgressLog(); };


const CASE_FIELD_IDS = ['edit-case-phone','edit-case-industry','edit-case-type','edit-case-service-type','edit-case-datetime','edit-case-sign-date','edit-case-close-date','edit-case-referrer','edit-case-commission','edit-case-commission-rule','edit-case-commission-schedule','edit-case-special-terms','inst-1-date','inst-1-pct','inst-1-amt','inst-1-note','inst-2-date','inst-2-pct','inst-2-amt','inst-2-note','inst-3-date','inst-3-pct','inst-3-amt','inst-3-note','inst-4-date','inst-4-pct','inst-4-amt','inst-4-note','land-city','land-district','land-section','land-owner','reg-bld-owner','reg-bld-address','supplier-quote-1','supplier-quote-2','new-doc-input'];
function collectCaseFields() {
    const out = {};
    CASE_FIELD_IDS.forEach(id => { const el = document.getElementById(id); if (el && el.value) out[id] = el.value; });
    return out;
}
function restoreCaseFields(fields) {
    CASE_FIELD_IDS.forEach(id => { const el = document.getElementById(id); if (el) el.value = (fields && fields[id]) || ''; });
}


const CASE_CONTAINER_IDS = ['doc-checklist-container','supplier-rows-container','land-rows-container','reg-building-rows-container','unreg-building-rows-container'];
function snapshotCaseContainers() {
    const out = {};
    CASE_CONTAINER_IDS.forEach(id => {
        const c = document.getElementById(id); if (!c) return;
        c.querySelectorAll('input,select,textarea').forEach(el => {
            if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked) el.setAttribute('checked',''); else el.removeAttribute('checked'); }
            else if (el.tagName === 'SELECT') { [...el.options].forEach(o => o.selected ? o.setAttribute('selected','') : o.removeAttribute('selected')); }
            else el.setAttribute('value', el.value);
        });
        if (c.innerHTML.trim()) out[id] = c.innerHTML;
    });
    return out;
}
let __initialContainers = null;
function captureInitialContainers() {
    if (__initialContainers) return;
    __initialContainers = {};
    CASE_CONTAINER_IDS.forEach(id => { const c = document.getElementById(id); if (c) __initialContainers[id] = c.innerHTML; });
}
function restoreCaseContainers(snap) {
    captureInitialContainers();
    CASE_CONTAINER_IDS.forEach(id => {
        const c = document.getElementById(id); if (!c) return;
        c.innerHTML = (snap && snap[id]) ? snap[id] : (__initialContainers[id] || '');
        c.querySelectorAll('input,textarea').forEach(el => { if (el.type === 'checkbox' || el.type === 'radio') el.checked = el.hasAttribute('checked'); else if (!snap) el.value = el.getAttribute('value') || ''; });
    });
    if (typeof calculateLandTotals === 'function') calculateLandTotals();
    if (typeof calculateBuildingTotals === 'function') calculateBuildingTotals();
}

function openAddCaseModal(caseId = null) {
    const modal = document.getElementById('editCaseModal');
    if (!modal) {
        alert('請先確認 index.html 已加入 #editCaseModal 彈窗！');
        return;
    }

    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

    if (caseId) {
        const targetCase = allCasesStore.find(c => c.id === caseId);
        if (targetCase) {
            setVal('edit-case-id', targetCase.id);
            setVal('edit-case-name', targetCase.name || '');
            setVal('edit-case-client', targetCase.clientName || '');
            setVal('edit-case-service-detail', targetCase.serviceDetail || '');
            setVal('edit-case-progress-status', ({'潛在':'潛在客戶','案件簽約':'簽約案件','結案':'結案中心','廢件':'廢件專區','失敗':'案件失敗'})[targetCase.progressStatus] || targetCase.progressStatus || '案件評估');
            setVal('quote-price-amount', targetCase.quotePrice || '');
            setVal('contract-amount', targetCase.contractPrice || '');
            setVal('edit-case-note', targetCase.note || '');
            setVal('edit-case-address', targetCase.data?.address || '');
            setVal('edit-case-land-no', targetCase.data?.landNo || '');
            setVal('edit-case-description', targetCase.data?.description || '');
            setVal('edit-case-hq-eval', targetCase.data?.hqEval || '');
            setVal('edit-case-source', targetCase.data?.source || '開發');
            restoreCaseFields(targetCase.data?.fields);
            restoreCaseContainers(targetCase.data?.containers);
            currentProgressLog = Array.isArray(targetCase.data?.progressLog) ? JSON.parse(JSON.stringify(targetCase.data.progressLog)) : [];
        }
    } else {
        setVal('edit-case-id', '');
        setVal('edit-case-name', '');
        setVal('edit-case-client', '');
        setVal('edit-case-service-detail', '');
        setVal('edit-case-progress-status', '案件評估');
        setVal('quote-price-amount', '');
        setVal('contract-amount', '');
        setVal('edit-case-note', '');
        setVal('edit-case-address', '');
        setVal('edit-case-land-no', '');
        setVal('edit-case-description', '');
        setVal('edit-case-hq-eval', '');
        setVal('edit-case-source', '開發');
        restoreCaseFields(null);
        restoreCaseContainers(null);
        currentProgressLog = [];
        setElText('edit-case-time-display', new Date().toLocaleString());
    }

    const pd = document.getElementById('progress-date'); if (pd) pd.value = new Date().toISOString().slice(0,10);
    renderProgressLog();
    openModalSafe('editCaseModal');
    if (typeof calculateQuoteTotals === 'function') calculateQuoteTotals();
}

async function saveNewCase() {
    if (isBatchBusy) return;
    const id = document.getElementById('edit-case-id')?.value || 'case-' + Date.now();
    const name = document.getElementById('edit-case-name')?.value.trim() || '';
    const clientName = document.getElementById('edit-case-client')?.value.trim() || '';
    const serviceDetail = document.getElementById('edit-case-service-detail')?.value.trim() || '';
    const progressStatus = document.getElementById('edit-case-progress-status')?.value || '案件評估';
    const quotePrice = document.getElementById('quote-price-amount')?.value || 0;
    const contractPrice = document.getElementById('contract-amount')?.value || 0;
    const note = document.getElementById('edit-case-note')?.value.trim() || '';
    const address = document.getElementById('edit-case-address')?.value.trim() || '';
    const landNo = document.getElementById('edit-case-land-no')?.value.trim() || '';
    const description = document.getElementById('edit-case-description')?.value.trim() || '';
    const hqEval = document.getElementById('edit-case-hq-eval')?.value.trim() || '';

    if (!name) {
        alert('請輸入案件名稱！');
        return;
    }

    let sectionStatus = 'EVALUATION';
    if (progressStatus === '簽約案件') sectionStatus = 'CONTRACTING';
    else if (progressStatus === '結案中心') sectionStatus = 'CLOSED';
    else if (progressStatus === '廢件專區') sectionStatus = 'JUNK';
    else if (progressStatus === '案件失敗') sectionStatus = 'FAILED';

    const existing = allCasesStore.find(c => c.id === id);
    const branch = existing?.branch || existing?.data?.branch || currentModuleBranch || 'HQ';

    const caseData = {
        id,
        branch,
        clientName: clientName || existing?.clientName || '',
        name,
        serviceDetail,
        progressStatus,
        sectionStatus,
        quotePrice: Number(quotePrice) || 0,
        contractPrice: Number(contractPrice) || 0,
        note,
        data: {
            ...(existing?.data || {}),
            branch,
            address,
            landNo,
            description,
            hqEval,
            source: document.getElementById('edit-case-source')?.value || '開發',
            fields: collectCaseFields(),
            containers: snapshotCaseContainers(),
            progressLog: currentProgressLog,
            currentOwner: currentProgressLog.length ? (currentProgressLog[currentProgressLog.length-1].owner || '') : (existing?.data?.currentOwner || '')
        }
    };

    isBatchBusy = true;
    try {
        await upsertCaseToSupabase(caseData);
        writeAuditLog(existing ? '修改案件' : '新增案件', caseData);
        renderAllSections();
        closeModal('editCaseModal');
    } finally {
        isBatchBusy = false;
    }
}

function openGoogleMap() {
    const address = document.getElementById('edit-case-address')?.value.trim() || '';
    if (address) {
        window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`, '_blank', 'noopener,noreferrer');
    } else {
        alert('請先輸入案件地址！');
    }
}

// ==========================================
// 4. 土地基本資料模組 (land-basic.js，安全 DOM 刪除與防洗白)
// ==========================================
let landRowCount = 0;

function addLandRow(data = {}) {
    landRowCount++;
    const rowId = `land-row-${landRowCount}`;
    const html = `
        <div id="${rowId}" class="grid grid-cols-[1fr_1fr_1.2fr_0.9fr_0.9fr_1.2fr_0.9fr_0.9fr_1fr_32px] gap-2 bg-white p-2 rounded-lg border border-stone-200 shadow-2xs items-center text-xs">
            <input type="text" value="${escapeHtml(data.number || '')}" placeholder="例：0899-0000" class="land-number w-full px-2 py-1 border border-stone-300 rounded-lg focus:outline-none focus:border-[#C59B63]">
            <input type="text" value="${escapeHtml(data.regDate || '')}" placeholder="例：112/05/20" class="land-reg-date w-full px-2 py-1 border border-stone-300 rounded-lg focus:outline-none focus:border-[#C59B63]">
            <select class="land-zone-type w-full px-2 py-1 border border-stone-300 rounded-lg bg-white focus:outline-none focus:border-[#C59B63]">
                <option value="都計使用分區" ${data.zoneType === '都計使用分區' ? 'selected' : ''}>都計使用分區</option>
                <option value="非都使用地類別" ${data.zoneType === '非都使用地類別' ? 'selected' : ''}>非都使用地類別</option>
            </select>
            <input type="text" value="${escapeHtml(data.landType || '')}" placeholder="例：建築用地" class="land-type w-full px-2 py-1 border border-stone-300 rounded-lg focus:outline-none focus:border-[#C59B63]">
            <input type="number" value="${escapeHtml(data.area ?? '')}" step="0.01" min="0" placeholder="0.00" oninput="window.calculateLandTotals()" class="land-area-input w-full px-2 py-1 border border-stone-300 rounded-lg font-mono focus:outline-none focus:border-[#C59B63]">
            <div class="flex items-center gap-0.5">
                <input type="number" value="${escapeHtml(data.num ?? 1)}" min="1" oninput="window.calculateLandTotals()" class="land-num-input w-full px-1 py-1 border border-stone-300 rounded-lg text-center font-mono focus:outline-none focus:border-[#C59B63]">
                <span>/</span>
                <input type="number" value="${escapeHtml(data.den ?? 1)}" min="1" oninput="window.calculateLandTotals()" class="land-den-input w-full px-1 py-1 border border-stone-300 rounded-lg text-center font-mono focus:outline-none focus:border-[#C59B63]">
            </div>
            <input type="text" readonly class="land-sqm-output w-full px-2 py-1 bg-stone-100 border border-stone-200 rounded-lg font-mono font-bold text-stone-700">
            <input type="text" readonly class="land-ping-output w-full px-2 py-1 bg-stone-100 border border-stone-200 rounded-lg font-mono font-bold text-emerald-700">
            <input type="text" value="${escapeHtml(data.rights || '')}" placeholder="他項權利" class="land-rights w-full px-2 py-1 border border-stone-300 rounded-lg focus:outline-none focus:border-[#C59B63]">
            <button type="button" onclick="this.parentElement?.remove(); window.calculateLandTotals();" class="text-stone-400 hover:text-rose-600 cursor-pointer flex justify-center bg-transparent border-0"><i class="fa-solid fa-trash-can"></i></button>
        </div>
    `;
    const container = document.getElementById('land-rows-container');
    if (container) {
        container.insertAdjacentHTML('beforeend', html);
        calculateLandTotals();
    }
}

function calculateLandTotals() {
    let totalArea = 0, totalSqm = 0;
    document.querySelectorAll('#land-rows-container > div').forEach(row => {
        const areaVal = parseFloat(row.querySelector('.land-area-input')?.value || 0);
        const numVal = parseFloat(row.querySelector('.land-num-input')?.value || 1);
        const denVal = parseFloat(row.querySelector('.land-den-input')?.value || 1);
        const sqm = areaVal * (numVal / (denVal <= 0 ? 1 : denVal));
        const ping = sqm * 0.3025;

        const sqmOut = row.querySelector('.land-sqm-output');
        const pingOut = row.querySelector('.land-ping-output');
        if (sqmOut) sqmOut.value = sqm.toFixed(2);
        if (pingOut) pingOut.value = ping.toFixed(2);

        totalArea += areaVal;
        totalSqm += sqm;
    });

    setElText('sum-area', `${totalArea.toFixed(2)} ㎡`);
    setElText('sum-area-ping', `${(totalArea * 0.3025).toFixed(2)} 坪`);
    setElText('sum-sqm', `${totalSqm.toFixed(2)} ㎡`);
    setElText('sum-ping', `${(totalSqm * 0.3025).toFixed(2)} 坪`);
}

function openLandModal() {
    openModalSafe('land-modal');
    const container = document.getElementById('land-rows-container');
    if (container && container.children.length === 0) addLandRow();
}

function closeLandModal() { closeModal('land-modal'); }

// ==========================================
// 5. 土地變更評估與回饋金試算
// ==========================================
function openLandChangeModal() { openModalSafe('land-change-modal'); }
function closeLandChangeModal() { closeModal('land-change-modal'); }

function calcFactoryArea(input) {
    const parent = input.closest('.factory-area-row') || input.parentElement?.parentElement;
    if (!parent) return;
    const sqm = parseFloat(input.value) || 0;
    const pingInput = parent.querySelector('.factory-ping');
    if (pingInput) pingInput.value = sqm > 0 ? `${(sqm * 0.3025).toFixed(2)} 坪` : '';
}

function calcPing(inputEl, outputId) {
    const val = parseFloat(inputEl.value || 0);
    const target = document.getElementById(outputId);
    if (target) target.value = `${(val * 0.3025).toFixed(2)} 坪`;
}

function addFeedbackRow(data = {}) {
    const container = document.getElementById('feedback-rows-container');
    if (!container) return;

    const html = `
        <div class="feedback-row grid grid-cols-[1.5fr_1fr_1fr_1.2fr_1.2fr_32px] gap-2 items-center bg-white p-2 rounded-lg border border-stone-200 shadow-2xs text-xs min-w-[580px]">
            <input type="text" value="${escapeHtml(data.landNo || '')}" placeholder="例：頂番段123地號" class="px-2 py-1 border border-stone-300 rounded-lg focus:outline-none focus:border-[#C59B63]">
            <input type="number" step="0.01" value="${escapeHtml(data.area ?? '')}" placeholder="面積(㎡)" oninput="window.calcFeedbackTotal()" class="fb-area px-2 py-1 border border-stone-300 rounded-lg font-mono focus:outline-none focus:border-[#C59B63]">
            <input type="number" step="0.01" value="${escapeHtml(data.price ?? '')}" placeholder="公告現值" oninput="window.calcFeedbackTotal()" class="fb-price px-2 py-1 border border-stone-300 rounded-lg font-mono focus:outline-none focus:border-[#C59B63]">
            <select onchange="window.calcFeedbackTotal()" class="fb-zone px-2 py-1 border border-stone-300 rounded-lg bg-white font-medium focus:outline-none focus:border-[#C59B63]">
                <option value="都內" ${data.zone === '都內' ? 'selected' : ''}>都內 (×0.1)</option>
                <option value="非都" ${data.zone === '非都' ? 'selected' : ''}>非都 (×0.5)</option>
            </select>
            <span class="fb-result font-bold text-emerald-700 text-xs font-mono text-center">NT$ 0</span>
            <button type="button" onclick="this.closest('.feedback-row')?.remove(); window.calcFeedbackTotal();" class="text-stone-400 hover:text-rose-600 cursor-pointer flex justify-center p-1 transition rounded-lg hover:bg-rose-50 bg-transparent border-0" title="刪除">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
    calcFeedbackTotal();
}

function calcFeedbackTotal() {
    let grandTotal = 0;
    document.querySelectorAll('.feedback-row').forEach(row => {
        const area = parseFloat(row.querySelector('.fb-area')?.value) || 0;
        const price = parseFloat(row.querySelector('.fb-price')?.value) || 0;
        const zone = row.querySelector('.fb-zone')?.value;
        const subtotal = zone === '都內' ? area * price * 0.1 : (zone === '非都' ? area * price * 0.5 : 0);

        const resultSpan = row.querySelector('.fb-result');
        if (resultSpan) resultSpan.textContent = `NT$ ${Math.round(subtotal).toLocaleString()}`;
        grandTotal += subtotal;
    });
    setElText('feedback-grand-total', `NT$ ${Math.round(grandTotal).toLocaleString()}`);
}

function calcUrbanAltTotal() {
    const area = parseFloat(document.getElementById('urban-alt-area')?.value) || 0;
    const price = parseFloat(document.getElementById('urban-alt-price')?.value) || 0;
    const resultInput = document.getElementById('urban-alt-result');
    if (resultInput) resultInput.value = `NT$ ${Math.round(area * 0.3 * price * 0.5).toLocaleString()}`;
}

// ==========================================
// 6. 財務與多期款試算
// ==========================================
function calculateInstallments(contractAmount, percentages = [20, 20, 50, 10]) {
    let cleanAmount = typeof contractAmount === 'string'
        ? parseFloat(contractAmount.replace(/[^0-9.]/g, ''))
        : contractAmount;
    if (isNaN(cleanAmount)) cleanAmount = 0;
    return percentages.map(pct => Math.round(cleanAmount * ((pct || 0) / 100)));
}

function calculateQuoteTotals() {
    let totalQuote = 0, totalContract = 0, totalUntaxed = 0;
    document.querySelectorAll('#suppliers-rows-container > div').forEach(row => {
        totalQuote += parseFloat(row.querySelector('.supplier-amount')?.value) || 0;
        totalContract += parseFloat(row.querySelector('.supplier-contract')?.value) || 0;
        totalUntaxed += parseFloat(row.querySelector('.supplier-untaxed')?.value) || 0;
    });

    const elTotal = document.getElementById('calc-total-quote');
    const elTaxAfter = document.getElementById('calc-tax-after');
    const elContractTotal = document.getElementById('calc-total-contract');
    const elProfit = document.getElementById('calc-total-profit');

    if (elTotal) elTotal.value = `NT$ ${totalQuote.toLocaleString()}`;
    if (elTaxAfter) elTaxAfter.value = `NT$ ${Math.round(totalQuote * 1.05).toLocaleString()}`;
    if (elContractTotal) elContractTotal.value = `NT$ ${totalContract.toLocaleString()}`;
    if (elProfit) elProfit.value = `NT$ ${(totalContract - totalUntaxed).toLocaleString()}`;

    const manualContractAmount = parseFloat(document.getElementById('contract-amount')?.value) || 0;
    const pcts = [1, 2, 3, 4].map(i => parseFloat(document.getElementById(`quote-inst-${i}-pct`)?.value) || 0);
    const installmentValues = calculateInstallments(manualContractAmount, pcts);

    for (let i = 1; i <= 4; i++) {
        const valSpan = document.getElementById(`quote-inst-${i}-val`);
        if (valSpan) {
            valSpan.innerText = `NT$ ${installmentValues[i - 1].toLocaleString()}`;
            valSpan.className = pcts[i - 1] === 0
                ? 'text-xs text-stone-400 font-mono'
                : 'text-xs text-emerald-700 font-bold font-mono';
        }
    }
}

function addQuoteSupplierRow(data = {}) {
    const container = document.getElementById('suppliers-rows-container');
    if (!container) return;

    const rowId = 'supplier-row-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4);
    const html = `
        <div id="${rowId}" class="grid grid-cols-[1fr_1fr_1fr_1fr_1fr_1fr_32px] gap-3 items-center bg-stone-50 p-3 rounded-xl border border-stone-200">
            <input type="text" value="${escapeHtml(data.name || '')}" placeholder="供應商名稱" class="supplier-name w-full bg-white border border-stone-300 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#C59B63]">
            <input type="text" value="${escapeHtml(data.item || '')}" placeholder="施作項目" class="supplier-item w-full bg-white border border-stone-300 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#C59B63]">
            <input type="number" value="${escapeHtml(data.untaxed ?? '')}" placeholder="未稅價格" oninput="calculateQuoteTotals()" class="supplier-untaxed w-full bg-white border border-stone-300 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#C59B63] font-mono">
            <input type="number" value="${escapeHtml(data.amount ?? '')}" placeholder="報價金額" oninput="calculateQuoteTotals()" class="supplier-amount w-full bg-white border border-stone-300 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#C59B63] font-mono">
            <input type="number" value="${escapeHtml(data.contract ?? '')}" placeholder="簽約金額" oninput="calculateQuoteTotals()" class="supplier-contract w-full bg-white border border-stone-300 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#C59B63] font-mono text-rose-600 font-bold">
            <div class="flex items-center space-x-1.5">
                <input type="number" value="${escapeHtml(data.tax !== undefined ? data.tax : 5)}" oninput="calculateQuoteTotals()" class="supplier-tax w-14 bg-white border border-stone-300 rounded-xl px-2 py-1.5 text-xs text-center font-mono">
                <span class="text-[10px] text-stone-500 font-bold">稅%</span>
            </div>
            <div class="flex justify-center">
                <button type="button" onclick="this.closest('[id]')?.remove(); calculateQuoteTotals();" class="text-stone-400 hover:text-rose-600 cursor-pointer transition bg-transparent border-0">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
    calculateQuoteTotals();
}

// ==========================================
// 7. 保存登記建物模組
// ==========================================
function openRegisteredBuildingModal() {
    openModalSafe('registered-building-modal');
    const container = document.getElementById('reg-building-rows-container');
    if (container && container.children.length === 0) addRegBuildingRow();
}

function closeRegisteredBuildingModal() { closeModal('registered-building-modal'); }

function addRegBuildingRow(data = {}) {
    const container = document.getElementById('reg-building-rows-container');
    if (!container) return;
    const rowId = 'reg-bld-' + Date.now() + Math.random().toString(36).substr(2, 5);

    const html = `
        <div id="${rowId}" class="grid grid-cols-[1fr_1.2fr_1fr_1fr_0.9fr_1fr_0.9fr_0.9fr_32px] gap-2 bg-white p-2 rounded-lg border border-slate-200 shadow-sm items-center text-xs">
            <input type="text" value="${escapeHtml(data.bldNo || '')}" placeholder="例：1234建號" class="reg-bld-no w-full px-2 py-1 border rounded-lg">
            <input type="text" value="${escapeHtml(data.location || '')}" placeholder="例：仁武路100號" class="reg-bld-location w-full px-2 py-1 border rounded-lg">
            <input type="text" value="${escapeHtml(data.purpose || '')}" placeholder="例：廠房" class="reg-bld-purpose w-full px-2 py-1 border rounded-lg">
            <input type="text" value="${escapeHtml(data.regDate || '')}" placeholder="例：112/05/20" class="reg-bld-date w-full px-2 py-1 border rounded-lg">
            <input type="number" step="0.01" min="0" value="${escapeHtml(data.area ?? '')}" placeholder="0.00" oninput="window.calculateRegBuildingTotals()" class="reg-bld-area w-full px-2 py-1 border rounded-lg font-mono">
            <input type="text" value="${escapeHtml(data.rights || '')}" placeholder="1 / 1" oninput="window.calculateRegBuildingTotals()" class="reg-bld-rights w-full px-2 py-1 border rounded-lg text-center font-mono">
            <input type="text" readonly class="reg-bld-sqm w-full px-2 py-1 bg-slate-100 border rounded-lg font-mono font-bold">
            <input type="text" readonly class="reg-bld-ping w-full px-2 py-1 bg-slate-100 border rounded-lg font-mono font-bold">
            <button type="button" onclick="this.parentElement?.remove(); window.calculateRegBuildingTotals();" class="text-slate-400 hover:text-rose-600 cursor-pointer flex justify-center bg-transparent border-0"><i class="fa-solid fa-trash-can"></i></button>
        </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
    calculateRegBuildingTotals();
}

function calculateRegBuildingTotals() {
    let totalArea = 0, totalSqm = 0;
    document.querySelectorAll('#reg-building-rows-container > div').forEach(row => {
        const areaVal = parseFloat(row.querySelector('.reg-bld-area')?.value) || 0;
        const rightsStr = row.querySelector('.reg-bld-rights')?.value || '1/1';
        let ratio = 1;
        if (rightsStr.includes('/')) {
            const parts = rightsStr.split('/');
            const num = parseFloat(parts[0]) || 1;
            const den = parseFloat(parts[1]) || 1;
            ratio = den > 0 ? num / den : 1;
        } else {
            ratio = parseFloat(rightsStr) || 1;
        }
        const sqm = areaVal * ratio;
        const ping = sqm * 0.3025;
        const sqmOut = row.querySelector('.reg-bld-sqm');
        const pingOut = row.querySelector('.reg-bld-ping');
        if (sqmOut) sqmOut.value = sqm.toFixed(2);
        if (pingOut) pingOut.value = ping.toFixed(2);
        totalArea += areaVal;
        totalSqm += sqm;
    });
    setElText('sum-reg-area', `${totalArea.toFixed(2)} ㎡`);
    setElText('sum-reg-sqm', `${totalSqm.toFixed(2)} ㎡`);
    setElText('sum-reg-ping', `${(totalSqm * 0.3025).toFixed(2)} 坪`);
}

// ==========================================
// 8. 未保存登記建物模組
// ==========================================
function openUnregisteredBuildingModal() {
    openModalSafe('unregistered-building-modal');
    const container = document.getElementById('unreg-building-rows-container');
    if (container && container.children.length === 0) addUnregBuildingRow();
}

function closeUnregisteredBuildingModal() { closeModal('unregistered-building-modal'); }

function addUnregBuildingRow(data = {}) {
    const container = document.getElementById('unreg-building-rows-container');
    if (!container) return;
    const rowId = 'unreg-bld-' + Date.now() + Math.random().toString(36).substr(2, 5);

    const html = `
        <div id="${rowId}" class="grid grid-cols-[1.5fr_1fr_1fr_1fr_1.5fr_32px] gap-2 bg-white p-2 rounded-lg border border-slate-200 shadow-sm items-center text-xs">
            <input type="text" value="${escapeHtml(data.purpose || '')}" placeholder="例：廠房後方鐵皮增建" class="unreg-purpose w-full px-2 py-1 border rounded-lg">
            <input type="text" value="${escapeHtml(data.year || '')}" placeholder="例：2015年" class="unreg-year w-full px-2 py-1 border rounded-lg">
            <input type="number" step="0.01" min="0" value="${escapeHtml(data.sqm ?? '')}" placeholder="0.00" oninput="window.calculateUnregBuildingTotals()" class="unreg-sqm-input w-full px-2 py-1 border rounded-lg font-mono">
            <input type="text" readonly class="unreg-ping-output w-full px-2 py-1 bg-slate-100 border rounded-lg font-mono font-bold">
            <input type="text" value="${escapeHtml(data.note || '')}" placeholder="例：倉儲使用 / 可補照" class="unreg-note w-full px-2 py-1 border rounded-lg">
            <button type="button" onclick="this.parentElement?.remove(); window.calculateUnregBuildingTotals();" class="text-slate-400 hover:text-rose-600 cursor-pointer flex justify-center bg-transparent border-0"><i class="fa-solid fa-trash-can"></i></button>
        </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
    calculateUnregBuildingTotals();
}

function calculateUnregBuildingTotals() {
    let totalSqm = 0;
    document.querySelectorAll('#unreg-building-rows-container > div').forEach(row => {
        const sqm = parseFloat(row.querySelector('.unreg-sqm-input')?.value) || 0;
        const pingOut = row.querySelector('.unreg-ping-output');
        if (pingOut) pingOut.value = sqm > 0 ? (sqm * 0.3025).toFixed(2) : '';
        totalSqm += sqm;
    });
    setElText('sum-unreg-sqm', `${totalSqm.toFixed(2)} ㎡`);
    setElText('sum-unreg-ping', `${(totalSqm * 0.3025).toFixed(2)} 坪`);
}

// ==========================================
// 9. 太陽能試算模組
// ==========================================
const DEFAULT_SOLAR_PANEL_WATT = 590;
const DEFAULT_TAIPOWER_PRICE = 4.5;

function openSolarModal() {
    openModalSafe('solar-modal');
    calculateSolarAll();
}

function closeSolarModal() { closeModal('solar-modal'); }

function toggleSolarRefModal(show) {
    if (show) openModalSafe('solar-ref-modal');
    else closeModal('solar-ref-modal');
}

function calculateSolarAll() {
    try {
        const panelWatt = parseFloat(document.getElementById('solar-panel-watt')?.value || DEFAULT_SOLAR_PANEL_WATT);
        const taipowerPrice = parseFloat(document.getElementById('solar-taipower-price')?.value || DEFAULT_TAIPOWER_PRICE);

        const roofPing = parseFloat(document.getElementById('solar-roof-ping')?.value || 0);
        const dailyGen = (roofPing / 1.5) * (panelWatt / 1000) * 4;
        const monthlyGen = dailyGen * 30;
        const annualGen = dailyGen * 365;
        const annualRev = annualGen * taipowerPrice;
        const monthlyRev = annualGen > 0 ? (annualRev / 12) : 0;

        const estB = annualRev * 0.06;
        const estC = (parseFloat(document.getElementById('solar-est-rent-ping')?.value || 0)) * (parseFloat(document.getElementById('solar-est-rent-unit-price')?.value || 0)) * 12;
        const estD = annualGen * (parseFloat(document.getElementById('solar-est-green-price')?.value || 0));
        const estTotalRev = annualRev + estB + (estC > 0 ? estC : 0) + (estD > 0 ? estD : 0);

        setElText('res-solar-daily-gen', `${dailyGen.toFixed(1)} 度`);
        setElText('res-solar-monthly-gen', `${Math.round(monthlyGen).toLocaleString()} 度`);
        setElText('res-solar-annual-gen', `${Math.round(annualGen).toLocaleString()} 度`);
        setElText('res-solar-monthly-rev', `NT$ ${Math.round(monthlyRev).toLocaleString()}`);
        setElText('res-solar-annual-rev', `NT$ ${Math.round(annualRev).toLocaleString()}`);
        setElText('res-solar-est-b', `NT$ ${Math.round(estB).toLocaleString()}`);
        setElText('res-solar-est-c', `NT$ ${Math.round(estC).toLocaleString()}`);
        setElText('res-solar-est-d', `NT$ ${Math.round(estD).toLocaleString()}`);
        setElText('res-solar-est-total', `NT$ ${Math.round(estTotalRev).toLocaleString()}`);

        const panelCount = parseFloat(document.getElementById('solar-panel-count')?.value || 0);
        const calcAnnualGen = panelCount > 0 ? (panelCount * panelWatt / 1000 * 4 * 365) : 0;
        const calcAnnualRev = calcAnnualGen * taipowerPrice;
        const calcB = calcAnnualRev * 0.06;
        const calcC = (parseFloat(document.getElementById('solar-rent-ping')?.value || 0)) * (parseFloat(document.getElementById('solar-rent-unit-price')?.value || 0)) * 12;
        const calcD = calcAnnualGen * (parseFloat(document.getElementById('solar-green-price')?.value || 0));
        const totalRev = calcAnnualRev + calcB + (calcC > 0 ? calcC : 0) + (calcD > 0 ? calcD : 0);

        const totalCost = parseFloat(document.getElementById('solar-total-cost')?.value || 0);
        const paybackYears = (totalRev > 0 && totalCost > 0) ? (totalCost / totalRev) : 0;

        setElText('res-solar-calc-a', `NT$ ${Math.round(calcAnnualRev).toLocaleString()}`);
        setElText('res-solar-calc-b', `NT$ ${Math.round(calcB).toLocaleString()}`);
        setElText('res-solar-calc-c', `NT$ ${Math.round(calcC).toLocaleString()}`);
        setElText('res-solar-calc-d', `NT$ ${Math.round(calcD).toLocaleString()}`);
        setElText('res-solar-total-rev', `NT$ ${Math.round(totalRev).toLocaleString()}`);
        setElText('res-solar-payback-years', (paybackYears > 0 && isFinite(paybackYears)) ? `${paybackYears.toFixed(1)} 年` : '0.0 年');
    } catch (error) {
        console.error('太陽能試算執行異常已被安全攔截：', error);
    }
}

// ==========================================
// 10. 掛載所有函式至全域 window
// ==========================================
window.escapeHtml = escapeHtml;
window.closeModal = closeModal;
window.renderCaseManagementView = renderCaseManagementView;
window.renderAllSections = renderAllSections;
window.refreshCasesFromCloud = refreshCasesFromCloud;
window.toggleSelectAll = toggleSelectAll;
window.batchTransferCases = batchTransferCases;
window.batchDeleteCases = batchDeleteCases;
window.filterCases = filterCases;

window.openAddCaseModal = openAddCaseModal;
window.saveNewCase = saveNewCase;
window.openGoogleMap = openGoogleMap;

window.addLandRow = addLandRow;
window.calculateLandTotals = calculateLandTotals;
window.openLandModal = openLandModal;
window.closeLandModal = closeLandModal;

window.openLandChangeModal = openLandChangeModal;
window.closeLandChangeModal = closeLandChangeModal;
window.calcFactoryArea = calcFactoryArea;
window.calcPing = calcPing;
window.addFeedbackRow = addFeedbackRow;
window.calcFeedbackTotal = calcFeedbackTotal;
window.calcUrbanAltTotal = calcUrbanAltTotal;

window.splitPaymentSchedule = calculateInstallments;
window.calculateQuoteTotals = calculateQuoteTotals;
window.addQuoteSupplierRow = addQuoteSupplierRow;

window.openRegisteredBuildingModal = openRegisteredBuildingModal;
window.closeRegisteredBuildingModal = closeRegisteredBuildingModal;
window.addRegBuildingRow = addRegBuildingRow;
window.calculateRegBuildingTotals = calculateRegBuildingTotals;

window.openUnregisteredBuildingModal = openUnregisteredBuildingModal;
window.closeUnregisteredBuildingModal = closeUnregisteredBuildingModal;
window.addUnregBuildingRow = addUnregBuildingRow;
window.calculateUnregBuildingTotals = calculateUnregBuildingTotals;

window.openSolarModal = openSolarModal;
window.closeSolarModal = closeSolarModal;
window.toggleSolarRefModal = toggleSolarRefModal;
window.calculateSolarAll = calculateSolarAll;

console.log('睿立集團 ERP - 整合版 case-management.js (含 Supabase 同步與 6 大計算模組) 載入成功！');


// 恢復誤刪（軟刪除回收區）
function openDeletedCases() {
    document.getElementById('deleted-cases-modal')?.remove();
    const deleted = allCasesStore.filter(c => c.data?.deleted);
    const rows = deleted.length ? deleted.map(c => `
        <div class="flex items-center justify-between gap-3 py-2.5 border-b border-stone-100 text-xs">
            <div class="min-w-0">
                <div class="font-bold text-stone-800 truncate">${escapeHtml(c.name || c.clientName || '未命名案件')}</div>
                <div class="text-stone-500">${c.branch === 'RENWU' ? '仁武' : '總部'}・刪除於 ${escapeHtml((c.data.deletedAt || '').slice(0, 10))}</div>
            </div>
            <button type="button" onclick="restoreCase('${c.id}')" class="px-3 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-lg text-xs font-bold cursor-pointer shrink-0">恢復</button>
        </div>`).join('')
        : '<p class="text-xs text-stone-400 py-6 text-center m-0">沒有被刪除的案件</p>';
    document.body.insertAdjacentHTML('beforeend', `
        <div id="deleted-cases-modal" class="fixed inset-0 z-[96] flex items-center justify-center p-3 bg-black/60">
            <div class="bg-[#FAFAF8] rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-5">
                <div class="flex items-center justify-between mb-2">
                    <h3 class="text-sm font-bold m-0">恢復誤刪案件</h3>
                    <button type="button" onclick="document.getElementById('deleted-cases-modal').remove()" class="bg-transparent border-0 text-stone-500 cursor-pointer text-base">×</button>
                </div>
                ${rows}
            </div>
        </div>`);
}
async function restoreCase(id) {
    const c = allCasesStore.find(x => x.id === id);
    if (!c) return;
    c.data = { ...(c.data || {}), deleted: false };
    delete c.data.deletedAt;
    await upsertCaseToSupabase(c);
    writeAuditLog('恢復案件', c);
    renderAllSections();
    openDeletedCases();
}
window.openDeletedCases = openDeletedCases;
window.restoreCase = restoreCase;

// 匯入舊系統案件（本機 RUILI_SYSTEM_CASES_2026 或備份檔）
window.importOldCases = async function() {
    let old = null;
    try { old = JSON.parse(localStorage.getItem('RUILI_SYSTEM_CASES_2026') || 'null'); } catch(e) {}
    if (!Array.isArray(old) || !old.length) {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
        inp.onchange = async () => {
            try {
                const txt = await inp.files[0].text(); const j = JSON.parse(txt);
                let v = j?.local?.RUILI_SYSTEM_CASES_2026;
                if (typeof v === 'string') v = JSON.parse(v);
                if (Array.isArray(v)) doImportOldCases(v); else alert('備份檔裡找不到舊案件資料');
            } catch(e) { alert('讀取備份檔失敗：' + e.message); }
        };
        inp.click(); return;
    }
    doImportOldCases(old);
};
async function doImportOldCases(old) {
    const statusMap = { '案件評估':'EVALUATION', '簽約案件':'CONTRACTING', '已簽約':'CONTRACTING', '結案':'CLOSED', '廢件':'JUNK', '失敗':'FAILED' };
    const sourceMap = { '股東':'股東案件', '工廠健檢':'網站/臉書' };
    const existingIds = new Set(allCasesStore.map(c => String(c.id)));
    let added = 0, skipped = 0;
    for (const o of old) {
        const id = 'old-' + (o.id || (o.clientName + '-' + o.createdAt));
        if (existingIds.has(id)) { skipped++; continue; }
        const fields = {};
        [1,2,3,4].forEach(i => {
            if (o['pay'+i+'Date']) fields['inst-'+i+'-date'] = o['pay'+i+'Date'];
            if (o['pay'+i+'Percent']) fields['inst-'+i+'-pct'] = o['pay'+i+'Percent'];
            const pct = Number(o['pay'+i+'Percent']) || 0;
            if (pct && o.contractAmount) fields['inst-'+i+'-amt'] = Math.round(o.contractAmount * pct / 100);
        });
        if (o.referrer) fields['edit-case-referrer'] = o.referrer;
        const c = {
            id, branch: 'HQ',
            clientName: o.clientName || '',
            name: o.clientName || o.serviceItem || '舊案件',
            serviceDetail: o.serviceDetail || o.serviceItem || '',
            progressStatus: o.workProgress || o.status || '案件評估',
            sectionStatus: statusMap[o.status] || 'EVALUATION',
            quotePrice: Number(o.quoteAmount) || 0,
            contractPrice: Number(o.contractAmount) || 0,
            note: o.salesNote || '',
            data: { branch:'HQ', address:o.address||'', landNo:o.landNumber||'', description:o.caseDesc||'',
                source: sourceMap[o.caseSource] || o.caseSource || '其他', fields,
                oldImport: { landMaster:o.landMaster||'', landDetails:o.landDetails||null, caseCosts:o.caseCosts||null,
                    feedbackLands:o.feedbackLands||null, solarData:o.solarData||null, noSignReason:o.noSignReason||'',
                    registeredBuildings:o.registeredBuildings||null, unregisteredBuildings:o.unregisteredBuildings||null } }
        };
        await upsertCaseToSupabase(c);
        added++;
    }
    renderAllSections();
    alert('匯入完成：新增 ' + added + ' 筆，略過重複 ' + skipped + ' 筆（付款期程已一併帶入）');
}
