/**
 * 睿立集團 ERP - 不動產買賣案件
 * 對應左側選單：real-estate-cases
 */
(function () {
    const STORAGE_KEY = 'RUILI_REAL_ESTATE_CASES_2026';
    let currentPhotos = [];

    function loadCases() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        } catch (e) {
            return [];
        }
    }

    function saveCases(list) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    }

    function esc(s) {
        return String(s || '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function injectPrintStyle() {
        let style = document.getElementById('re-print-style');
        if (!style) {
            style = document.createElement('style');
            style.id = 're-print-style';
            document.head.appendChild(style);
        }
        style.textContent = `
            .re-a4-page {
                width: 210mm;
                min-height: 296mm;
                background: #FFFFFF;
                padding: 16mm 18mm;
                box-sizing: border-box;
                display: flex;
                flex-direction: column;
                gap: 12px;
                font-family: "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
                color: #2C2A29;
            }
            .re-pdf-card {
                border: 1px solid #EAE4D9;
                border-radius: 10px;
                overflow: hidden;
                background: #FFFFFF;
            }
            .re-pdf-card-title {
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
            .re-pdf-dot {
                width: 6px;
                height: 6px;
                border-radius: 999px;
                background: #C59B63;
            }
            .re-pdf-grid {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 10px 16px;
                padding: 12px 16px;
            }
            .re-pdf-item {
                display: flex;
                flex-direction: column;
                gap: 2px;
            }
            .re-pdf-item.full {
                grid-column: 1 / -1;
            }
            .re-pdf-label {
                font-size: 10.5px;
                font-weight: 700;
                color: #9A7B4F;
                letter-spacing: 0.08em;
            }
            .re-pdf-value {
                font-size: 13.5px;
                font-weight: 600;
                color: #2C2A29;
                min-height: 19px;
                white-space: pre-wrap;
                border-bottom: 1px dashed #EAE4D9;
                padding-bottom: 3px;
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
                body.re-printing > *:not(#re-print-area) {
                    display: none !important;
                }
                body.re-printing > #re-print-area {
                    display: block !important;
                    position: static !important;
                    width: 210mm !important;
                    margin: 0 !important;
                    padding: 0 !important;
                }
            }
        `;
    }

    // 供左側選單 switchModule('real-estate-cases') 呼叫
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
        const sb = window.supabaseClient; if (!sb) return;
        await sb.from(table).delete().eq('id', id);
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

    window.renderRealEstateCasesView = function () {
        cloudSync('real_estate_cases', loadCases, saveCases, () => window.renderRealEstateCasesView());
        injectPrintStyle();
        const viewContent = document.getElementById('view-content');
        if (!viewContent) return;
        viewContent.classList.remove('tools-mode');

        const cases = loadCases().filter(c => window.ruiliRole !== 'renwu_staff' || (c.branch || 'HQ') === 'RENWU');
        viewContent.innerHTML = `
            <div class="space-y-4">
                <!-- 頂部工具列（手機版上下兩排、電腦版左右並排） -->
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-[#E5E2DC]">
                    <div class="flex items-center gap-2 shrink-0">
                        <i class="fa-solid fa-house-chimney text-[#C59B63] text-base"></i>
                        <h2 class="text-base font-bold text-[#2C2A29] m-0 whitespace-nowrap">不動產買賣</h2>
                        <span class="px-2 py-0.5 bg-[#F5F4F0] text-stone-600 rounded-full text-[11px] font-bold whitespace-nowrap">${cases.length} 筆</span>
                    </div>
                    <div class="flex items-center gap-2 w-full sm:w-auto">
                        <input type="text" id="re-search-input" oninput="window.filterRealEstateList(this.value)" placeholder="搜尋案件名稱 / 地址 / 地號..." class="flex-1 min-w-0 sm:w-64 px-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                        <button type="button" onclick="window.openRealEstateModal()" class="px-3.5 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                            <i class="fa-solid fa-plus"></i><span>新增現勘紀錄</span>
                        </button>
                    </div>
                </div>

                <!-- 列表區 -->
                <div id="re-cases-list-container" class="space-y-2.5">
                    ${renderListHtml(cases)}
                </div>
            </div>

            <!-- 新增 / 編輯彈窗 -->
            <div id="reCaseModal" onclick="if(event.target === this) window.closeRealEstateModal()" class="hidden fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-[2px]">
                <div class="bg-[#F8F7F4] border border-[#E5E2DC] rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
                    <div class="px-5 py-3.5 bg-[#242321] flex items-center justify-between shrink-0">
                        <div class="flex items-center gap-2 text-white font-bold text-sm">
                            <i class="fa-solid fa-house-chimney text-[#C59B63]"></i>
                            <span id="re-modal-title">新增不動產買賣現勘紀錄</span>
                        </div>
                        <button type="button" onclick="window.closeRealEstateModal()" class="text-stone-400 hover:text-white p-1 bg-transparent border-0 cursor-pointer">
                            <i class="fa-solid fa-xmark text-base"></i>
                        </button>
                    </div>

                    <form id="re-case-form" onsubmit="window.saveRealEstateCase(event)" class="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-xs">
                        <input type="hidden" id="re-id">

                        <!-- 案件與價格 -->
                        <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-3">
                            <div class="font-bold text-[#2C2A29] border-b border-stone-100 pb-2">案件與價格</div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">案件名稱</label>
                                    <input type="text" id="re-name" required class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">網路行銷案件名稱</label>
                                    <input type="text" id="re-marketing-name" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">總價</label>
                                    <input type="text" id="re-total-price" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">單價</label>
                                    <input type="text" id="re-unit-price" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">總價底價</label>
                                    <input type="text" id="re-total-floor-price" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">每坪底價</label>
                                    <input type="text" id="re-unit-floor-price" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                            </div>
                        </div>

                        <!-- 土地資訊 -->
                        <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-3">
                            <div class="font-bold text-[#2C2A29] border-b border-stone-100 pb-2">土地資訊</div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">地址</label>
                                    <input type="text" id="re-address" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">地段地號</label>
                                    <input type="text" id="re-land-no" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">使用分區</label>
                                    <input type="text" id="re-zoning" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">路寬</label>
                                    <input type="text" id="re-road-width" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">道路產權</label>
                                    <input type="text" id="re-road" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">土地面積 (平方公尺/坪)</label>
                                    <input type="text" id="re-land-area" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">土地面寬 / 深度</label>
                                    <input type="text" id="re-land-size" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                            </div>
                        </div>

                        <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-3">
                            <div class="flex items-center justify-between border-b border-stone-100 pb-2">
                                <div class="font-bold text-[#2C2A29]">地號明細</div>
                                <button type="button" onclick="window.addReParcel()" class="px-3 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">＋新增地號</button>
                            </div>
                            <div id="re-parcels" class="space-y-3" style="overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:4px;"></div><style>@media (max-width:768px){#re-parcels .rp-row{min-width:900px}#re-prices .rpr-row{min-width:760px}}</style>
                            <div id="re-parcels-total" class="text-xs font-bold text-stone-700"></div>
                        </div>

                        <!-- 工廠資訊 -->
                        <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-3">
                            <div class="font-bold text-[#2C2A29] border-b border-stone-100 pb-2">工廠資訊</div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">起造年份</label>
                                    <input type="text" id="re-build-year" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">廠房面積 (平方公尺/坪)</label>
                                    <input type="text" id="re-factory-area" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">廠房面寬 / 深度</label>
                                    <input type="text" id="re-factory-size" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">總樓地板面積 (平方公尺/坪)</label>
                                    <input type="text" id="re-floor-area" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">天車</label>
                                    <input type="text" id="re-crane" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">滴水 / 中脊</label>
                                    <input type="text" id="re-eave" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">電力</label>
                                    <input type="text" id="re-power" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">水源</label>
                                    <input type="text" id="re-water" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>

                            </div>
                        </div>
                        <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-3">
                            <div class="flex items-center justify-between border-b border-stone-100 pb-2">
                                <div class="font-bold text-[#2C2A29]">建物明細</div>
                                <button type="button" onclick="window.addReBuildingGroup()" class="px-3 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">＋新增樓層</button>
                            </div>
                            <div id="re-buildings" class="space-y-3"></div>
                            <div id="re-buildings-total" class="text-xs font-bold text-stone-700"></div>
                        </div>

                        <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-3">
                            <div class="font-bold text-[#2C2A29] border-b border-stone-100 pb-2">案件調查</div>

                            <div class="flex items-center justify-between">
                                <div class="text-xs font-bold text-stone-700">實價登錄</div>
                                <button type="button" onclick="window.addRePrice()" class="px-3 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">＋新增實價登錄</button>
                            </div>
                            <div id="re-prices" class="space-y-3" style="overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:4px;"></div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div class="sm:col-span-2">
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">地理環境</label>
                                    <textarea id="re-geo" rows="3" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63] resize-y"></textarea>
                                </div>
                                <div class="sm:col-span-2">
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">帶看地址</label>
                                    <input type="text" id="re-visit-address" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div class="sm:col-span-2">
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">備註</label>
                                    <textarea id="re-invest-note" rows="8" oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px'" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63] resize-y"></textarea>
                                </div>
                            </div>
                        </div>
                        <div class="bg-white border border-[#E5E2DC] rounded-xl p-4 space-y-3">
                            <div class="font-bold text-[#2C2A29] border-b border-stone-100 pb-2">照片</div>
                            <input type="file" id="re-photo-input" accept="image/*" multiple onchange="window.handleRealEstatePhotoUpload(event)" class="text-xs">
                            <div id="re-photo-preview" class="grid grid-cols-4 gap-2 mt-2"></div>
                        </div>
                    </form>

                    <div class="px-5 py-3 border-t border-[#E5E2DC] bg-white flex items-center justify-end gap-2 shrink-0">
                        <button type="button" onclick="window.closeRealEstateModal()" class="px-5 py-2 bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer">取消</button>
                        <button type="submit" form="re-case-form" class="px-5 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">
                            <i class="fa-solid fa-check mr-1"></i>儲存
                        </button>
                    </div>
                </div>
            </div>
        `;
    };

    function renderListHtml(list) {
        if (!list.length) {
            return `<div class="text-center py-10 text-stone-400 text-xs bg-[#FAFAF8] border border-dashed border-[#E5E2DC] rounded-xl">尚無不動產買賣紀錄，點擊「新增現勘紀錄」開始建立。</div>`;
        }
        return list.map(item => `
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 py-3 bg-[#FAFAF8] border border-[#E5E2DC] hover:border-[#C59B63] rounded-xl transition">
                <div class="w-full min-w-0">
                    <div class="font-bold text-sm text-[#2C2A29] truncate">${esc(item.name || '未命名案件')}</div>
                    <div class="text-[11px] text-stone-500 mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                        ${item.totalPrice ? `<span>總價：<strong class="text-stone-700 font-mono">${esc(item.totalPrice)}</strong></span>` : ''}
                        ${item.unitPrice ? `<span>單價：<strong class="text-stone-700 font-mono">${esc(item.unitPrice)}</strong></span>` : ''}
                    </div>
                </div>
                <div class="flex items-center justify-end gap-1.5 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-200/60">
                    <button type="button" onclick="window.printRealEstateCase('${item.id}')" class="px-3 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap">
                        <i class="fa-solid fa-file-pdf mr-1"></i>列印 / 匯出PDF
                    </button>
                    <button type="button" onclick="window.openRealEstateModal('${item.id}')" class="px-3 py-1.5 bg-white hover:bg-[#FAF3E6] border border-stone-200 hover:border-[#C59B63] rounded-lg text-xs font-bold text-stone-700 cursor-pointer whitespace-nowrap">
                        編輯 / 檢視
                    </button>
                    <button type="button" onclick="window.deleteRealEstateCase('${item.id}')" class="p-1.5 text-stone-400 hover:text-rose-500 hover:bg-rose-50 border-0 bg-transparent rounded-lg cursor-pointer shrink-0" title="刪除">
                        <i class="fa-regular fa-trash-can"></i>
                    </button>
                </div>
            </div>
        `).join('');
    }

    window.filterRealEstateList = function (keyword) {
        const q = (keyword || '').trim().toLowerCase();
        const filtered = loadCases().filter(c => (window.ruiliRole !== 'renwu_staff' || (c.branch || 'HQ') === 'RENWU') && (
            (c.name || '').toLowerCase().includes(q) ||
            (c.address || '').toLowerCase().includes(q) ||
            (c.landNo || '').toLowerCase().includes(q))
        );
        const container = document.getElementById('re-cases-list-container');
        if (container) container.innerHTML = renderListHtml(filtered);
    };


    function parcelCalc(row) {
        const area = parseFloat(row.querySelector('.rp-area').value) || 0;
        const shareTxt = row.querySelector('.rp-share').value.trim();
        let ratio = 1;
        const mCn = shareTxt.match(/^(\d+(?:\.\d+)?)\s*分之\s*(\d+(?:\.\d+)?)$/);
        const m = shareTxt.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
        if (mCn && parseFloat(mCn[1]) !== 0) ratio = parseFloat(mCn[2]) / parseFloat(mCn[1]);
        else if (m && parseFloat(m[2]) !== 0) ratio = parseFloat(m[1]) / parseFloat(m[2]);
        else if (shareTxt && !isNaN(parseFloat(shareTxt))) ratio = parseFloat(shareTxt);
        const shareArea = area * ratio;
        row.querySelector('.rp-share-area').value = shareArea ? shareArea.toFixed(2) : '';
        row.querySelector('.rp-share-ping').value = shareArea ? (shareArea * 0.3025).toFixed(2) : '';
        let tArea = 0, tShare = 0;
        document.querySelectorAll('#re-parcels .rp-row').forEach(r => {
            tArea += parseFloat(r.querySelector('.rp-area').value) || 0;
            tShare += parseFloat(r.querySelector('.rp-share-area').value) || 0;
        });
        const el = document.getElementById('re-parcels-total');
        if (el) el.innerHTML = tArea ? ('<span style="display:block;">總面積：' + tArea.toFixed(2) + ' 平方公尺 / ' + (tArea*0.3025).toFixed(2) + ' 坪</span><span style="display:block;">總持分：' + tShare.toFixed(2) + ' 平方公尺 / ' + (tShare*0.3025).toFixed(2) + ' 坪</span>') : '';
    }
    window.addReParcel = function (d) {
        d = d || {};
        const box = document.getElementById('re-parcels'); if (!box) return;
        const row = document.createElement('div');
        row.className = 'rp-row grid gap-2 border border-stone-100 rounded-xl p-3'; row.style.gridTemplateColumns = '1.6fr 1fr 0.8fr 0.8fr 1.1fr 1fr 0.8fr auto'; row.style.alignItems = 'end';
        const inp = 'w-full box-border px-2 py-1.5 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-[#C59B63]';
        const lab = 'block text-[11px] font-bold text-stone-600 mb-1 whitespace-nowrap';
        row.innerHTML =
            '<div><label class="' + lab + '">地號</label><input type="text" class="rp-no ' + inp + '"></div>' +
            '<div><label class="' + lab + '">所有權人</label><input type="text" class="rp-owner ' + inp + '"></div>' +
            '<div><label class="' + lab + '">公告現值</label><input type="text" class="rp-announced ' + inp + '"></div>' +
            '<div><label class="' + lab + '">平方公尺</label><input type="number" step="any" class="rp-area ' + inp + '"></div>' +
            '<div><label class="' + lab + '">持分（照謄本寫）</label><input type="text" class="rp-share ' + inp + '" placeholder="10000分之1310"></div>' +
            '<div><label class="' + lab + '">持分平方公尺</label><input type="text" readonly class="rp-share-area ' + inp + ' bg-stone-50"></div>' +
            '<div><label class="' + lab + '">持分坪數</label><input type="text" readonly class="rp-share-ping ' + inp + ' bg-stone-50"></div>' +
            '<div><button type="button" class="rp-del px-2 py-1.5 bg-white border border-red-200 text-red-600 rounded-lg text-sm cursor-pointer" title="刪除"><i class="fa-regular fa-trash-can"></i></button></div>';
        row.querySelector('.rp-no').value = d.no || '';
        row.querySelector('.rp-owner').value = d.owner || '';
        row.querySelector('.rp-announced').value = d.announced || '';
        row.querySelector('.rp-area').value = d.area || '';
        row.querySelector('.rp-share').value = d.share || '';
        row.querySelectorAll('.rp-area,.rp-share').forEach(el => el.addEventListener('input', () => parcelCalc(row)));
        row.querySelector('.rp-del').addEventListener('click', () => { row.remove(); parcelCalc(row); });
        box.appendChild(row);
        parcelCalc(row);
    };
    function collectParcels() {
        return Array.from(document.querySelectorAll('#re-parcels .rp-row')).map(r => ({
            no: r.querySelector('.rp-no').value.trim(),
            owner: r.querySelector('.rp-owner').value.trim(),
            announced: r.querySelector('.rp-announced').value.trim(),
            area: r.querySelector('.rp-area').value.trim(),
            share: r.querySelector('.rp-share').value.trim(),
            shareArea: r.querySelector('.rp-share-area').value,
            sharePing: r.querySelector('.rp-share-ping').value
        })).filter(x => x.no || x.area || x.announced);
    }


    window.addRePrice = function (d) {
        d = d || {};
        const box = document.getElementById('re-prices'); if (!box) return;
        const row = document.createElement('div');
        row.className = 'rpr-row grid gap-2 border border-stone-100 rounded-xl p-3'; row.style.gridTemplateColumns = '2fr 1fr 1.2fr 1fr 1fr auto'; row.style.alignItems = 'end';
        const inp = 'w-full box-border px-2 py-1.5 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-[#C59B63]';
        const lab = 'block text-[11px] font-bold text-stone-600 mb-1 whitespace-nowrap';
        row.innerHTML =
            '<div><label class="' + lab + '">地段位置或門牌</label><input type="text" class="rpr-loc ' + inp + '"></div>' +
            '<div><label class="' + lab + '">總價</label><input type="text" class="rpr-total ' + inp + '"></div>' +
            '<div><label class="' + lab + '">交易日期</label><input type="text" placeholder="2026/12/29" class="rpr-date ' + inp + '"></div>' +
            '<div><label class="' + lab + '">單價（萬元/坪）</label><input type="text" class="rpr-unit ' + inp + '"></div>' +
            '<div><label class="' + lab + '">總面積（坪）</label><input type="text" class="rpr-area ' + inp + '"></div>' +
            '<div><button type="button" class="rpr-del px-2 py-1.5 bg-white border border-red-200 text-red-600 rounded-lg text-sm cursor-pointer" title="刪除"><i class="fa-regular fa-trash-can"></i></button></div>' +
            '<div style="grid-column:1 / -1;"><label class="' + lab + '">備註</label><textarea rows="2" class="rpr-note ' + inp + '" style="resize:vertical;"></textarea></div>';
        row.querySelector('.rpr-loc').value = d.loc || '';
        row.querySelector('.rpr-total').value = d.total || '';
        row.querySelector('.rpr-date').value = d.date || '';
        row.querySelector('.rpr-unit').value = d.unit || '';
        row.querySelector('.rpr-area').value = d.area || '';
        row.querySelector('.rpr-note').value = d.note || '';
        row.querySelector('.rpr-del').addEventListener('click', () => row.remove());
        box.appendChild(row);
    };
    function collectPrices() {
        return Array.from(document.querySelectorAll('#re-prices .rpr-row')).map(r => ({
            loc: r.querySelector('.rpr-loc').value.trim(),
            total: r.querySelector('.rpr-total').value.trim(),
            date: r.querySelector('.rpr-date').value,
            unit: r.querySelector('.rpr-unit').value.trim(),
            area: r.querySelector('.rpr-area').value.trim(),
            note: r.querySelector('.rpr-note').value.trim()
        })).filter(x => x.loc || x.total || x.date);
    }


    function evalFormula(s) {
        if (!s) return 0;
        let expr = String(s).replace(/[xX×]/g, '*').replace(/÷/g, '/').replace(/（/g, '(').replace(/）/g, ')').replace(/\[|\]/g, m => m === '[' ? '(' : ')').replace(/,/g, '');
        if (!/^[\d\.\+\-\*\/\(\)\s]+$/.test(expr)) return 0;
        let bal = 0; for (const ch of expr) { if (ch === '(') bal++; if (ch === ')') bal--; }
        while (bal > 0) { expr += ')'; bal--; }
        try { const v = Function('"use strict";return(' + expr + ')')(); return isFinite(v) ? v : 0; } catch (e) { return 0; }
    }
    function buildingCalc() {
        let grand = 0;
        document.querySelectorAll('#re-buildings .rb-group').forEach(g => {
            let sub = 0;
            g.querySelectorAll('.rb-row').forEach(r => {
                const a = evalFormula(r.querySelector('.rb-formula').value);
                r.querySelector('.rb-area').value = a ? a.toFixed(2) : '';
                sub += a;
            });
            const el = g.querySelector('.rb-subtotal');
            if (el) el.textContent = sub ? ('小計：' + sub.toFixed(2) + ' 平方公尺 / ' + (sub*0.3025).toFixed(2) + ' 坪') : '';
            grand += sub;
        });
        const el = document.getElementById('re-buildings-total');
        if (el) el.innerHTML = grand ? ('<span style="display:block;">總樓地板面積：' + grand.toFixed(2) + ' 平方公尺 / ' + (grand*0.3025).toFixed(2) + ' 坪</span>') : '';
    }
    window.addReBuildingRow = function (btn, d) {
        d = d || {};
        const box = btn.closest('.rb-group').querySelector('.rb-rows');
        const row = document.createElement('div');
        row.className = 'rb-row grid gap-2';
        row.style.gridTemplateColumns = '1fr 2.2fr 1fr auto'; row.style.alignItems = 'end';
        const inp = 'w-full box-border px-2 py-1.5 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-[#C59B63]';
        const lab = 'block text-[11px] font-bold text-stone-600 mb-1 whitespace-nowrap';
        row.innerHTML =
            '<div><label class="' + lab + '">名稱</label><input type="text" class="rb-name ' + inp + '" placeholder="廠房"></div>' +
            '<div><label class="' + lab + '">計算式</label><input type="text" class="rb-formula ' + inp + '" placeholder="10.40x36.45-(3.03x6.36)"></div>' +
            '<div><label class="' + lab + '">面積（平方公尺）</label><input type="text" readonly class="rb-area ' + inp + ' bg-stone-50"></div>' +
            '<div><button type="button" class="rb-del px-2 py-1.5 bg-white border border-red-200 text-red-600 rounded-lg text-sm cursor-pointer" title="刪除"><i class="fa-regular fa-trash-can"></i></button></div>';
        row.querySelector('.rb-name').value = d.name || '';
        row.querySelector('.rb-formula').value = d.formula || '';
        row.querySelector('.rb-formula').addEventListener('input', buildingCalc);
        row.querySelector('.rb-del').addEventListener('click', () => { row.remove(); buildingCalc(); });
        box.appendChild(row);
        buildingCalc();
    };
    window.addReBuildingGroup = function (d) {
        d = d || {};
        const box = document.getElementById('re-buildings'); if (!box) return;
        const g = document.createElement('div');
        g.className = 'rb-group border border-stone-100 rounded-xl p-3 space-y-2';
        g.innerHTML =
            '<div class="flex items-center gap-2" style="flex-wrap:wrap;">' +
            '<input type="text" class="rb-floor px-2 py-1.5 border border-stone-200 rounded-lg text-xs font-bold focus:outline-none focus:border-[#C59B63]" placeholder="一樓" style="width:110px;">' +
            '<button type="button" class="rb-add px-3 py-1.5 bg-white border border-[#C59B63] text-[#B38952] rounded-lg text-xs font-bold cursor-pointer">＋新增項目</button>' +
            '<button type="button" class="rb-gdel px-2 py-1.5 bg-white border border-red-200 text-red-600 rounded-lg text-sm cursor-pointer" title="刪除此樓層"><i class="fa-regular fa-trash-can"></i></button>' +
            '<span class="rb-subtotal text-xs font-bold text-stone-700" style="flex-basis:100%;white-space:nowrap;"></span></div>' +
            '<div class="rb-rows space-y-2" style="overflow-x:auto;-webkit-overflow-scrolling:touch;"></div>';
        g.querySelector('.rb-floor').value = d.floor || '';
        g.querySelector('.rb-add').addEventListener('click', e => window.addReBuildingRow(e.currentTarget));
        g.querySelector('.rb-gdel').addEventListener('click', () => { g.remove(); buildingCalc(); });
        box.appendChild(g);
        const rows = (d.rows && d.rows.length) ? d.rows : [{}];
        rows.forEach(r => window.addReBuildingRow(g.querySelector('.rb-add'), r));
        buildingCalc();
    };
    function collectBuildings() {
        return Array.from(document.querySelectorAll('#re-buildings .rb-group')).map(g => ({
            floor: g.querySelector('.rb-floor').value.trim(),
            rows: Array.from(g.querySelectorAll('.rb-row')).map(r => ({
                name: r.querySelector('.rb-name').value.trim(),
                formula: r.querySelector('.rb-formula').value.trim(),
                area: r.querySelector('.rb-area').value
            })).filter(x => x.name || x.formula)
        })).filter(x => x.floor || x.rows.length);
    }

    window.openRealEstateModal = async function (id) {
        const modal = document.getElementById('reCaseModal');
        const form = document.getElementById('re-case-form');
        if (!modal || !form) return;
        form.reset();

        const titleEl = document.getElementById('re-modal-title');
        if (id) {
            let item = loadCases().find(c => c.id === id);
            if (window.supabaseClient) {
                try {
                    const { data } = await window.supabaseClient.from('real_estate_cases').select('*').eq('id', id).single();
                    const rec = data && (data.data || data.payload || data.record);
                    if (rec && (!item || (rec.updatedAt || '') >= (item.updatedAt || ''))) {
                        item = { ...item, ...rec };
                        const list = loadCases(); const ix = list.findIndex(c => c.id === id);
                        if (ix >= 0) list[ix] = item; else list.unshift(item);
                        try { saveCases(list); } catch (e) {}
                    }
                } catch (e) {}
            }
            if (item) {
                if (titleEl) titleEl.textContent = '編輯不動產買賣現勘紀錄';
                document.getElementById('re-id').value = item.id || '';
                document.getElementById('re-name').value = item.name || '';
                document.getElementById('re-marketing-name').value = item.marketingName || '';
                document.getElementById('re-total-price').value = item.totalPrice || '';
                document.getElementById('re-unit-price').value = item.unitPrice || '';
                document.getElementById('re-total-floor-price').value = item.totalFloorPrice || '';
                document.getElementById('re-unit-floor-price').value = item.unitFloorPrice || '';
                document.getElementById('re-address').value = item.address || '';
                document.getElementById('re-land-no').value = item.landNo || '';
                document.getElementById('re-zoning').value = item.zoning || '';
                document.getElementById('re-road-width').value = item.roadWidth || '';
                document.getElementById('re-road').value = item.road || '';
                document.getElementById('re-land-area').value = item.landArea || '';
                document.getElementById('re-land-size').value = item.landSize || '';
                document.getElementById('re-power').value = item.power || '';
                document.getElementById('re-water').value = item.water || '';
                document.getElementById('re-build-year').value = item.buildYear || '';
                document.getElementById('re-factory-area').value = item.factoryArea || '';
                document.getElementById('re-factory-size').value = item.factorySize || '';
                document.getElementById('re-floor-area').value = item.floorArea || '';
                document.getElementById('re-crane').value = item.crane || '';
                document.getElementById('re-eave').value = [item.eave, item.ridge].filter(Boolean).join(' / ');
                const pbox = document.getElementById('re-parcels'); if (pbox) pbox.innerHTML = '';
                if (item.parcels && item.parcels.length) item.parcels.forEach(x => window.addReParcel(x));
                else window.addReParcel({ no: item.landNo || '' });
                                document.getElementById('re-geo').value = item.geo || '';
                document.getElementById('re-visit-address').value = item.visitAddress || '';
                const __in = document.getElementById('re-invest-note'); __in.value = item.investNote || ''; setTimeout(() => { __in.style.height = 'auto'; __in.style.height = Math.max(__in.scrollHeight, 120) + 'px'; }, 50);
                const prbox = document.getElementById('re-prices'); if (prbox) prbox.innerHTML = '';
                if (item.prices && item.prices.length) item.prices.forEach(x => window.addRePrice(x));
                else window.addRePrice();
                                const bbox = document.getElementById('re-buildings'); if (bbox) bbox.innerHTML = '';
                if (item.buildings && item.buildings.length) item.buildings.forEach(x => window.addReBuildingGroup(x));
                else window.addReBuildingGroup({ floor: '一樓' });
                                currentPhotos = item.photos ? JSON.parse(JSON.stringify(item.photos)) : [];
                if (!currentPhotos.length && window.supabaseClient) {
                    try {
                        const { data } = await window.supabaseClient.from('real_estate_cases').select('*').eq('id', id).single();
                        const rec = data && (data.data || data.payload || data.record);
                        if (rec && rec.photos && rec.photos.length) currentPhotos = rec.photos;
                    } catch (e) {}
                }
                renderRealEstatePhotoPreview();
            }
        } else {
            if (titleEl) titleEl.textContent = '新增不動產買賣現勘紀錄';
            document.getElementById('re-id').value = '';
            const pbox2 = document.getElementById('re-parcels'); if (pbox2) pbox2.innerHTML = '';
            window.addReParcel();
            const prbox2 = document.getElementById('re-prices'); if (prbox2) prbox2.innerHTML = '';
            window.addRePrice();
            const bbox2 = document.getElementById('re-buildings'); if (bbox2) bbox2.innerHTML = '';
            window.addReBuildingGroup({ floor: '一樓' });
            currentPhotos = [];
            renderRealEstatePhotoPreview();
        }
        modal.classList.remove('hidden');
    };

    window.handleRealEstatePhotoUpload = function (e) {
        Array.from(e.target.files || []).forEach(file => {
            window.ruiliCompressPhoto(file, dataUrl => { currentPhotos.push(dataUrl); renderRealEstatePhotoPreview(); });
        });
        e.target.value = '';
    };
    function renderRealEstatePhotoPreview() {
        const box = document.getElementById('re-photo-preview');
        if (!box) return;
        box.innerHTML = currentPhotos.map((src, i) => `
            <div class="relative rounded-lg overflow-hidden border border-stone-200">
                <img src="${src}" class="w-full h-16 object-cover">
                <button type="button" onclick="window.removeRealEstatePhoto(${i})" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] cursor-pointer">×</button>
            </div>`).join('');
    }
    window.removeRealEstatePhoto = function (i) { currentPhotos.splice(i, 1); renderRealEstatePhotoPreview(); };

    window.closeRealEstateModal = function () {
        document.getElementById('reCaseModal')?.classList.add('hidden');
    };

    window.saveRealEstateCase = async function (e) {
        e.preventDefault();
        const list = loadCases();
        const id = document.getElementById('re-id').value || ('RE-' + Date.now());
        const record = {
            id,
            name: document.getElementById('re-name').value.trim(),
            marketingName: document.getElementById('re-marketing-name').value.trim(),
            totalPrice: document.getElementById('re-total-price').value.trim(),
            unitPrice: document.getElementById('re-unit-price').value.trim(),
            totalFloorPrice: document.getElementById('re-total-floor-price').value.trim(),
            unitFloorPrice: document.getElementById('re-unit-floor-price').value.trim(),
            address: document.getElementById('re-address').value.trim(),
            landNo: document.getElementById('re-land-no').value.trim(),
            parcels: collectParcels(),
            geo: document.getElementById('re-geo').value.trim(),
            prices: collectPrices(),
            visitAddress: document.getElementById('re-visit-address').value.trim(),
            investNote: document.getElementById('re-invest-note').value.trim(),
            buildings: collectBuildings(),
            zoning: document.getElementById('re-zoning').value.trim(),
            roadWidth: document.getElementById('re-road-width').value.trim(),
            road: document.getElementById('re-road').value.trim(),
            landArea: document.getElementById('re-land-area').value.trim(),
            landSize: document.getElementById('re-land-size').value.trim(),
            power: document.getElementById('re-power').value.trim(),
            water: document.getElementById('re-water').value.trim(),
            buildYear: document.getElementById('re-build-year').value.trim(),
            factoryArea: document.getElementById('re-factory-area').value.trim(),
            factorySize: document.getElementById('re-factory-size').value.trim(),
            floorArea: document.getElementById('re-floor-area').value.trim(),
            crane: document.getElementById('re-crane').value.trim(),
            eave: document.getElementById('re-eave').value.trim(),
            photos: currentPhotos,
            updatedAt: new Date().toISOString(),
            branch: (list.find(c => c.id === id)?.branch) || (window.ruiliRole === 'renwu_staff' ? 'RENWU' : 'HQ')
        };

        const idx = list.findIndex(c => c.id === id);
        if (idx >= 0) {
            list[idx] = record;
        } else {
            list.unshift(record);
        }
        let localOk = true;
        try { saveCases(list); } catch { localOk = false; try { saveCases(list.map(x => x.id === record.id ? { ...x, photos: [] } : x)); } catch {} }
        const cloudOk = await cloudUpsert('real_estate_cases', record);
        if (!cloudOk) { alert('雲端儲存失敗，照片可能存不起來，請檢查網路後再按一次儲存。'); return; }
        if (!localOk) alert('照片已存檔雲端');
        window.closeRealEstateModal();
        window.renderRealEstateCasesView();
    };

    window.deleteRealEstateCase = function (id) {
        if (!confirm('確定要刪除這筆不動產買賣紀錄嗎？')) return;
        const list = loadCases().filter(c => c.id !== id);
        saveCases(list);
        cloudDelete('real_estate_cases', id);
        window.renderRealEstateCasesView();
    };

    // 一鍵匯出 A4 PDF
    window.printRealEstateCase = async function (id) {
        injectPrintStyle();
        let item = loadCases().find(c => c.id === id);
        if (!item) return;
        try {
            const sb = window.supabaseClient;
            if (sb) {
                const { data } = await sb.from('real_estate_cases').select('*').eq('id', id).single();
                const rec = data && (data.data || data.payload || data.record);
                if (rec && rec.photos && rec.photos.length && !(item.photos && item.photos.length)) item = { ...item, photos: rec.photos };
            }
        } catch (e) {}

        let area = document.getElementById('re-print-area');
        if (!area) {
            area = document.createElement('div');
            area.id = 're-print-area';
            area.style.display = 'none';
            document.body.appendChild(area);
        } else if (area.parentElement !== document.body) {
            document.body.appendChild(area);
        }

        const today = new Date().toISOString().slice(0, 10);

        const photos = item.photos || [];
        const totalPages = 2 + Math.ceil(photos.length / 2);
        let html = `
            <div class="re-a4-page">
                <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #C59B63; padding-bottom:8px;">
                    <div>
                        <div style="font-size:20px; font-weight:700; color:#2C2A29; letter-spacing:0.15em;">不動產買賣現勘評估表</div>
                        <div style="font-size:11px; color:#78716C; margin-top:2px;">列印日期：${today}</div>
                    </div>
                    <div style="font-size:11px; font-weight:700; color:#C59B63; letter-spacing:0.08em; white-space:nowrap;">天梁不動產股份有限公司</div>
                </div>

                <!-- 案件與價格 -->
                <div class="re-pdf-card">
                    <div class="re-pdf-card-title"><span class="re-pdf-dot"></span><span>一、案件與價格</span></div>
                    <div class="re-pdf-grid">
                        <div class="re-pdf-item full">
                            <div class="re-pdf-label">案件名稱</div>
                            <div class="re-pdf-value" style="font-size:16px; font-weight:700;">${esc(item.name)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">網路行銷案件名稱</div>
                            <div class="re-pdf-value">${esc(item.marketingName)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">總價</div>
                            <div class="re-pdf-value">${esc(item.totalPrice)}</div>
                        </div>
                                                <div class="re-pdf-item">
                            <div class="re-pdf-label">總價底價</div>
                            <div class="re-pdf-value">${esc(item.totalFloorPrice)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">每坪底價</div>
                            <div class="re-pdf-value">${esc(item.unitFloorPrice)}</div>
                        </div>
<div class="re-pdf-item">
                            <div class="re-pdf-label">單價</div>
                            <div class="re-pdf-value">${esc(item.unitPrice)}</div>
                        </div>
                    </div>
                </div>

                <!-- 土地資訊 -->
                <div class="re-pdf-card">
                    <div class="re-pdf-card-title"><span class="re-pdf-dot"></span><span>二、土地資訊</span></div>
                    <div class="re-pdf-grid">
                        <div class="re-pdf-item full">
                            <div class="re-pdf-label">地址</div>
                            <div class="re-pdf-value">${esc(item.address)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">地段地號</div>
                            <div class="re-pdf-value">${esc(item.landNo)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">使用分區</div>
                            <div class="re-pdf-value">${esc(item.zoning)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">路寬</div>
                            <div class="re-pdf-value">${esc(item.roadWidth)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">道路產權</div>
                            <div class="re-pdf-value">${esc(item.road)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">土地面積 (平方公尺/坪)</div>
                            <div class="re-pdf-value">${esc(item.landArea)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">土地面寬 / 深度</div>
                            <div class="re-pdf-value">${esc(item.landSize)}</div>
                        </div>
                    </div>
                </div>

                ${item.parcels && item.parcels.length ? `
                <div class="re-pdf-card">
                    <div class="re-pdf-card-title"><span class="re-pdf-dot"></span><span>地號明細</span></div>
                    <table style="width:100%;border-collapse:collapse;font-size:11px;">
                        <thead><tr>${['地號','所有權人','公告現值','平方公尺','持分','持分平方公尺','持分坪數'].map(h => `<th style="border:1px solid #E5E2DC;padding:4px;background:#FAF8F5;text-align:left;">${h}</th>`).join('')}</tr></thead>
                        <tbody>${item.parcels.map(x => `<tr>${[x.no,x.owner,x.announced,x.area,x.share,x.shareArea,x.sharePing].map(v => `<td style="border:1px solid #E5E2DC;padding:4px;">${esc(v || '')}</td>`).join('')}</tr>`).join('')}
                        <tr><td colspan="3" style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">總面積</td><td style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">${item.parcels.reduce((s,x)=>s+(parseFloat(x.area)||0),0).toFixed(2)} 平方公尺</td><td style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">${(item.parcels.reduce((s,x)=>s+(parseFloat(x.area)||0),0)*0.3025).toFixed(2)} 坪</td><td colspan="2" style="border:1px solid #E5E2DC;padding:4px;"></td></tr>
                        <tr><td colspan="3" style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">總持分</td><td colspan="2" style="border:1px solid #E5E2DC;padding:4px;"></td><td style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">${item.parcels.reduce((s,x)=>s+(parseFloat(x.shareArea)||0),0).toFixed(2)} 平方公尺</td><td style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">${item.parcels.reduce((s,x)=>s+(parseFloat(x.sharePing)||0),0).toFixed(2)} 坪</td></tr></tbody>
                    </table>
                </div>` : ''}

                <!-- 工廠資訊 -->
                <div class="re-pdf-card" style="flex:1;">
                    <div class="re-pdf-card-title"><span class="re-pdf-dot"></span><span>三、工廠資訊</span></div>
                    <div class="re-pdf-grid">
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">起造年份</div>
                            <div class="re-pdf-value">${esc(item.buildYear)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">廠房面積 (平方公尺/坪)</div>
                            <div class="re-pdf-value">${esc(item.factoryArea)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">廠房面寬 / 深度</div>
                            <div class="re-pdf-value">${esc(item.factorySize)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">總樓地板面積 (平方公尺/坪)</div>
                            <div class="re-pdf-value">${esc(item.floorArea)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">天車</div>
                            <div class="re-pdf-value">${esc(item.crane)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">滴水 / 中脊</div>
                            <div class="re-pdf-value">${esc([item.eave, item.ridge].filter(Boolean).join(' / '))}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">電力</div>
                            <div class="re-pdf-value">${esc(item.power)}</div>
                        </div>
                        <div class="re-pdf-item">
                            <div class="re-pdf-label">水源</div>
                            <div class="re-pdf-value">${esc(item.water)}</div>
                        </div>
                    </div>
                </div>

                                <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #EAE4D9; padding-top:8px; font-size:10px; color:#B0A99F; margin-top:auto;">
                    <span>RUILI GROUP</span>
                    <span style="font-family:monospace;">1 / ${totalPages}</span>
                </div>
            </div>
            <div class="re-a4-page">
                <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #C59B63; padding-bottom:8px;">
                    <div style="font-size:16px; font-weight:700; color:#2C2A29; letter-spacing:0.1em;">${esc(item.name)} ｜ 建物與案件調查</div>
                    <div style="font-size:11px; font-weight:700; color:#C59B63; letter-spacing:0.08em; white-space:nowrap;">天梁不動產股份有限公司</div>
                </div>

                ${item.buildings && item.buildings.length ? `
                <div class="re-pdf-card">
                    <div class="re-pdf-card-title"><span class="re-pdf-dot"></span><span>建物明細（面積計算表）</span></div>
                    <table style="width:100%;border-collapse:collapse;font-size:11px;">
                        <thead><tr>${['樓層','名稱','計算式','面積（平方公尺）'].map(h => `<th style="border:1px solid #E5E2DC;padding:4px;background:#FAF8F5;text-align:left;">${h}</th>`).join('')}</tr></thead>
                        <tbody>${item.buildings.map(g => g.rows.map((x,i) => `<tr>${i===0?`<td rowspan="${g.rows.length+1}" style="border:1px solid #E5E2DC;padding:4px;font-weight:700;vertical-align:top;">${esc(g.floor)}</td>`:''}<td style="border:1px solid #E5E2DC;padding:4px;">${esc(x.name)}</td><td style="border:1px solid #E5E2DC;padding:4px;">${esc(x.formula)}</td><td style="border:1px solid #E5E2DC;padding:4px;">${esc(x.area)}</td></tr>`).join('') + `<tr><td colspan="2" style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">${esc(g.floor)}小計</td><td style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">${g.rows.reduce((s,x)=>s+(parseFloat(x.area)||0),0).toFixed(2)}</td></tr>`).join('')}
                        <tr><td colspan="3" style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">總樓地板面積</td><td style="border:1px solid #E5E2DC;padding:4px;font-weight:700;">${item.buildings.reduce((s,g)=>s+g.rows.reduce((a,x)=>a+(parseFloat(x.area)||0),0),0).toFixed(2)} 平方公尺</td></tr></tbody>
                    </table>
                </div>` : ''}

<div class="re-pdf-card">
                    <div class="re-pdf-card-title"><span class="re-pdf-dot"></span><span>四、案件調查</span></div>
                    <div class="re-pdf-grid">
                        <div class="re-pdf-item full">
                            <div class="re-pdf-label">地理環境</div>
                            <div class="re-pdf-value">${esc(item.geo)}</div>
                        </div>
                        <div class="re-pdf-item full">
                            <div class="re-pdf-label">帶看地址</div>
                            <div class="re-pdf-value">${esc(item.visitAddress)}</div>
                        </div>
                        <div class="re-pdf-item full">
                            <div class="re-pdf-label">備註</div>
                            <div class="re-pdf-value">${esc(item.investNote)}</div>
                        </div>
                    </div>
                    ${item.prices && item.prices.length ? `
                    <table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:8px;">
                        <thead><tr>${['實價登錄：地段位置或門牌','總價','交易日期','單價（萬元/坪）','總面積（坪）'].map(h => `<th style="border:1px solid #E5E2DC;padding:4px;background:#FAF8F5;text-align:left;">${h}</th>`).join('')}</tr></thead>
                        <tbody>${item.prices.map(x => `<tr>${[x.loc,x.total,x.date,x.unit,x.area].map(v => `<td style="border:1px solid #E5E2DC;padding:4px;">${esc(v || '')}</td>`).join('')}</tr>` + (x.note ? `<tr><td colspan="5" style="border:1px solid #E5E2DC;padding:4px;">備註：${esc(x.note)}</td></tr>` : '')).join('')}</tbody>
                    </table>` : ''}
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #EAE4D9; padding-top:8px; font-size:10px; color:#B0A99F;">
                    <span>RUILI GROUP</span>
                    <span style="font-family:monospace;">2 / ${totalPages}</span>
                </div>
            </div>
        `;
        for (let i = 0; i < photos.length; i += 2) {
            const pair = photos.slice(i, i + 2);
            const pageNum = 3 + Math.floor(i / 2);
            html += `
            <div class="re-a4-page" style="gap:14px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #C59B63; padding-bottom:8px;">
                    <div style="font-size:16px; font-weight:700; color:#2C2A29; letter-spacing:0.1em;">${esc(item.name)} ｜ 現勘照片</div>
                    <div style="font-size:11px; font-weight:700; color:#C59B63; letter-spacing:0.08em; white-space:nowrap;">天梁不動產股份有限公司</div>
                </div>
                <div style="flex:1; display:flex; flex-direction:column; justify-content:center; gap:18px; min-height:0;">
                    ${pair.map(src => `<div style="flex:1; min-height:0; display:flex; align-items:center; justify-content:center; border:1px solid #EAE4D9; border-radius:10px; padding:12px; background:#FAF8F4;"><img src="${src}" style="max-width:100%; max-height:100%; object-fit:contain; border-radius:6px;"></div>`).join('')}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #EAE4D9; padding-top:8px; font-size:10px; color:#B0A99F;">
                    <span>RUILI GROUP</span><span style="font-family:monospace;">${pageNum} / ${totalPages}</span>
                </div>
            </div>`;
        }
        area.style.display = 'none';
        area.innerHTML = html;

        window.ruiliExportPdf(area, '不動產買賣案件-' + (item.name || item.id) + '.pdf');
    };
})();
