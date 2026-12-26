/**
 * 睿立集團 ERP｜案件評估表（封面 + 案件說明 + 照片 + 一鍵匯出 A4 PDF）
 * 風格：白金簡約質感（移除干擾雜線，升級表格與卡片排版）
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

    // 注入 A4 列印 CSS（白金質感 + 強制分頁）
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
                background: #fff;
                padding: 16mm 18mm;
                box-sizing: border-box;
                display: flex;
                flex-direction: column;
                overflow: hidden;
                position: relative;
                font-family: "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
            }
            .eval-vertical-title {
                writing-mode: vertical-rl;
                text-orientation: upright;
                letter-spacing: 0.4em;
                line-height: 1.5;
                font-weight: 700;
                color: #2C2A29;
                font-size: 56px;
                text-align: center;
            }
            /* 封面四角極簡金色框線 */
            .eval-cover-frame {
                flex: 1;
                display: flex;
                flex-direction: column;
                border: 1.5px solid #E5DFD3;
                padding: 14mm 12mm;
                position: relative;
            }
            .eval-cover-frame::before {
                content: "";
                position: absolute;
                inset: 4px;
                border: 0.5px solid #C59B63;
                opacity: 0.45;
                pointer-events: none;
            }
            /* 說明表表格樣式 */
            .eval-info-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 13.5px;
                color: #2C2A29;
            }
            .eval-info-table th {
                width: 110px;
                background: #F6F3ED;
                color: #5C4B33;
                font-weight: 700;
                text-align: left;
                padding: 9px 14px;
                border: 1px solid #DFD9CE;
                vertical-align: middle;
                letter-spacing: 0.08em;
            }
            .eval-info-table td {
                background: #fff;
                padding: 9px 14px;
                border: 1px solid #DFD9CE;
                vertical-align: middle;
                min-height: 22px;
            }
            .eval-block-card {
                border: 1px solid #DFD9CE;
                border-radius: 6px;
                overflow: hidden;
                display: flex;
                flex-direction: column;
            }
            .eval-block-head {
                background: #F6F3ED;
                color: #5C4B33;
                font-size: 13px;
                font-weight: 700;
                padding: 6px 14px;
                border-bottom: 1px solid #DFD9CE;
                letter-spacing: 0.08em;
                display: flex;
                align-items: center;
                gap: 6px;
            }
            .eval-block-head::before {
                content: "";
                width: 4px;
                height: 12px;
                background: #C59B63;
                border-radius: 2px;
                display: inline-block;
            }
            .eval-block-body {
                padding: 10px 14px;
                font-size: 13.5px;
                line-height: 1.65;
                color: #2C2A29;
                white-space: pre-wrap;
                min-height: 68px;
                background: #fff;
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
                    background: #fff !important;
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

    // 主畫面渲染
    window.renderCaseEvalSheetView = function () {
        injectPrintStyle();
        const vc = document.getElementById('view-content');
        if (!vc) return;
        vc.classList.remove('tools-mode');
        const list = loadList();

        vc.innerHTML = `
            <div class="space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5E2DC]">
                    <h2 class="text-base font-bold text-[#2C2A29] m-0">案件評估表</h2>
                    <div class="flex items-center gap-2">
                        <input id="eval-search" oninput="window.filterEvalList()" placeholder="搜尋案件..." class="px-3 py-1.5 border border-[#E5E2DC] rounded-xl text-xs bg-white focus:outline-none focus:border-[#C59B63]">
                        <button type="button" onclick="window.openEvalSheetModal()" class="px-4 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5">
                            <i class="fa-solid fa-plus"></i><span>新增案件</span>
                        </button>
                    </div>
                </div>

                <div id="eval-sheet-list" class="space-y-2.5">
                    ${list.length ? list.map(item => `
                        <div class="eval-item p-4 rounded-xl border border-[#E5E2DC] bg-white hover:border-[#C59B63] transition flex items-center justify-between gap-3" data-name="${esc(item.caseName)}">
                            <div class="min-w-0 flex-1">
                                <div class="font-bold text-sm text-[#2C2A29] truncate">${esc(item.caseName)}</div>
                                <div class="text-xs text-[#C59B63] font-semibold mt-0.5">${esc(item.serviceItem || '未填服務項目')}</div>
                                <div class="text-[11px] text-stone-400 font-mono mt-0.5">建檔：${esc(item.date || '未填')} ・ 報價：${esc(item.quote || '未填')} ・ 照片 ${item.photos?.length || 0} 張</div>
                            </div>
                            <div class="flex items-center gap-2 shrink-0">
                                <button type="button" onclick="window.printEvalSheet('${item.id}')" class="px-3 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white rounded-lg text-xs font-bold cursor-pointer">
                                    <i class="fa-solid fa-file-pdf mr-1"></i>列印 / 匯出PDF
                                </button>
                                <button type="button" onclick="window.openEvalSheetModal('${item.id}')" class="px-3 py-1.5 bg-[#FAFAF8] hover:bg-stone-100 border border-[#E5E2DC] text-stone-700 rounded-lg text-xs font-bold cursor-pointer">編輯</button>
                                <button type="button" onclick="window.deleteEvalSheet('${item.id}')" class="p-1.5 text-stone-400 hover:text-rose-500 cursor-pointer"><i class="fa-regular fa-trash-can"></i></button>
                            </div>
                        </div>
                    `).join('') : `<div class="py-12 text-center text-xs text-stone-400 bg-[#FAFAF8] rounded-xl border border-[#E5E2DC]">目前尚無案件評估表紀錄，請點擊右上角「＋新增案件」開始建立。</div>`}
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
                                <input type="text" id="ev-name" placeholder="例：芊進塑膠興業" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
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
                            <input type="text" id="ev-address" placeholder="例：高雄市路竹區下坑里大德路277巷86弄13號" class="w-full px-3 py-2 border border-stone-200 rounded-xl bg-white">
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
                        <button type="button" onclick="document.getElementById('evalSheetModal').classList.add('hidden')" class="px-4 py-2 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 bg-white cursor-pointer">取消</button>
                        <button type="button" onclick="window.saveEvalSheet()" class="px-5 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white rounded-xl text-xs font-bold cursor-pointer">儲存並封存</button>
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

    window.openEvalSheetModal = function (id) {
        const modal = document.getElementById('evalSheetModal');
        if (!modal) return;
        const found = id ? loadList().find(x => x.id === id) : null;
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
            const reader = new FileReader();
            reader.onload = ev => {
                currentPhotos.push(ev.target.result);
                renderEvalPhotoPreview();
            };
            reader.readAsDataURL(file);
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

    window.saveEvalSheet = function () {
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
            photos: currentPhotos
        };
        const list = loadList().filter(x => x.id !== id);
        list.unshift(record);
        try {
            saveList(list);
        } catch {
            return alert('照片容量過大，超過瀏覽器本機儲存上限，請減少照片數量或先壓縮後再上傳。');
        }
        document.getElementById('evalSheetModal').classList.add('hidden');
        window.renderCaseEvalSheetView();
    };

    window.deleteEvalSheet = function (id) {
        if (!confirm('確定刪除此筆案件評估表？')) return;
        saveList(loadList().filter(x => x.id !== id));
        window.renderCaseEvalSheetView();
    };

    // 列印 / 匯出 A4 PDF
    window.printEvalSheet = function (id) {
        const item = loadList().find(x => x.id === id);
        if (!item) return;

        let area = document.getElementById('eval-print-area');
        if (!area) {
            area = document.createElement('div');
            area.id = 'eval-print-area';
            area.style.display = 'none';
            document.body.appendChild(area);
        } else if (area.parentElement !== document.body) {
            document.body.appendChild(area);
        }

        // 第 1 頁：美編封面（白金雙層框線＋直式無雜線大標題＋右上角服務項目膠囊）
        let html = `
            <div class="eval-a4-page">
                <div class="eval-cover-frame">
                    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #C59B63; padding-bottom:12px;">
                        <span style="font-size:12px; font-weight:700; letter-spacing:0.2em; color:#C59B63;">睿立集團</span>
                        ${item.serviceItem ? `<span style="background:#C59B63; color:#fff; font-size:12px; font-weight:700; padding:4px 14px; border-radius:999px; letter-spacing:0.1em;">${esc(item.serviceItem)}</span>` : `<span></span>`}
                    </div>

                    <div style="flex:1; display:flex; align-items:center; justify-content:center; padding:24px 0;">
                        <div class="eval-vertical-title">${esc(item.caseName)}</div>
                    </div>

                    <div style="border-top:1px solid #E5DFD3; padding-top:10px; height:20px;"></div>
                </div>
            </div>

            <!-- 第 2 頁：案件說明（表格＋卡片式美編，空白欄位亦完整顯示） -->
            <div class="eval-a4-page" style="gap:14px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #C59B63; padding-bottom:8px;">
                    <div>
                        <div style="font-size:18px; font-weight:700; color:#2C2A29; letter-spacing:0.15em;">案件說明</div>
                    </div>
                    <div style="font-size:11px; font-weight:700; color:#C59B63; letter-spacing:0.15em;">睿立集團</div>
                </div>

                <table class="eval-info-table">
                    <tr>
                        <th>建檔日期</th>
                        <td style="font-family:monospace;">${esc(item.date)}</td>
                    </tr>
                    <tr>
                        <th>案件名稱</th>
                        <td style="font-weight:700;">${esc(item.caseName)}</td>
                    </tr>
                    <tr>
                        <th>服務項目</th>
                        <td>${esc(item.serviceItem)}</td>
                    </tr>
                    <tr>
                        <th>案件地址</th>
                        <td>${esc(item.address)}</td>
                    </tr>
                    <tr>
                        <th>地段地號</th>
                        <td>${esc(item.landNo)}</td>
                    </tr>
                </table>

                <div class="eval-block-card" style="flex:1; min-height:0;">
                    <div class="eval-block-head">案件說明</div>
                    <div class="eval-block-body" style="flex:1;">${esc(item.desc)}</div>
                </div>

                <div class="eval-block-card" style="flex:1; min-height:0;">
                    <div class="eval-block-head">客戶請求</div>
                    <div class="eval-block-body" style="flex:1;">${esc(item.request)}</div>
                </div>

                <div class="eval-block-card" style="flex:1; min-height:0;">
                    <div class="eval-block-head">案件回覆</div>
                    <div class="eval-block-body" style="flex:1;">${esc(item.reply)}</div>
                </div>

                <table class="eval-info-table">
                    <tr>
                        <th>案件報價</th>
                        <td style="font-weight:700; color:#8A6838;">${esc(item.quote)}</td>
                    </tr>
                    <tr>
                        <th>照片</th>
                        <td style="color:#78716c; font-size:12px;">${(item.photos && item.photos.length) ? `共 ${item.photos.length} 張，詳見後頁` : ''}</td>
                    </tr>
                </table>
            </div>
        `;

        // 第 3 頁起：接續上傳的照片（每頁 2 張）
        const photos = item.photos || [];
        for (let i = 0; i < photos.length; i += 2) {
            const pair = photos.slice(i, i + 2);
            html += `
                <div class="eval-a4-page" style="gap:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #C59B63; padding-bottom:8px;">
                        <div style="font-size:15px; font-weight:700; color:#2C2A29; letter-spacing:0.1em;">${esc(item.caseName)} ｜ 現勘照片</div>
                        <div style="font-size:11px; font-weight:700; color:#C59B63; letter-spacing:0.15em;">睿立集團</div>
                    </div>
                    <div style="flex:1; display:flex; flex-direction:column; justify-content:center; gap:16px; min-height:0;">
                        ${pair.map(src => `
                            <div style="flex:1; min-height:0; display:flex; align-items:center; justify-content:center; border:1px solid #DFD9CE; border-radius:8px; padding:10px; background:#FAFAF8;">
                                <img src="${src}" style="max-width:100%; max-height:100%; object-fit:contain; border-radius:4px;">
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        area.innerHTML = html;
        document.body.classList.add('eval-printing');
        setTimeout(() => {
            window.print();
            document.body.classList.remove('eval-printing');
        }, 150);
    };
})();
