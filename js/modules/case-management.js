/**
 * 睿立集團 ERP｜案件管理模組 (case-management.js)
 * 支援：分店正規化、Supabase 同步、新增／編輯／刪除、左右側分欄排除已簽約與失敗案件
 */
(function () {
    const STORAGE_KEY = 'ruili_cases_v1';
    let casesCache = [];

    function escCase(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeBranch(branch) {
        const b = String(branch || '').trim().toUpperCase();
        if (b === 'RENWU' || b === '仁武' || b === '仁武直營店') return 'RENWU';
        return 'HQ';
    }

    function loadLocalCases() {
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
            return Array.isArray(raw) ? raw : [];
        } catch {
            return [];
        }
    }

    function saveLocalCases(list) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    }

    async function fetchCasesFromSupabase() {
        const local = loadLocalCases();
        const client = window.supabaseClient;
        if (!client) {
            casesCache = local;
            return casesCache;
        }
        try {
            const { data, error } = await client
                .from('cases')
                .select('*')
                .order('updated_at', { ascending: false });
            if (error || !Array.isArray(data)) {
                casesCache = local;
                return casesCache;
            }
            casesCache = data.map(row => ({
                ...row,
                branch: normalizeBranch(row.branch)
            }));
            saveLocalCases(casesCache);
            return casesCache;
        } catch {
            casesCache = local;
            return casesCache;
        }
    }

    window.initCaseModalDefaults = function () {
        const dateEl = document.getElementById('case-date');
        if (dateEl && !dateEl.value) {
            dateEl.value = new Date().toISOString().slice(0, 10);
        }
        const branchEl = document.getElementById('case-branch');
        if (branchEl) {
            branchEl.value = window.currentModuleBranch === 'RENWU' ? 'RENWU' : 'HQ';
        }
    };

    window.openCaseModal = function (id) {
        const modal = document.getElementById('editCaseModal');
        if (!modal) return;
        const found = id ? casesCache.find(c => c.id === id) : null;

        document.getElementById('case-id').value = found?.id || '';
        document.getElementById('case-date').value = found?.date || new Date().toISOString().slice(0, 10);
        document.getElementById('case-branch').value = normalizeBranch(found?.branch || window.currentModuleBranch || 'HQ');
        document.getElementById('case-no').value = found?.case_no || '';
        document.getElementById('case-name').value = found?.name || '';
        document.getElementById('case-status').value = found?.status || '洽談中';
        document.getElementById('case-amount').value = found?.amount ?? '';
        document.getElementById('case-note').value = found?.note || '';

        modal.classList.remove('hidden');
    };

    window.closeCaseModal = function () {
        document.getElementById('editCaseModal')?.classList.add('hidden');
    };

    window.saveCaseItem = async function () {
        const name = (document.getElementById('case-name')?.value || '').trim();
        if (!name) return alert('請輸入案件名稱！');

        const id = (document.getElementById('case-id')?.value || '').trim() || ('CASE-' + Date.now());
        const record = {
            id,
            date: document.getElementById('case-date')?.value || new Date().toISOString().slice(0, 10),
            branch: normalizeBranch(document.getElementById('case-branch')?.value || 'HQ'),
            case_no: (document.getElementById('case-no')?.value || '').trim(),
            name,
            status: document.getElementById('case-status')?.value || '洽談中',
            amount: Number(document.getElementById('case-amount')?.value || 0) || 0,
            note: (document.getElementById('case-note')?.value || '').trim(),
            updated_at: new Date().toISOString()
        };

        const next = [record, ...casesCache.filter(c => c.id !== id)];
        casesCache = next;
        saveLocalCases(next);

        const client = window.supabaseClient;
        if (client) {
            try {
                await client.from('cases').upsert(record, { onConflict: 'id' });
            } catch (err) {
                console.warn('[cases] Supabase 儲存失敗:', err?.message || err);
            }
        }

        window.closeCaseModal();
        window.renderCaseManagementView();
    };

    window.deleteCaseItem = async function (id) {
        if (!confirm('確定要刪除此筆案件嗎？')) return;
        casesCache = casesCache.filter(c => c.id !== id);
        saveLocalCases(casesCache);

        const client = window.supabaseClient;
        if (client) {
            try {
                await client.from('cases').delete().eq('id', id);
            } catch (err) {
                console.warn('[cases] Supabase 刪除失敗:', err?.message || err);
            }
        }
        window.renderCaseManagementView();
    };

    window.renderCaseManagementView = async function () {
        const vc = document.getElementById('view-content');
        if (!vc) return;
        vc.classList.remove('tools-mode');

        const list = await fetchCasesFromSupabase();
        const activeBranch = normalizeBranch(window.currentModuleBranch || 'HQ');
        const branchCases = list.filter(c => normalizeBranch(c.branch) === activeBranch);

        // 左側／進行中看板排除「已簽約」與「失敗」，避免客戶資料混淆
        const pipelineCases = branchCases.filter(c => c.status !== '已簽約' && c.status !== '失敗');
        const closedCases = branchCases.filter(c => c.status === '已簽約' || c.status === '失敗');

        vc.innerHTML = `
            <div class="space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-[#E5E2DC]">
                    <div class="flex items-center gap-2">
                        <h2 class="text-base font-bold text-[#2C2A29] m-0">案件管理（${activeBranch === 'RENWU' ? '仁武直營店' : '高雄總公司'}）</h2>
                        <span class="px-2 py-0.5 bg-[#F5F4F0] text-stone-600 rounded-full text-[11px] font-bold">${branchCases.length} 筆</span>
                    </div>
                    <button type="button" onclick="window.openCaseModal()" class="px-3.5 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">+ 新增案件</button>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-2.5">
                        <div class="text-xs font-bold text-[#5C4B33]">進行中案件（${pipelineCases.length}）</div>
                        ${pipelineCases.length ? pipelineCases.map(c => `
                            <div class="p-3 rounded-xl border border-[#E5E2DC] bg-[#FAFAF8] flex items-center justify-between gap-2">
                                <div class="min-w-0">
                                    <div class="font-bold text-sm text-[#2C2A29] truncate">${escCase(c.name)}</div>
                                    <div class="text-[11px] text-stone-500">${escCase(c.case_no || '無案號')}｜${escCase(c.status)}｜${escCase(c.date || '')}</div>
                                </div>
                                <div class="flex items-center gap-1.5 shrink-0">
                                    <button type="button" data-case-edit="${escCase(c.id)}" class="px-2.5 py-1 border border-[#E5E2DC] rounded-lg bg-white text-xs font-bold cursor-pointer">編輯</button>
                                    <button type="button" data-case-del="${escCase(c.id)}" class="px-2.5 py-1 border-0 rounded-lg bg-rose-50 text-rose-600 text-xs font-bold cursor-pointer">刪除</button>
                                </div>
                            </div>
                        `).join('') : '<div class="text-xs text-stone-400 py-6 text-center">目前無進行中案件</div>'}
                    </div>

                    <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-2.5">
                        <div class="text-xs font-bold text-stone-600">已簽約／結案封存（${closedCases.length}）</div>
                        ${closedCases.length ? closedCases.map(c => `
                            <div class="p-3 rounded-xl border border-[#E5E2DC] bg-stone-50 flex items-center justify-between gap-2">
                                <div class="min-w-0">
                                    <div class="font-bold text-sm text-stone-700 truncate">${escCase(c.name)}</div>
                                    <div class="text-[11px] text-stone-500">${escCase(c.status)}｜NT$ ${(Number(c.amount) || 0).toLocaleString('zh-TW')}</div>
                                </div>
                                <button type="button" data-case-edit="${escCase(c.id)}" class="px-2.5 py-1 border border-[#E5E2DC] rounded-lg bg-white text-xs font-bold cursor-pointer">檢視</button>
                            </div>
                        `).join('') : '<div class="text-xs text-stone-400 py-6 text-center">尚無封存案件</div>'}
                    </div>
                </div>
            </div>

            <div id="editCaseModal" class="hidden fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]">
                <div class="bg-[#F8F7F4] border border-[#E5E2DC] rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
                    <div class="px-5 py-3.5 bg-[#242321] text-white flex items-center justify-between">
                        <h3 class="text-sm font-bold m-0">新增／編輯 案件</h3>
                        <button type="button" onclick="window.closeCaseModal()" class="text-stone-400 hover:text-white bg-transparent border-0 cursor-pointer"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="p-5 space-y-3 text-xs">
                        <input type="hidden" id="case-id">
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">日期</label>
                                <input type="date" id="case-date" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white font-mono">
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">據點</label>
                                <select id="case-branch" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                                    <option value="HQ">高雄總公司</option>
                                    <option value="RENWU">仁武直營店</option>
                                </select>
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">狀態</label>
                                <select id="case-status" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                                    <option value="洽談中">洽談中</option>
                                    <option value="評估中">評估中</option>
                                    <option value="送件中">送件中</option>
                                    <option value="已簽約">已簽約</option>
                                    <option value="失敗">失敗</option>
                                </select>
                            </div>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">案號</label>
                                <input type="text" id="case-no" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">預估金額 (TWD)</label>
                                <input type="number" id="case-amount" min="0" step="1" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white font-mono">
                            </div>
                        </div>
                        <div>
                            <label class="block font-bold text-stone-600 mb-1">案件名稱 *</label>
                            <input type="text" id="case-name" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                        </div>
                        <div>
                            <label class="block font-bold text-stone-600 mb-1">備註</label>
                            <textarea id="case-note" rows="2" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white resize-y"></textarea>
                        </div>
                    </div>
                    <div class="px-5 py-3 bg-white border-t border-[#E5E2DC] flex justify-end gap-2">
                        <button type="button" onclick="window.closeCaseModal()" class="px-4 py-2 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 bg-white cursor-pointer">取消</button>
                        <button type="button" onclick="window.saveCaseItem()" class="px-5 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">儲存</button>
                    </div>
                </div>
            </div>
        `;

        if (!vc.dataset.caseBound) {
            vc.dataset.caseBound = '1';
            vc.addEventListener('click', (e) => {
                const editBtn = e.target.closest('[data-case-edit]');
                if (editBtn) return window.openCaseModal(editBtn.dataset.caseEdit);
                const delBtn = e.target.closest('[data-case-del]');
                if (delBtn) return window.deleteCaseItem(delBtn.dataset.caseDel);
            });
        }
    };
})();
