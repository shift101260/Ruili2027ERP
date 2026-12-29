// ==========================================
// 睿立集團 ERP - 自填支出模組 (js/expenses.js)
// ==========================================

const EXPENSE_CATEGORIES = [
    { name: '規費', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
    { name: '稅金', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
    { name: '交際費', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
    { name: '差旅費', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
    { name: '郵電費', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
    { name: '廣告費', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
    { name: '交通補貼', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    { name: '文具用品', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
    { name: '其他費用', badge: 'bg-stone-100 text-stone-700 border-stone-200' }
];

const EXPENSE_MEMBERS_ALL = ['楊裕憲', '陳宥騰', '鄭家承', '樊靖畇', '楊淯淳'];
let expenseViewBranch = null;
function myExpenseBranch() { return window.ruiliRole === 'renwu_staff' ? 'RENWU' : 'HQ'; }
function viewExpenseBranch() { return window.ruiliRole === 'renwu_staff' ? 'RENWU' : (expenseViewBranch || 'HQ'); }
function expenseMembers() { return viewExpenseBranch() === 'RENWU' ? ['鄭家承', '樊靖畇'] : EXPENSE_MEMBERS_ALL; }
function expenseStorageKey(year) { return 'ruili_expenses_' + year + (viewExpenseBranch() === 'RENWU' && window.ruiliRole !== 'renwu_staff' ? '_RENWU' : ''); }
window.switchExpenseBranch = function(br) {
    expenseViewBranch = br;
    __expSyncedOnce = false;
    if (!expenseMembers().includes(currentExpenseMember)) currentExpenseMember = expenseMembers()[0];
    renderExpensesModule();
};
const EXPENSE_MEMBERS = EXPENSE_MEMBERS_ALL;

const EXPENSE_YEARS_KEY = 'ruili_expenses_years_list';

// 讀取已建立的年度清單（預設只有 2027 年）
function getExpenseYears() {
    const raw = localStorage.getItem(EXPENSE_YEARS_KEY);
    if (!raw) {
        const defaultYears = [2027];
        localStorage.setItem(EXPENSE_YEARS_KEY, JSON.stringify(defaultYears));
        return defaultYears;
    }
    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map(Number).sort((a, b) => b - a);
        }
    } catch (e) {}
    return [2027];
}

// 儲存年度清單
function saveExpenseYears(years) {
    const uniqueSorted = [...new Set(years.map(Number))].sort((a, b) => b - a);
    localStorage.setItem(EXPENSE_YEARS_KEY, JSON.stringify(uniqueSorted));
    return uniqueSorted;
}

// 預設選取 2027 年
let currentExpenseYear = getExpenseYears()[0] || 2027;
let currentExpenseMember = '楊裕憲';

// 取得分類標籤樣式
function getCategoryBadgeClass(catName) {
    const found = EXPENSE_CATEGORIES.find(c => c.name === catName);
    return found ? found.badge : 'bg-stone-100 text-stone-700 border-stone-200';
}

// HTML 安全跳脫
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// 讀取該年度資料
function getExpenseData(year) {
    const storageKey = expenseStorageKey(year);
    const rawData = localStorage.getItem(storageKey);
    if (!rawData) {
        const defaultData = {};
        expenseMembers().forEach(m => { defaultData[m] = []; });
        localStorage.setItem(storageKey, JSON.stringify(defaultData));
        return defaultData;
    }
    const parsed = JSON.parse(rawData);
    expenseMembers().forEach(m => {
        if (!Array.isArray(parsed[m])) parsed[m] = [];
    });
    return parsed;
}

// 儲存該年度資料
function saveExpenseData(year, data) {
    localStorage.setItem(expenseStorageKey(year), JSON.stringify(data));
    expenseCloudUpsert(year, data).then(ok => { if (!ok) alert('支出雲端儲存失敗，請檢查網路後再操作一次。'); });
}
// ===== 雲端同步（Supabase expenses 表，每年一筆）=====
async function expenseCloudUpsert(year, data) {
    const sb = window.supabaseClient; if (!sb) return false;
    const br = viewExpenseBranch();
    const record = { id: 'expenses-' + year + '-' + br, year: Number(year), branch: br, data: data };
    const tries = [
        { id: record.id, branch: record.branch, data: record, updated_at: new Date().toISOString() },
        { id: record.id, branch: record.branch, data: record },
        { id: record.id, data: record },
        { id: record.id, payload: record },
        { id: record.id, record: record }
    ];
    for (const row of tries) { const { error } = await sb.from('expenses').upsert(row); if (!error) return true; }
    return false;
}
let __expSyncedOnce = false;
async function expenseCloudSync() {
    const sb = window.supabaseClient; if (!sb || window.__expSyncing) return;
    window.__expSyncing = true;
    try {
        const { data, error } = await sb.from('expenses').select('*');
        if (error || !data) return;
        const myBr = viewExpenseBranch();
        const cloud = data.map(r => { const rec = r.data || r.payload || r.record || r; if (rec && !rec.branch) rec.branch = r.branch || 'HQ'; return rec; }).filter(r => r && r.year && r.branch === myBr);
        const cloudYears = new Set(cloud.map(r => Number(r.year)));
        // 本機有、雲端沒有的年度補傳
        for (const y of getExpenseYears()) {
            if (!cloudYears.has(Number(y))) await expenseCloudUpsert(y, getExpenseData(y));
        }
        // 雲端資料寫回本機
        let changed = false;
        const years = new Set(getExpenseYears());
        for (const r of cloud) {
            const y = Number(r.year);
            if (!years.has(y)) { years.add(y); changed = true; }
            const localRaw = localStorage.getItem(expenseStorageKey(y));
            if (JSON.stringify(r.data) !== localRaw) { localStorage.setItem(expenseStorageKey(y), JSON.stringify(r.data)); changed = true; }
        }
        if (changed) { saveExpenseYears([...years]); renderExpensesModule(); }
    } catch(e) {}
    window.__expSyncing = false;
}


// 新增年度（例如 2028）
function addExpenseYear() {
    const years = getExpenseYears();
    const suggested = Math.max(...years) + 1;
    const input = prompt('請輸入要新增的年度（例如：2028）：', String(suggested));
    if (!input) return;

    const newYear = Number(input.trim());
    if (!Number.isInteger(newYear) || newYear < 2000 || newYear > 2100) {
        alert('請輸入有效的西元年份（例如 2028）');
        return;
    }

    if (!years.includes(newYear)) {
        years.push(newYear);
        saveExpenseYears(years);
    }

    currentExpenseYear = newYear;
    renderExpensesModule();
}

// 刪除目前選取的年度
function deleteExpenseYear() {
    const years = getExpenseYears();
    if (years.length <= 1) {
        alert('系統至少需保留一個年度檔案，無法刪除最後一個年度。');
        return;
    }

    const targetYear = Number(currentExpenseYear);
    if (!confirm(`確定要刪除「${targetYear} 年度」嗎？\n此動作將一併移除該年度所有成員的支出明細，且無法復原！`)) {
        return;
    }

    const updatedYears = years.filter(y => y !== targetYear);
    saveExpenseYears(updatedYears);
    localStorage.removeItem(`ruili_expenses_${targetYear}`);
    localStorage.removeItem(`ruili_expenses_${targetYear}_RENWU`);
    if (window.supabaseClient) {
        window.supabaseClient.from('expenses').delete().eq('id', 'expenses-' + targetYear + '-HQ');
        window.supabaseClient.from('expenses').delete().eq('id', 'expenses-' + targetYear + '-RENWU');
        window.supabaseClient.from('expenses').delete().eq('id', 'expenses-' + targetYear);
    }

    currentExpenseYear = updatedYears[0];
    renderExpensesModule();
}

// 一鍵匯出 PDF（開啟獨立 A4 排版視窗並叫出列印／另存 PDF）
function exportExpensesPdf() {
    const data = getExpenseData(currentExpenseYear);

    const memberTotals = {};
    let grandTotal = 0;
    let totalItemsCount = 0;
    const categoryStats = {};

    expenseMembers().forEach(m => {
        const list = data[m] || [];
        let sum = 0;
        list.forEach(item => {
            const amt = Number(item.amount) || 0;
            sum += amt;
            const cat = item.category || '其他費用';
            if (!categoryStats[cat]) categoryStats[cat] = { count: 0, amount: 0 };
            categoryStats[cat].count += 1;
            categoryStats[cat].amount += amt;
            totalItemsCount += 1;
        });
        memberTotals[m] = sum;
        grandTotal += sum;
    });

    const sortedCategories = Object.entries(categoryStats).sort((a, b) => b[1].amount - a[1].amount);
    const currentList = data[currentExpenseMember] || [];
    const printTime = new Date().toLocaleString('zh-TW');

    const printWin = window.open('', '_blank', 'width=960,height=720');
    if (!printWin) {
        alert('瀏覽器阻擋了彈出視窗，請允許彈出視窗後再試一次。');
        return;
    }

    printWin.document.write(`
        <!DOCTYPE html>
        <html lang="zh-Hant">
        <head>
            <meta charset="UTF-8">
            <title>睿立集團｜${currentExpenseYear} 年度自填支出報表</title>
            <style>
                @page { size: A4; margin: 14mm; }
                body { font-family: -apple-system, BlinkMacSystemFont, "Noto Sans TC", "Microsoft JhengHei", sans-serif; color: #2C2A29; margin: 0; font-size: 12px; line-height: 1.5; }
                .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #C59B63; padding-bottom: 10px; margin-bottom: 16px; }
                .header h1 { margin: 0; font-size: 20px; color: #242321; }
                .header .meta { font-size: 11px; color: #6b6661; text-align: right; }
                .section-title { font-size: 13px; font-weight: 700; color: #242321; margin: 18px 0 8px; padding-left: 8px; border-left: 3px solid #C59B63; }
                .summary-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 12px; }
                .summary-card { border: 1px solid #E5E2DC; border-radius: 8px; padding: 8px 10px; background: #FAFAF8; }
                .summary-card.total { background: #242321; color: #fff; border-color: #242321; }
                .summary-card .label { font-size: 10px; color: #6b6661; }
                .summary-card.total .label { color: #d6d3d1; }
                .summary-card .val { font-size: 12px; font-weight: 700; margin-top: 2px; font-family: monospace; }
                .summary-card.total .val { color: #E5C18A; }
                table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px; }
                th, td { border: 1px solid #E5E2DC; padding: 6px 8px; text-align: left; }
                th { background: #F5F4F0; font-weight: 700; color: #44403c; }
                .text-right { text-align: right; font-family: monospace; }
                .text-center { text-align: center; }
                .checked-row { color: #a8a29e; text-decoration: line-through; }
                @media print { .no-print { display: none; } }
            </style>
        </head>
        <body>
            <div class="header">
                <div>
                    <h1>睿立集團｜${currentExpenseYear} 年度自填支出報表</h1>
                    <div style="font-size:11px; color:#6b6661; margin-top:2px;">目前檢視明細成員：${escapeHtml(currentExpenseMember)}</div>
                </div>
                <div class="meta">
                    匯出時間：${printTime}<br>
                    總筆數：${totalItemsCount} 筆
                </div>
            </div>

            <div class="section-title">一、個人與全體支出總覽</div>
            <div class="summary-grid">
                ${expenseMembers().map(m => `
                    <div class="summary-card">
                        <div class="label">${escapeHtml(m)}</div>
                        <div class="val">NT$ ${memberTotals[m].toLocaleString()}</div>
                    </div>
                `).join('')}
                <div class="summary-card total">
                    <div class="label">全體總支出</div>
                    <div class="val">NT$ ${grandTotal.toLocaleString()}</div>
                </div>
            </div>

            <div class="section-title">二、全體支出項目佔比分析</div>
            <table>
                <thead>
                    <tr>
                        <th>項目分類</th>
                        <th class="text-center" style="width:90px;">筆數</th>
                        <th class="text-right" style="width:140px;">金額 (NT$)</th>
                        <th class="text-right" style="width:90px;">佔比</th>
                    </tr>
                </thead>
                <tbody>
                    ${sortedCategories.length === 0 ? `
                        <tr><td colspan="4" class="text-center" style="color:#a8a29e;">當年度尚無支出紀錄</td></tr>
                    ` : sortedCategories.map(([cat, stat]) => {
                        const amtPct = grandTotal > 0 ? ((stat.amount / grandTotal) * 100).toFixed(1) : '0.0';
                        return `
                            <tr>
                                <td>${escapeHtml(cat)}</td>
                                <td class="text-center">${stat.count} 筆</td>
                                <td class="text-right">NT$ ${stat.amount.toLocaleString()}</td>
                                <td class="text-right">${amtPct}%</td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>

            <div class="section-title">三、${escapeHtml(currentExpenseMember)} ${currentExpenseYear} 年支出明細</div>
            <table>
                <thead>
                    <tr>
                        <th class="text-center" style="width:55px;">對帳</th>
                        <th style="width:95px;">日期</th>
                        <th style="width:90px;">項目分類</th>
                        <th class="text-right" style="width:110px;">金額</th>
                        <th>秘書備註說明</th>
                    </tr>
                </thead>
                <tbody>
                    ${currentList.length === 0 ? `
                        <tr><td colspan="5" class="text-center" style="color:#a8a29e;">尚無支出紀錄</td></tr>
                    ` : currentList.map(item => `
                        <tr class="${item.checked ? 'checked-row' : ''}">
                            <td class="text-center">${item.checked ? '✓' : ''}</td>
                            <td>${escapeHtml(item.date)}</td>
                            <td>${escapeHtml(item.category)}</td>
                            <td class="text-right">NT$ ${Number(item.amount).toLocaleString()}</td>
                            <td>${item.invoice ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold border ${item.invoice === '有發票' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-600 border-rose-200'}">${escapeHtml(item.invoice)}</span> ` : ''}${escapeHtml(item.note) || '-'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <script>
                window.onload = function() {
                    window.focus();
                    window.print();
                };
            <\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// 主渲染函式
function renderExpensesModule() {
    expenseCloudSync();
    const container = document.getElementById('view-content');
    if (!container) return;

    container.classList.add('tools-mode');

    const pageTitle = document.getElementById('page-title');
    if (pageTitle) pageTitle.innerText = '自填支出管理與分析';

    const years = getExpenseYears();
    if (!years.includes(Number(currentExpenseYear))) {
        currentExpenseYear = years[0];
    }

    const data = getExpenseData(currentExpenseYear);

    // 計算個人總額與全體總額
    const memberTotals = {};
    let grandTotal = 0;
    let totalItemsCount = 0;
    const categoryStats = {};

    expenseMembers().forEach(m => {
        const list = data[m] || [];
        let sum = 0;
        list.forEach(item => {
            const amt = Number(item.amount) || 0;
            sum += amt;
            const cat = item.category || '其他費用';
            if (!categoryStats[cat]) categoryStats[cat] = { count: 0, amount: 0 };
            categoryStats[cat].count += 1;
            categoryStats[cat].amount += amt;
            totalItemsCount += 1;
        });
        memberTotals[m] = sum;
        grandTotal += sum;
    });

    const currentList = data[currentExpenseMember] || [];
    const checkedCount = currentList.filter(i => i.checked).length;

    // 依金額高到低排序分類統計
    const sortedCategories = Object.entries(categoryStats).sort((a, b) => b[1].amount - a[1].amount);

    // 決定日期預設值：若選的是今年就帶今天，否則帶該年度 01-01
    const todayStr = new Date().toISOString().split('T')[0];
    const defaultDate = Number(currentExpenseYear) === new Date().getFullYear()
        ? todayStr
        : `${currentExpenseYear}-01-01`;

    container.innerHTML = `
        <div class="space-y-5 max-w-7xl mx-auto pb-12 w-full">

            <!-- 1. 頂部標題與年度切換列 -->
            <div class="bg-white border border-[#E5E2DC] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row justify-between sm:items-center gap-4 shadow-sm">
                <div class="flex items-center gap-3.5">
                    <div class="w-11 h-11 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center text-lg shrink-0">
                        <i class="fa-solid fa-receipt"></i>
                    </div>
                    <div>
                        <h2 class="text-[15px] font-bold text-[#2C2A29] m-0 whitespace-nowrap">自填支出管理</h2>
                    </div>
                    <select id="expense-year-select" onchange="switchExpenseYear(this.value)" class="px-3 py-2 bg-[#FAFAF8] border border-[#E5E2DC] rounded-xl text-xs font-mono font-bold text-[#2C2A29] focus:outline-none focus:border-[#C59B63] cursor-pointer shrink-0">
                        ${years.map(y => `<option value="${y}" ${Number(currentExpenseYear) === y ? 'selected' : ''}>${y} 年度</option>`).join('')}
                    </select>
                    <div>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                    ${window.ruiliRole !== 'renwu_staff' ? `<div class="flex rounded-xl border border-[#E5E2DC] overflow-hidden shrink-0">
                        <button type="button" onclick="switchExpenseBranch('HQ')" class="px-3 py-2 text-xs font-bold border-0 cursor-pointer whitespace-nowrap ${viewExpenseBranch() === 'HQ' ? 'bg-[#C59B63] text-white' : 'bg-[#FAFAF8] text-stone-600'}">總公司</button>
                        <button type="button" onclick="switchExpenseBranch('RENWU')" class="px-3 py-2 text-xs font-bold border-0 cursor-pointer whitespace-nowrap ${viewExpenseBranch() === 'RENWU' ? 'bg-[#C59B63] text-white' : 'bg-[#FAFAF8] text-stone-600'}">仁武</button>
                    </div>` : ''}
                    <button type="button" onclick="addExpenseYear()" class="px-3 py-2 bg-[#FAFAF8] hover:bg-[#FAF3E6] border border-[#E5E2DC] hover:border-[#C59B63] text-[#2C2A29] rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer">
                        <i class="fa-solid fa-plus text-[#C59B63] mr-1"></i>新增年度
                    </button>
                    <button type="button" onclick="deleteExpenseYear()" class="px-3 py-2 bg-white hover:bg-rose-50 border border-[#E5E2DC] hover:border-rose-300 text-stone-600 hover:text-rose-600 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer" title="刪除目前選取的年度">
                        <i class="fa-solid fa-trash-can mr-1"></i>刪除年度
                    </button>
                    <button type="button" onclick="exportExpensesPdf()" class="px-3.5 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold transition shadow-sm whitespace-nowrap cursor-pointer">
                        <i class="fa-solid fa-file-pdf mr-1"></i>匯出 PDF
                    </button>
                </div>
            </div>

            <!-- 2. 新增表單與明細列表 -->
            <div class="bg-white border border-[#E5E2DC] rounded-2xl p-4 sm:p-5 space-y-5 shadow-sm">
                <!-- 頁籤列 -->
                <div class="flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3.5 border-b border-stone-100">
                    <div class="flex items-center gap-2.5 flex-wrap">
                        <span class="px-2.5 py-1 bg-[#C59B63] text-white rounded-lg text-xs font-bold">${currentExpenseMember}</span>
                        <h3 class="text-sm font-bold text-[#2C2A29] m-0">${currentExpenseYear} 年支出明細</h3>
                        <span class="text-[11px] text-stone-400 font-mono">已對帳 ${checkedCount} / ${currentList.length} 筆</span>
                    </div>

                    <div class="w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                        <div class="flex items-center gap-1 bg-[#F5F4F0] p-1 rounded-xl w-max">
                            ${expenseMembers().map(m => `
                                <button type="button" onclick="switchExpenseMember('${m}')" class="px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap cursor-pointer border-0 ${currentExpenseMember === m ? 'bg-white text-[#2C2A29] shadow-sm' : 'bg-transparent text-stone-500 hover:text-[#2C2A29]'}">
                                    ${m}
                                </button>
                            `).join('')}
                        </div>
                    </div>
                </div>

                <!-- 新增表單 -->
                <form onsubmit="addExpenseItem(event)" class="bg-[#FAFAF8] border border-[#E5E2DC] rounded-2xl p-4 space-y-3">
                    <div class="text-xs font-bold text-[#2C2A29] flex items-center gap-1.5">
                        <i class="fa-solid fa-plus-circle text-[#C59B63]"></i>
                        <span>新增 ${currentExpenseMember} 支出紀錄</span>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                        <div class="lg:col-span-2">
                            <label class="block text-[11px] font-bold text-stone-500 mb-1">日期</label>
                            <input type="date" id="exp-input-date" value="${defaultDate}" required class="w-full box-border px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-mono text-[#2C2A29] focus:outline-none focus:border-[#C59B63]">
                        </div>

                        <div class="lg:col-span-2">
                            <label class="block text-[11px] font-bold text-stone-500 mb-1">項目分類</label>
                            <select id="exp-input-category" required class="w-full box-border px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-[#2C2A29] focus:outline-none focus:border-[#C59B63]">
                                ${EXPENSE_CATEGORIES.map(c => `<option value="${c.name}">${c.name}</option>`).join('')}
                            </select>
                        </div>

                        <div class="lg:col-span-2">
                            <label class="block text-[11px] font-bold text-stone-500 mb-1">金額 (NT$)</label>
                            <input type="number" id="exp-input-amount" min="1" placeholder="1500" required class="w-full box-border px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-mono font-bold text-[#2C2A29] focus:outline-none focus:border-[#C59B63]">
                        </div>

                        <div class="lg:col-span-6">
                            <label class="block text-[11px] font-bold text-stone-500 mb-1">秘書備註說明</label>
                            <div class="flex items-center gap-2">
                                <select id="exp-input-invoice" class="box-border px-2 py-2 bg-white border border-stone-200 rounded-xl text-xs shrink-0"><option>有發票</option><option>無發票</option></select>
                                <input type="text" id="exp-input-note" placeholder="例：案場名稱..." class="flex-1 min-w-0 box-border px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-[#2C2A29] focus:outline-none focus:border-[#C59B63]">
                                <button type="submit" class="px-4 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold transition shadow-sm whitespace-nowrap cursor-pointer shrink-0">
                                    <i class="fa-solid fa-plus mr-1"></i>新增
                                </button>
                            </div>
                        </div>
                    </div>
                </form>

                <!-- 明細表格 -->
                <div class="w-full overflow-x-auto border border-[#E5E2DC] rounded-xl">
                    <table class="w-full text-left text-xs border-collapse min-w-[560px]">
                        <thead>
                            <tr class="bg-[#F5F4F0] text-stone-500 border-b border-[#E5E2DC]">
                                <th class="p-3 font-bold w-14 text-center whitespace-nowrap">對帳</th>
                                <th class="p-3 font-bold w-28 whitespace-nowrap">日期</th>
                                <th class="p-3 font-bold w-28 whitespace-nowrap">項目分類</th>
                                <th class="p-3 font-bold w-32 text-right whitespace-nowrap">金額</th>
                                <th class="p-3 font-bold whitespace-nowrap">秘書備註說明</th>
                                <th class="p-3 font-bold w-16 text-center whitespace-nowrap">操作</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-stone-100 bg-white">
                            ${currentList.length === 0 ? `
                                <tr>
                                    <td colspan="6" class="py-10 text-center text-stone-400">
                                        <i class="fa-regular fa-folder-open text-xl mb-2 block text-stone-300"></i>
                                        目前 ${currentExpenseMember} 在 ${currentExpenseYear} 年尚無支出紀錄
                                    </td>
                                </tr>
                            ` : currentList.map((item, idx) => `
                                <tr class="transition ${item.checked ? 'bg-[#FAF8F4]' : 'hover:bg-stone-50'}">
                                    <td class="p-3 text-center whitespace-nowrap">
                                        <input type="checkbox" onchange="toggleExpenseCheck(${idx})" ${item.checked ? 'checked' : ''} class="w-4 h-4 rounded accent-[#C59B63] cursor-pointer">
                                    </td>
                                    <td class="p-3 font-mono whitespace-nowrap ${item.checked ? 'line-through text-stone-400' : 'text-stone-700'}">${escapeHtml(item.date)}</td>
                                    <td class="p-3 whitespace-nowrap">
                                        <span class="px-2.5 py-1 rounded-md text-[11px] font-bold border ${getCategoryBadgeClass(item.category)} inline-block">${escapeHtml(item.category)}</span>
                                    </td>
                                    <td class="p-3 font-mono font-bold text-right whitespace-nowrap ${item.checked ? 'text-stone-400' : 'text-emerald-700'}">NT$ ${Number(item.amount).toLocaleString()}</td>
                                    <td class="p-3 ${item.checked ? 'text-stone-400' : 'text-stone-600'}">${escapeHtml(item.note) || '-'}</td>
                                    <td class="p-3 text-center whitespace-nowrap">
                                        <button type="button" onclick="deleteExpenseItem(${idx})" class="bg-transparent border-0 text-stone-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 cursor-pointer transition" title="刪除">
                                            <i class="fa-solid fa-trash-can"></i>
                                        </button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- 3. 個人與全體支出總覽（放在全體支出項目佔比正上方） -->
            <div>
                <div class="flex items-center gap-2 mb-2.5 px-1">
                    <i class="fa-solid fa-chart-pie text-[#C59B63] text-xs"></i>
                    <h3 class="text-xs font-bold tracking-wider text-stone-500 m-0">${currentExpenseYear} 年度個人與全體支出總覽</h3>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    ${expenseMembers().map(m => {
                        const isActive = currentExpenseMember === m;
                        return `
                            <div onclick="switchExpenseMember('${m}')" class="rounded-2xl p-3.5 border transition-all duration-200 cursor-pointer hover:-translate-y-0.5 ${isActive ? 'bg-[#FAF3E6] border-[#C59B63] shadow-sm' : 'bg-white border-[#E5E2DC] hover:border-stone-300'}">
                                <div class="flex items-center justify-between text-xs mb-1.5">
                                    <span class="font-bold ${isActive ? 'text-[#A67C42]' : 'text-stone-600'}">${m}</span>
                                    <i class="fa-solid fa-user text-[10px] ${isActive ? 'text-[#C59B63]' : 'text-stone-300'}"></i>
                                </div>
                                <div class="text-sm sm:text-[15px] font-bold font-mono text-[#2C2A29]">
                                    NT$ ${memberTotals[m].toLocaleString()}
                                </div>
                            </div>
                        `;
                    }).join('')}

                    <div class="rounded-2xl p-3.5 border bg-[#242321] border-[#242321] text-white shadow-sm">
                        <div class="flex items-center justify-between text-xs text-stone-400 mb-1.5">
                            <span class="font-bold">全體總支出</span>
                            <i class="fa-solid fa-wallet text-[10px] text-[#C59B63]"></i>
                        </div>
                        <div class="text-sm sm:text-[15px] font-bold font-mono text-[#E5C18A]">
                            NT$ ${grandTotal.toLocaleString()}
                        </div>
                    </div>
                </div>
            </div>

            <!-- 4. 全體項目佔比分析 -->
            <div class="bg-white border border-[#E5E2DC] rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
                <div class="flex items-center justify-between pb-3 border-b border-stone-100">
                    <div class="flex items-center gap-2">
                        <i class="fa-solid fa-chart-bar text-sky-600"></i>
                        <h3 class="text-sm font-bold text-[#2C2A29] m-0">${currentExpenseYear} 年度全體支出項目佔比</h3>
                    </div>
                    <span class="text-xs text-stone-400 font-mono">總筆數：${totalItemsCount} 筆</span>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    ${sortedCategories.length === 0 ? `
                        <div class="col-span-full text-center py-6 text-stone-400 text-xs">當年度尚無支出紀錄可供分析</div>
                    ` : sortedCategories.map(([cat, stat]) => {
                        const countPct = totalItemsCount > 0 ? ((stat.count / totalItemsCount) * 100).toFixed(1) : '0.0';
                        const amtPct = grandTotal > 0 ? ((stat.amount / grandTotal) * 100).toFixed(1) : '0.0';
                        return `
                            <div class="p-3.5 bg-[#FAFAF8] rounded-xl border border-[#E5E2DC] space-y-2">
                                <div class="flex justify-between items-center text-xs gap-2">
                                    <span class="px-2 py-0.5 rounded-md font-bold border ${getCategoryBadgeClass(cat)}">${escapeHtml(cat)}</span>
                                    <span class="font-mono text-[#2C2A29] font-bold">NT$ ${stat.amount.toLocaleString()}</span>
                                </div>
                                <div class="w-full bg-stone-200/80 h-2 rounded-full overflow-hidden">
                                    <div class="bg-[#C59B63] h-full rounded-full transition-all duration-500" style="width: ${amtPct}%"></div>
                                </div>
                                <div class="flex justify-between text-[11px] text-stone-400 font-mono">
                                    <span>${stat.count} 筆（${countPct}%）</span>
                                    <span class="font-bold text-[#A67C42]">${amtPct}%</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>

        </div>
    `;
}

// 切換年度
function switchExpenseYear(year) {
    currentExpenseYear = Number(year);
    renderExpensesModule();
}

// 切換成員
function switchExpenseMember(member) {
    currentExpenseMember = member;
    renderExpensesModule();
}

// 新增單筆支出
function addExpenseItem(event) {
    event.preventDefault();

    const date = document.getElementById('exp-input-date').value;
    const category = document.getElementById('exp-input-category').value;
    const amount = Number(document.getElementById('exp-input-amount').value);
    const note = document.getElementById('exp-input-note').value.trim();
    const invoice = document.getElementById('exp-input-invoice')?.value || '有發票';

    if (!date || !amount || amount <= 0) return;

    const data = getExpenseData(currentExpenseYear);
    data[currentExpenseMember].unshift({
        id: Date.now(),
        date,
        category,
        amount,
        invoice,
        note,
        checked: false
    });

    saveExpenseData(currentExpenseYear, data);
    renderExpensesModule();
}

// 切換對帳勾選狀態
function toggleExpenseCheck(index) {
    const data = getExpenseData(currentExpenseYear);
    if (data[currentExpenseMember] && data[currentExpenseMember][index]) {
        data[currentExpenseMember][index].checked = !data[currentExpenseMember][index].checked;
        saveExpenseData(currentExpenseYear, data);
        renderExpensesModule();
    }
}

// 刪除單筆支出
function deleteExpenseItem(index) {
    if (!confirm('確定要刪除此筆支出紀錄嗎？')) return;

    const data = getExpenseData(currentExpenseYear);
    if (data[currentExpenseMember]) {
        data[currentExpenseMember].splice(index, 1);
        saveExpenseData(currentExpenseYear, data);
        renderExpensesModule();
    }
}

// 掛載至全域 window
window.renderExpensesModule = renderExpensesModule;
window.switchExpenseYear = switchExpenseYear;
window.switchExpenseMember = switchExpenseMember;
window.addExpenseYear = addExpenseYear;
window.deleteExpenseYear = deleteExpenseYear;
window.exportExpensesPdf = exportExpensesPdf;
window.addExpenseItem = addExpenseItem;
window.toggleExpenseCheck = toggleExpenseCheck;
window.deleteExpenseItem = deleteExpenseItem;
