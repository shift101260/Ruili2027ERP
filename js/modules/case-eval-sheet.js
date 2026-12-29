/**
 * 睿立集團 ERP｜案件評估表（精品顧問級白金簡約排版）
 * 列印結構：
 *   第 1 頁：純淨封面（僅服務項目 + 直式案件名稱）
 *   第 2 頁：案件說明（完整保留 Word 10 個欄位，空白亦顯示；報價欄為白底金框方便手寫）
 *   第 3 頁起：現勘照片（每頁 2 張，自動排版）
 */
(function () {
    const STORAGE_KEY = 'ruili_case_eval_sheets_v1';

    function loadList() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); }
        catch { return []; }
    }

    function saveList(list) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    }

    function esc(s) {
        return String(s || '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function injectPrintStyle() {
        let style = document.getElementById('eval-sheet-print-style');
        if (!style) {
            style = document.createElement('style');
            style.id = 'eval-sheet-print-style';
            document.head.appendChild(style);
        }
        style.textContent = `
            .eval-a4-page {
                width: 210mm;
                height: 296mm;
                background: #FFFFFF;
                padding: 18mm 20mm;
                box-sizing: border-box;
                display: flex;
                flex-direction: column;
                overflow: hidden;
                position: relative;
                font-family: "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
                color: #2C2A29;
            }
            /* 封面直式標題（無任何雜線） */
            .eval-cover-title {
                writing-mode: vertical-rl;
                text-orientation: upright;
                font-size: 62px;
                font-weight: 700;
                letter-spacing: 0.42em;
                line-height: 1.45;
                color: #2C2A29;
                margin: 0 auto;
                border: none !important;
            }
            /* 第 2 頁頂部資訊格 */
            .eval-meta-grid {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 10px 14px;
                background: #FAF8F4;
                border: 1px solid #EAE4D9;
                border-radius: 10px;
                padding: 12px 16px;
            }
            .eval-meta-item {
                display: flex;
                flex-direction: column;
                gap: 3px;
            }
            .eval-meta-item.full {
                grid-column: 1 / -1;
                padding-top: 6px;
                border-top: 1px dashed #E2DACB;
            }
            .eval-meta-label {
                font-size: 10.5px;
                font-weight: 700;
                color: #9A7B4F;
                letter-spacing: 0.12em;
            }
            .eval-meta-value {
                font-size: 14px;
                font-weight: 600;
                color: #2C2A29;
                min-height: 20px;
            }
            /* 第 2 頁三大文字卡片 */
            .eval-section-card {
                flex: 1;
                min-height: 0;
                display: flex;
                flex-direction: column;
                border: 1px solid #EAE4D9;
                border-radius: 10px;
                overflow: hidden;
                background: #FFFFFF;
            }
            .eval-section-title {
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 7px 14px;
                background: #F5F1EA;
                border-bottom: 1px solid #EAE4D9;
                font-size: 12.5px;
                font-weight: 700;
                color: #5C4B33;
                letter-spacing: 0.1em;
            }
            .eval-section-dot {
                width: 6px;
                height: 6px;
                border-radius: 999px;
                background: #C59B63;
            }
            .eval-section-body {
                flex: 1;
                padding: 11px 15px;
                font-size: 13.5px;
                line-height: 1.7;
                color: #2C2A29;
                white-space: pre-wrap;
                background: #FFFFFF;
            }
            /* 底部報價欄（白底金框，方便代書手寫） */
            .eval-quote-bar {
                display: flex;
                justify-content: space-between;
                align-items: center;
                background: #FFFFFF;
                color: #2C2A29;
                border: 1.5px solid #C59B63;
                padding: 12px 18px;
                border-radius: 10px;
                min-height: 44px;
            }
            @page {
                size: A4 portrait;
                margin: 0;
            }
            @media print {
                html, body {
                    height: auto !important;
                    overflow: visible !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    background: #FFFFFF !important;
                    display: block !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }
                body.eval-printing > *:not(#eval-print-area) {
                    display: none !important;
                }
                body.eval-printing > #eval-print-area {
                    display: block !important;
                    position: static !important;
                    width: 210mm !important;
                    margin: 0 !important;
                    padding: 0 !important;
                }
                .eval-a4-page {
                    page-break-after: always !important;
                    break-after: page !important;
                    margin: 0 !important;
                    box-shadow: none !important;
                }
                .eval-a4-page:last-child {
                    page-break-after: auto !important;
                    break-after: auto !important;
                }
            }
        `;
    }

    let currentPhotos = [];

    // ===== 雲端同步（Supabase）=====
    let __cloudSyncing = false; let __cloudSyncedOnce = false;
    async function cloudUpsert(table, record) {
        const sb = window.supabaseClient; if (!sb) return false;
        const nm = record.caseName || record.name || record.title || '';
        const tries = [
            { id: record.id, branch: record.branch || 'HQ', name: nm, title: nm, data: record, updated_at: new Date().toISOString() },
            { id: record.id, branch: record.branch || 'HQ', name: nm, data: record, updated_at: new Date().toISOString() },
            { id: record.id, branch: record.branch || 'HQ', title: nm, data: record, updated_at: new Date().toISOString() },
            { id: record.id, branch: record.branch || 'HQ', data: record, updated_at: new Date().toISOString() },
            { id: record.id, branch: record.branch || 'HQ', data: record },
            { id: record.id, data: record },
            { id: record.id, payload: record },
            { id: record.id, record: record }
        ];
        for (const row of tries) {
            const { error } = await sb.from(table).upsert(row);
            if (!error) return true;
        }
        return false;
    }
    async function cloudDelete(table, id) {
        const sb = window.supabaseClient; if (!sb) return false;
        const { error } = await sb.from(table).delete().eq('id', id);
        return !error;
    }
    async function cloudSync(table, loadFn, saveFn, rerenderFn) {
        const sb = window.supabaseClient; if (!sb || __cloudSyncing) return;
        __cloudSyncing = true; __cloudSyncedOnce = true;
        try {
            const { data, error } = await sb.from(table).select('*');
            if (error || !data) return;
            const cloud = data.map(r => { const rec = r.data || r.payload || r.record || r; if (rec && !rec.branch && r.branch) rec.branch = r.branch; return rec; }).filter(r => r && r.id);
            const local = loadFn();
            const cloudIds = new Set(cloud.map(r => r.id));
            const localOnly = local.filter(r => !cloudIds.has(r.id));
            for (const r of localOnly) await cloudUpsert(table, r);
            const localMap = new Map(local.map(r => [r.id, r]));
            const mergedCloud = cloud.map(c => {
                const l = localMap.get(c.id);
                if (!l) return c;
                if ((l.updatedAt || '') > (c.updatedAt || '')) return l;
                if (l.photos && l.photos.length && !(c.photos && c.photos.length)) return { ...c, photos: l.photos };
                return c;
            });
            const merged = [...localOnly, ...mergedCloud];
            if (JSON.stringify(merged) !== JSON.stringify(local)) { saveFn(merged); rerenderFn(); }
        } catch (e) { /* 離線時保留本機 */ }
        __cloudSyncing = false;
    }

    window.renderCaseEvalSheetView = function () {
        cloudSync('case_evaluations', loadList, saveList, () => window.renderCaseEvalSheetView());
        injectPrintStyle();
        const vc = document.getElementById('view-content');
        if (!vc) return;
        vc.classList.remove('tools-mode');
        const list = loadList().filter(x => window.ruiliRole !== 'renwu_staff' || (x.branch || 'HQ') === 'RENWU');

        vc.innerHTML = `
            <div class="space-y-4">
                <!-- 頂部工具列（手機版上下兩排、電腦版左右並排） -->
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-[#E5E2DC]">
                    <div class="flex items-center gap-2 shrink-0">
                        <i class="fa-solid fa-clipboard-list text-[#C59B63] text-base"></i>
                        <h2 class="text-base font-bold text-[#2C2A29] m-0 whitespace-nowrap">案件評估表</h2>
                        <span class="px-2 py-0.5 bg-[#F5F4F0] text-stone-600 rounded-full text-[11px] font-bold whitespace-nowrap">${list.length} 筆</span>
                    </div>
                    <div class="flex items-center gap-2 w-full sm:w-auto">
                        <input id="eval-search" oninput="window.filterEvalList()" placeholder="搜尋案件..." class="flex-1 min-w-0 sm:w-64 px-3 py-1.5 border border-[#E5E2DC] rounded-xl text-xs bg-white focus:outline-none focus:border-[#C59B63]">
                        <button type="button" onclick="window.openEvalSheetModal()" class="px-3.5 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                            <i class="fa-solid fa-plus"></i><span>新增案件</span>
                        </button>
                    </div>
                </div>

                <!-- 列表區（手機版第一排文字、第二排按鈕） -->
                <div id="eval-sheet-list" class="space-y-2.5">
                    ${list.length ? list.map(item => `
                        <div class="eval-item flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 py-3 rounded-xl border border-[#E5E2DC] bg-[#FAFAF8] hover:border-[#C59B63] transition" data-name="${esc(item.caseName)}">
                            <div class="w-full min-w-0">
                                <div class="font-bold text-sm text-[#2C2A29] truncate">${esc(item.caseName)}</div>
                                <div class="text-xs text-[#C59B63] font-semibold mt-0.5">${esc(item.serviceItem || '未填服務項目')}</div>
                            </div>
                            <div class="flex items-center justify-end gap-1.5 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-200/60">
                                <button type="button" onclick="window.printEvalSheet('${item.id}')" class="px-3 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap">
                                    <i class="fa-solid fa-file-pdf mr-1"></i>列印 / 匯出PDF
                                </button>
                                <button type="button" onclick="window.openEvalSheetModal('${item.id}')" class="px-3 py-1.5 bg-white hover:bg-stone-100 border border-[#E5E2DC] text-stone-700 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap">編輯</button>
                                <button type="button" onclick="window.deleteEvalSheet('${item.id}')" class="p-1.5 text-stone-400 hover:text-rose-500 hover:bg-rose-50 border-0 bg-transparent rounded-lg cursor-pointer shrink-0" title="刪除"><i class="fa-regular fa-trash-can"></i></button>
                            </div>
                        </div>
                    `).join('') : `<div class="py-12 text-center text-xs text-stone-400 bg-[#FAFAF8] rounded-xl border border-dashed border-[#E5E2DC]">目前尚無案件評估表紀錄，請點擊右上角「＋新增案件」開始建立。</div>`}
                </div>
            </div>

            <!-- 新增/編輯彈窗 -->
            <div id="evalSheetModal" class="hidden fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]">
                <div class="bg-[#F8F7F4] border border-[#E5E2DC] rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
                    <div class="px-5 py-3.5 bg-[#242321] text-white flex items-center justify-between shrink-0">
                        <h3 class="text-sm font-bold m-0">新增／編輯 案件評估表</h3>
                        <button type="button" onclick="document.getElementById('evalSheetModal').classList.add('hidden')" class="text-stone-400 hover:text-white cursor-pointer bg-transparent border-0"><i class="fa-solid fa-xmark text-base"></i></button>
                    </div>
                    <div class="p-5 overflow-y-auto flex-1 space-y-3 text-xs">
                        <input type="hidden" id="ev-id">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">建檔日期</label>
                                <input type="date" id="ev-date" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white font-mono">
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">案件名稱 <span class="text-rose-500">*</span></label>
                                <input type="text" id="ev-name" placeholder="例：睿立資產管理顧問" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                            </div>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">服務項目</label>
                                <input type="text" id="ev-service" placeholder="例：特定工廠登記" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                            </div>
                            <div>
                                <label class="block font-bold text-stone-600 mb-1">地段地號</label>
                                <input type="text" id="ev-land" placeholder="例：發財段 888地號" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                            </div>
                        </div>
                        <div>
                            <label class="block font-bold text-stone-600 mb-1">案件地址</label>
                            <input type="text" id="ev-address" placeholder="例：高雄市苓雅區新光路38號30樓之2" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                        </div>
                        <div>
                            <label class="block font-bold text-stone-600 mb-1">案件說明</label>
                            <textarea id="ev-desc" rows="2" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white resize-y"></textarea>
                        </div>
                        <div>
                            <label class="block font-bold text-stone-600 mb-1">客戶請求</label>
                            <textarea id="ev-req" rows="2" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white resize-y"></textarea>
                        </div>
                        <div>
                            <label class="block font-bold text-stone-600 mb-1">案件回覆</label>
                            <textarea id="ev-reply" rows="2" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white resize-y"></textarea>
                        </div>
                        <div>
                            <label class="block font-bold text-stone-600 mb-1">案件報價</label>
                            <input type="text" id="ev-quote" placeholder="例：100,000 元" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
                        </div>
                        <div class="pt-2 border-t border-stone-200">
                            <label class="block font-bold text-stone-600 mb-1.5">照片（可多選上傳，列印時接續於第 3 頁起）</label>
                            <input type="file" id="ev-photo-input" accept="image/*" multiple onchange="window.handleEvalPhotoUpload(event)" class="text-xs">
                            <div id="ev-photo-preview" class="grid grid-cols-4 gap-2 mt-2"></div>
                        </div>
                    </div>
                    <div class="px-5 py-3 bg-white border-t border-[#E5E2DC] flex items-center justify-end gap-2 shrink-0">
                        <button type="button" onclick="document.getElementById('evalSheetModal').classList.add('hidden')" class="px-5 py-2 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 bg-white cursor-pointer">取消</button>
                        <button type="button" onclick="window.saveEvalSheet()" class="px-5 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white rounded-xl text-xs font-bold cursor-pointer"><i class="fa-solid fa-check mr-1"></i>儲存</button>
                    </div>
                </div>
            </div>
        `;
    };

    window.filterEvalList = function () {
        const kw = (document.getElementById('eval-search')?.value || '').trim().toLowerCase();
        document.querySelectorAll('.eval-item').forEach(el => {
            el.style.display = (el.dataset.name || '').toLowerCase().includes(kw) ? '' : 'none';
        });
    };

    window.openEvalSheetModal = async function (id) {
        const modal = document.getElementById('evalSheetModal');
        if (!modal) return;
        let found = id ? loadList().find(x => x.id === id) : null;
        if (id && window.supabaseClient) {
            try {
                const { data } = await window.supabaseClient.from('case_evaluations').select('*').eq('id', id).single();
                const rec = data && (data.data || data.payload || data.record);
                if (rec && (!found || (rec.updatedAt || '') >= (found.updatedAt || ''))) found = { ...found, ...rec };
            } catch (e) {}
        }
        document.getElementById('ev-id').value = found?.id || '';
        document.getElementById('ev-date').value = found?.date || new Date().toISOString().slice(0, 10);
        document.getElementById('ev-name').value = found?.caseName || '';
        document.getElementById('ev-service').value = found?.serviceItem || '';
        document.getElementById('ev-land').value = found?.landNo || '';
        document.getElementById('ev-address').value = found?.address || '';
        document.getElementById('ev-desc').value = found?.desc || '';
        document.getElementById('ev-req').value = found?.request || '';
        document.getElementById('ev-reply').value = found?.reply || '';
        document.getElementById('ev-quote').value = found?.quote || '';
        currentPhotos = found?.photos ? JSON.parse(JSON.stringify(found.photos)) : [];
        renderEvalPhotoPreview();
        modal.classList.remove('hidden');
    };

    window.handleEvalPhotoUpload = function (e) {
        Array.from(e.target.files || []).forEach(file => {
            window.ruiliCompressPhoto(file, dataUrl => { currentPhotos.push(dataUrl); renderEvalPhotoPreview(); });
        });
        e.target.value = '';
    };

    function renderEvalPhotoPreview() {
        const box = document.getElementById('ev-photo-preview');
        if (!box) return;
        box.innerHTML = currentPhotos.map((src, i) => `
            <div class="relative rounded-lg overflow-hidden border border-stone-200">
                <img src="${src}" class="w-full h-16 object-cover">
                <button type="button" onclick="window.removeEvalPhoto(${i})" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] cursor-pointer">×</button>
            </div>
        `).join('');
    }

    window.removeEvalPhoto = function (i) {
        currentPhotos.splice(i, 1);
        renderEvalPhotoPreview();
    };

    window.saveEvalSheet = async function () {
        const caseName = document.getElementById('ev-name').value.trim();
        if (!caseName) return alert('請輸入案件名稱！');
        const id = document.getElementById('ev-id').value || ('EV-' + Date.now());
        const record = {
            id,
            date: document.getElementById('ev-date').value,
            caseName,
            serviceItem: document.getElementById('ev-service').value.trim(),
            landNo: document.getElementById('ev-land').value.trim(),
            address: document.getElementById('ev-address').value.trim(),
            desc: document.getElementById('ev-desc').value.trim(),
            request: document.getElementById('ev-req').value.trim(),
            reply: document.getElementById('ev-reply').value.trim(),
            quote: document.getElementById('ev-quote').value.trim(),
            photos: currentPhotos,
            updatedAt: new Date().toISOString(),
            branch: (loadList().find(x => x.id === id)?.branch) || (window.ruiliRole === 'renwu_staff' ? 'RENWU' : 'HQ')
        };
        const list = loadList().filter(x => x.id !== id);
        list.unshift(record);
        try { saveList(list); } catch { try { saveList(list.map(x => x.id === id ? { ...x, photos: [] } : x)); } catch {} }
        const ok = await cloudUpsert('case_evaluations', record);
        if (!ok) { alert('雲端儲存失敗，資料可能存不起來，請檢查網路後再按一次儲存。'); return; }
        document.getElementById('evalSheetModal').classList.add('hidden');
        window.renderCaseEvalSheetView();
    };

    window.deleteEvalSheet = async function (id) {
        if (!confirm('確定刪除此筆案件評估表？')) return;
        saveList(loadList().filter(x => x.id !== id));
        const ok = await cloudDelete('case_evaluations', id);
        if (!ok) alert('雲端刪除失敗，這筆可能還在雲端，請檢查網路後再刪一次。');
        window.renderCaseEvalSheetView();
    };

    // 列印 / 匯出 A4 PDF
    window.printEvalSheet = async function (id) {
        let item = loadList().find(x => x.id === id);
        if (!item) return;
        if (window.supabaseClient) {
            try {
                const { data } = await window.supabaseClient.from('case_evaluations').select('*').eq('id', id).single();
                const rec = data && (data.data || data.payload || data.record);
                if (rec && (rec.updatedAt || '') >= (item.updatedAt || '')) item = { ...item, ...rec };
            } catch (e) {}
        }

        let area = document.getElementById('eval-print-area');
        if (!area) {
            area = document.createElement('div');
            area.id = 'eval-print-area';
            area.style.display = 'none';
            document.body.appendChild(area);
        } else if (area.parentElement !== document.body) {
            document.body.appendChild(area);
        }

        const photos = item.photos || [];
        const totalPages = 2 + Math.ceil(photos.length / 2);

        // 第 1 頁：極簡精品白金封面（僅服務項目 + 直式案件名稱，無任何多餘框線）
        let html = `
            <div class="eval-a4-page" style="justify-content:space-between;">
                <div>
                    <div style="height:4px; background:#C59B63; width:100%; border-radius:2px;"></div>
                    <div style="display:flex; justify-content:space-between; align-items:center; padding-top:16px;">
                        <span style="font-size:12px; font-weight:700; letter-spacing:0.25em; color:#C59B63;">睿立集團</span>
                        ${item.serviceItem ? `<span style="font-size:12.5px; font-weight:700; color:#FFFFFF; background:#C59B63; padding:5px 16px; border-radius:999px; letter-spacing:0.12em;">${esc(item.serviceItem)}</span>` : `<span></span>`}
                    </div>
                </div>

                <div style="flex:1; display:flex; align-items:center; justify-content:center;">
                    <div class="eval-cover-title">${esc(item.caseName)}</div>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #EAE4D9; padding-top:12px;">
                    <span style="font-size:10px; letter-spacing:0.2em; color:#B0A99F;">RUILI GROUP</span>
                    <span style="font-size:10px; color:#B0A99F; font-family:monospace;">1 / ${totalPages}</span>
                </div>
            </div>

            <!-- 第 2 頁：案件說明（現代卡片＋白底金框報價欄，10 個欄位空白亦完整保留） -->
            <div class="eval-a4-page" style="gap:12px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #C59B63; padding-bottom:8px;">
                    <div style="font-size:20px; font-weight:700; color:#2C2A29; letter-spacing:0.18em;">案件說明</div>
                    <div style="font-size:11px; font-weight:700; color:#C59B63; letter-spacing:0.2em;">睿立集團</div>
                </div>

                <div class="eval-meta-grid">
                    <div class="eval-meta-item">
                        <div class="eval-meta-label">建檔日期</div>
                        <div class="eval-meta-value" style="font-family:monospace;">${esc(item.date)}</div>
                    </div>
                    <div class="eval-meta-item">
                        <div class="eval-meta-label">服務項目</div>
                        <div class="eval-meta-value">${esc(item.serviceItem)}</div>
                    </div>
                    <div class="eval-meta-item full">
                        <div class="eval-meta-label">案件名稱</div>
                        <div class="eval-meta-value" style="font-size:16px; font-weight:700;">${esc(item.caseName)}</div>
                    </div>
                    <div class="eval-meta-item full">
                        <div class="eval-meta-label">案件地址</div>
                        <div class="eval-meta-value">${esc(item.address)}</div>
                    </div>
                    <div class="eval-meta-item full">
                        <div class="eval-meta-label">地段地號</div>
                        <div class="eval-meta-value">${esc(item.landNo)}</div>
                    </div>
                </div>

                <div class="eval-section-card">
                    <div class="eval-section-title"><span class="eval-section-dot"></span><span>案件說明</span></div>
                    <div class="eval-section-body">${esc(item.desc)}</div>
                </div>

                <div class="eval-section-card">
                    <div class="eval-section-title"><span class="eval-section-dot"></span><span>客戶請求</span></div>
                    <div class="eval-section-body">${esc(item.request)}</div>
                </div>

                <div class="eval-section-card">
                    <div class="eval-section-title"><span class="eval-section-dot"></span><span>案件回覆</span></div>
                    <div class="eval-section-body">${esc(item.reply)}</div>
                </div>

                <div class="eval-quote-bar">
                    <span style="font-size:12.5px; letter-spacing:0.15em; color:#5C4B33; font-weight:700;">案件報價</span>
                    <span style="font-size:17px; font-weight:700; letter-spacing:0.05em; color:#2C2A29;">${esc(item.quote)}</span>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; padding-top:4px; font-size:11.5px; color:#78716C;">
                    <span><strong style="color:#5C4B33;">照片：</strong>${photos.length ? `共 ${photos.length} 張（詳見後頁）` : ''}</span>
                    <span style="font-family:monospace; color:#B0A99F;">2 / ${totalPages}</span>
                </div>
            </div>
        `;

        // 第 3 頁起：現勘照片附頁（每頁 2 張）
        for (let i = 0; i < photos.length; i += 2) {
            const pair = photos.slice(i, i + 2);
            const pageNum = 3 + Math.floor(i / 2);
            html += `
                <div class="eval-a4-page" style="gap:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #C59B63; padding-bottom:8px;">
                        <div style="font-size:16px; font-weight:700; color:#2C2A29; letter-spacing:0.1em;">${esc(item.caseName)} ｜ 現勘照片</div>
                        <div style="font-size:11px; font-weight:700; color:#C59B63; letter-spacing:0.2em;">睿立集團</div>
                    </div>
                    <div style="flex:1; display:flex; flex-direction:column; justify-content:center; gap:18px; min-height:0;">
                        ${pair.map(src => `
                            <div style="flex:1; min-height:0; display:flex; align-items:center; justify-content:center; border:1px solid #EAE4D9; border-radius:10px; padding:12px; background:#FAF8F4;">
                                <img src="${src}" style="max-width:100%; max-height:100%; object-fit:contain; border-radius:6px;">
                            </div>
                        `).join('')}
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #EAE4D9; padding-top:8px; font-size:10px; color:#B0A99F;">
                        <span>RUILI GROUP</span>
                        <span style="font-family:monospace;">${pageNum} / ${totalPages}</span>
                    </div>
                </div>
            `;
        }

        area.innerHTML = html;
        window.ruiliExportPdf(area, '案件評估表-' + (item.name || item.id) + '.pdf');
    };
})();
