/**
 * 睿立集團 ERP｜支出管理模組 (expenses.js)
 * 支援：分店／分部篩選、新增／編輯／刪除支出、CSV 匯出、PDF 匯出、Supabase 同步
 */
(function () {
    const STORAGE_KEY = 'ruili_expenses_v1';
    let currentBranchFilter = 'ALL';
    let editingId = null;

    function escExp(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function loadExpenses() {
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
            return Array.isArray(raw) ? raw : [];
        } catch {
            return [];
        }
    }

    function saveExpenses(list) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    }

    function formatMoney(n) {
        const num = Number(n) || 0;
        return 'NT$ ' + num.toLocaleString('zh-TW');
    }

    async function syncExpenseToSupabase(action, payload) {
        const client = window.supabaseClient;
        if (!client) return;
        try {
            if (action === 'upsert') {
                await client.from('expenses').upsert(payload, { onConflict: 'id' });
            } else if (action === 'delete') {
                await client.from('expenses').delete().eq('id', payload.id);
            }
        } catch (err) {
            console.warn('[expenses] Supabase 同步略過或失敗:', err?.message || err);
        }
    }

    window.setExpenseBranchFilter = function (branch) {
        currentBranchFilter = branch || 'ALL';
        window.renderExpensesModule();
    };

    window.openExpenseModal = function (id) {
        const modal = document.getElementById('expenseModal');
        if (!modal) return;
        editingId = id || null;
        const found = id ? loadExpenses().find(x => x.id === id) : null;

        document.getElementById('exp-id').value = found?.id || '';
        document.getElementById('exp-date').value = found?.date || new Date().toISOString().slice(0, 10);
        document.getElementById('exp-branch').value = found?.branch || (window.currentModuleBranch === 'RENWU' ? 'RENWU' : 'HQ');
        document.getElementById('exp-category').value = found?.category || '行政雜支';
        document.getElementById('exp-title').value = found?.title || '';
        document.getElementById('exp-amount').value = found?.amount ?? '';
        document.getElementById('exp-payer').value = found?.payer || '';
        document.getElementById('exp-status').value = found?.status || '待對帳';
        document.getElementById('exp-note').value = found?.note || '';

        modal.classList.remove('hidden');
    };

    window.closeExpenseModal = function () {
        document.getElementById('expenseModal')?.classList.add('hidden');
        editingId = null;
    };

    window.saveExpenseItem = async function () {
        const title = (document.getElementById('exp-title')?.value || '').trim();
        const amount = Number(document.getElementById('exp-amount')?.value || 0);
        if (!title) return alert('請輸入支出項目名稱！');
        if (!Number.isFinite(amount) || amount < 0) return alert('請輸入正確的金額！');

        const id = editingId || (document.getElementById('exp-id')?.value || '').trim() || ('EXP-' + Date.now());
        const item = {
            id,
            date: document.getElementById('exp-date')?.value || new Date().toISOString().slice(0, 10),
            branch: document.getElementById('exp-branch')?.value || 'HQ',
            category: document.getElementById('exp-category')?.value || '行政雜支',
            title,
            amount,
            payer: (document.getElementById('exp-payer')?.value || '').trim(),
            status: document.getElementById('exp-status')?.value || '待對帳',
            note: (document.getElementById('exp-note')?.value || '').trim(),
            updated_at: new Date().toISOString()
        };

        const list = loadExpenses().filter(x => x.id !== id);
        list.unshift(item);
        saveExpenses(list);
        await syncExpenseToSupabase('upsert', item);

        window.closeExpenseModal();
        window.renderExpensesModule();
    };

    window.deleteExpenseItem = async function (id) {
        if (!confirm('確定要刪除此筆支出紀錄嗎？')) return;
        const list = loadExpenses().filter(x => x.id !== id);
        saveExpenses(list);
        await syncExpenseToSupabase('delete', { id });
        window.renderExpensesModule();
    };

    window.exportExpensesCsv = function () {
        const list = getFilteredExpenses();
        const headers = ['單號', '日期', '據點', '類別', '項目', '金額', '經手人', '狀態', '備註'];
        const rows = list.map(x => [
            x.id, x.date, x.branch, x.category, x.title, x.amount, x.payer, x.status, x.note
        ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));

        const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ruili-expenses-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    window.exportExpensesPdf = function () {
        const list = getFilteredExpenses();
        const total = list.reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
        const printWin = window.open('', '_blank', 'width=960,height=720');
        if (!printWin) return alert('請允許彈出式視窗以匯出支出報表。');

        const rowsHtml = list.map(x => `
            <tr>
                <td>${escExp(x.date)}</td>
                <td>${escExp(x.branch === 'RENWU' ? '仁武直營店' : '高雄總公司')}</td>
                <td>${escExp(x.category)}</td>
                <td>${escExp(x.title)}</td>
                <td style="text-align:right;font-family:monospace;">${escExp(formatMoney(x.amount))}</td>
                <td>${escExp(x.payer || '-')}</td>
                <td>${escExp(x.status || '-')}</td>
            </tr>
        `).join('');

        printWin.document.write(`
            <!doctype html>
            <html lang="zh-Hant">
            <head>
                <meta charset="utf-8">
                <title>睿立集團支出報表</title>
                <style>
                    body { font-family: "PingFang TC", "Microsoft JhengHei", sans-serif; padding: 24px; color: #2C2A29; }
                    h1 { font-size: 20px; margin: 0 0 8px; }
                    .meta { font-size: 12px; color: #666; margin-bottom: 16px; }
                    table { width: 100%; border-collapse: collapse; font-size: 12px; }
                    th, td { border: 1px solid #DDD6C7; padding: 8px 10px; }
                    th { background: #F5F1EA; text-align: left; }
                    .total { margin-top: 14px; font-size: 14px; font-weight: 700; text-align: right; }
                </style>
            </head>
            <body>
                <h1>睿立集團｜支出報表</h1>
                <div class="meta">篩選：${escExp(currentBranchFilter)}｜筆數：${list.length} 筆｜匯出時間：${escExp(new Date().toLocaleString('zh-TW'))}</div>
                <table>
                    <thead>
                        <tr><th>日期</th><th>據點</th><th>類別</th><th>項目</th><th>金額</th><th>經手人</th><th>狀態</th></tr>
                    </thead>
                    <tbody>${rowsHtml || '<tr><td colspan="7" style="text-align:center;">無資料</td></tr>'}</tbody>
                </table>
                <div class="total">合計：${escExp(formatMoney(total))}</div>
                <script>
                    window.onload = function () {
                        window.print();
                        window.onafterprint = function () { window.close(); };
                    };
                </script>
            </body>
            </html>
        `);
        printWin.document.close();
    };

    function getFilteredExpenses() {
        const list = loadExpenses();
        const kw = (document.getElementById('exp-search')?.value || '').trim().toLowerCase();
        return list.filter(x => {
            const matchBranch = currentBranchFilter === 'ALL' || x.branch === currentBranchFilter;
            const matchKw = !kw ||
                String(x.title || '').toLowerCase().includes(kw) ||
                String(x.category || '').toLowerCase().includes(kw) ||
                String(x.payer || '').toLowerCase().includes(kw);
            return matchBranch && matchKw;
        });
    }

    window.renderExpensesModule = function () {
        const vc = document.getElementById('view-content');
        if (!vc) return;
        vc.classList.remove('tools-mode');

        const all = loadExpenses();
        const filtered = getFilteredExpenses();
        const totalAll = all.reduce((s, x) => s + (Number(x.amount) || 0), 0);
        const totalFiltered = filtered.reduce((s, x) => s + (Number(x.amount) || 0), 0);
        const pendingCount = all.filter(x => x.status === '待對帳').length;

        vc.innerHTML = `
            <div class="space-y-4">
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div class="bg-white border border-[#E5E2DC] rounded-xl p-4">
                        <div class="text-[11px] text-stone-500 font-bold">累計支出總額</div>
                        <div class="text-lg font-bold text-[#2C2A29] mt-1 font-mono">${escExp(formatMoney(totalAll))}</div>
                    </div>
                    <div class="bg-white border border-[#E5E2DC] rounded-xl p-4">
                        <div class="text-[11px] text-stone-500 font-bold">目前篩選合計（${filtered.length} 筆）</div>
                        <div class="text-lg font-bold text-[#B38952] mt-1 font-mono">${escExp(formatMoney(totalFiltered))}</div>
                    </div>
                    <div class="bg-white border border-[#E5E2DC] rounded-xl p-4">
                        <div class="text-[11px] text-stone-500 font-bold">待對帳筆數</div>
                        <div class="text-lg font-bold text-rose-600 mt-1 font-mono">${pendingCount} 筆</div>
                    </div>
                </div>

                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-[#E5E2DC]">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        ${['ALL', 'HQ', 'RENWU'].map(b => {
                            const label = b === 'ALL' ? '全部據點' : (b === 'HQ' ? '高雄總公司' : '仁武直營店');
                            const active = currentBranchFilter === b;
                            return `<button type="button" data-exp-branch="${b}" class="px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${active ? 'bg-[#242321] text-white border-[#242321]' : 'bg-white text-stone-600 border-[#E5E2DC] hover:border-[#C59B63]'}">${label}</button>`;
                        }).join('')}
                    </div>
                    <div class="flex items-center gap-2 flex-wrap">
                        <input id="exp-search" placeholder="搜尋項目／類別／經手人..." class="px-3 py-1.5 border border-[#E5E2DC] rounded-xl text-xs bg-white focus:outline-none focus:border-[#C59B63]">
                        <button type="button" onclick="window.exportExpensesCsv()" class="px-3 py-1.5 bg-white hover:bg-stone-50 border border-[#E5E2DC] text-stone-700 rounded-xl text-xs font-bold cursor-pointer">匯出 CSV</button>
                        <button type="button" onclick="window.exportExpensesPdf()" class="px-3 py-1.5 bg-white hover:bg-stone-50 border border-[#E5E2DC] text-stone-700 rounded-xl text-xs font-bold cursor-pointer">匯出 PDF</button>
                        <button type="button" onclick="window.openExpenseModal()" class="px-3.5 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">+ 新增支出</button>
                    </div>
                </div>

                <div class="bg-white border border-[#E5E2DC] rounded-xl overflow-x-auto">
                    <table class="w-full text-xs border-collapse">
                        <thead>
                            <tr class="bg-[#F5F1EA] text-stone-700 border-b border-[#E5E2DC]">
                                <th class="p-3 text-left">日期</th>
                                <th class="p-3 text-left">據點</th>
                                <th class="p-3 text-left">類別</th>
                                <th class="p-3 text-left">項目</th>
                                <th class="p-3 text-right">金額</th>
                                <th class="p-3 text-left">經手人</th>
                                <th class="p-3 text-left">狀態</th>
                                <th class="p-3 text-right">操作</th>
                            </tr>
                        </thead>
                        <tbody id="exp-table-body">
                            ${filtered.length ? filtered.map(x => `
                                <tr class="border-b border-stone-100 hover:bg-[#FAFAF8]">
                                    <td class="p-3 font-mono whitespace-nowrap">${escExp(x.date)}</td>
                                    <td class="p-3 whitespace-nowrap">${escExp(x.branch === 'RENWU' ? '仁武直營店' : '高雄總公司')}</td>
                                    <td class="p-3 whitespace-nowrap">${escExp(x.category)}</td>
                                    <td class="p-3 font-bold text-[#2C2A29]">${escExp(x.title)}</td>
                                    <td class="p-3 text-right font-mono font-bold whitespace-nowrap">${escExp(formatMoney(x.amount))}</td>
                                    <td class="p-3 whitespace-nowrap">${escExp(x.payer || '-')}</td>
                                    <td class="p-3 whitespace-nowrap">
                                        <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${x.status === '已對帳' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}">${escExp(x.status || '待對帳')}</span>
                                    </td>
                                    <td class="p-3 text-right whitespace-nowrap space-x-1">
                                        <button type="button" data-exp-edit="${escExp(x.id)}" class="px-2.5 py-1 border border-[#E5E2DC] rounded-lg bg-white hover:bg-stone-100 text-stone-700 font-bold cursor-pointer">編輯</button>
                                        <button type="button" data-exp-del="${escExp(x.id)}" class="px-2.5 py-1 border-0 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold cursor-pointer">刪除</button>
                                    </td>
                                </tr>
                            `).join('') : `<tr><td colspan="8" class="p-10 text-center text-stone-400">尚無符合條件的支出紀錄</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>

            <div id="expenseModal" class="hidden fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]">
                <div class="bg-[#F8F7F4] border border-[#E5E2DC] rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
                    <div class="px-5 py-3.5 bg-[#242321] text-white flex items-center justify-between">
                        <h3 class="text-sm font-bold m-0">新增／編輯 支出紀錄</h3>
                        <button type="button" onclick="window.closeExpenseModal()" class="text-stone-400 hover:text-white bg-transparent border-0 cursor-pointer"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="p-5 space-y-3 text-xs">
                        <input type="hidden" id="exp-id">
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">日期</label>
                                <input type="date" id="exp-date" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white font-mono">
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">據點</label>
                                <select id="exp-branch" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                                    <option value="HQ">高雄總公司</option>
                                    <option value="RENWU">仁武直營店</option>
                                </select>
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">狀態</label>
                                <select id="exp-status" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                                    <option value="待對帳">待對帳</option>
                                    <option value="已對帳">已對帳</option>
                                </select>
                            </div>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">類別</label>
                                <input type="text" id="exp-category" placeholder="例：行政雜支、規費、差旅" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">金額 (TWD) *</label>
                                <input type="number" id="exp-amount" min="0" step="1" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white font-mono">
                            </div>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">項目名稱 *</label>
                                <input type="text" id="exp-title" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">經手人</label>
                                <input type="text" id="exp-payer" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                            </div>
                        </div>
                        <div>
                            <label class="block font-bold text-stone-600 mb-1">備註</label>
                            <textarea id="exp-note" rows="2" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white resize-y"></textarea>
                        </div>
                    </div>
                    <div class="px-5 py-3 bg-white border-t border-[#E5E2DC] flex justify-end gap-2">
                        <button type="button" onclick="window.closeExpenseModal()" class="px-4 py-2 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 bg-white cursor-pointer">取消</button>
                        <button type="button" onclick="window.saveExpenseItem()" class="px-5 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">儲存</button>
                    </div>
                </div>
            </div>
        `;

        if (!vc.dataset.expBound) {
            vc.dataset.expBound = '1';
            vc.addEventListener('input', (e) => {
                if (e.target?.id === 'exp-search') {
                    const currentSearch = e.target.value;
                    window.renderExpensesModule();
                    const nextInput = document.getElementById('exp-search');
                    if (nextInput) {
                        nextInput.focus();
                        nextInput.setSelectionRange(currentSearch.length, currentSearch.length);
                    }
                }
            });
            vc.addEventListener('click', (e) => {
                const branchBtn = e.target.closest('[data-exp-branch]');
                if (branchBtn) return window.setExpenseBranchFilter(branchBtn.dataset.expBranch);
                const editBtn = e.target.closest('[data-exp-edit]');
                if (editBtn) return window.openExpenseModal(editBtn.dataset.expEdit);
                const delBtn = e.target.closest('[data-exp-del]');
                if (delBtn) return window.deleteExpenseItem(delBtn.dataset.expDel);
            });
        }
    };
})();
