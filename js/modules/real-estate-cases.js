/**
 * 睿立集團 ERP - 不動產買賣案件資料表模組
 * 對應左側選單：real-estate-cases
 */
(function () {
    const STORAGE_KEY = 'RUILI_REAL_ESTATE_CASES_2026';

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

    // 供左側選單 switchModule('real-estate-cases') 呼叫
    window.renderRealEstateCasesView = function () {
        const viewContent = document.getElementById('view-content');
        if (!viewContent) return;
        viewContent.classList.remove('tools-mode');

        const cases = loadCases();
        viewContent.innerHTML = `
            <div class="space-y-4">
                <!-- 頂部工具列（手機版上下兩排、電腦版左右並排） -->
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-[#E5E2DC]">
                    <div class="flex items-center gap-2 shrink-0">
                        <i class="fa-solid fa-house-chimney text-[#C59B63] text-base"></i>
                        <h2 class="text-base font-bold text-[#2C2A29] m-0 whitespace-nowrap">不動產買賣案件資料表</h2>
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
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">總價</label>
                                    <input type="text" id="re-total-price" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">單價</label>
                                    <input type="text" id="re-unit-price" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">實價登錄</label>
                                    <input type="text" id="re-real-price" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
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
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">公告現值</label>
                                    <input type="text" id="re-announced-value" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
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
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">滴水</label>
                                    <input type="text" id="re-eave" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">中脊</label>
                                    <input type="text" id="re-ridge" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                                </div>
                                <div class="sm:col-span-2">
                                    <label class="block text-[11px] font-bold text-stone-600 mb-1">備註</label>
                                    <textarea id="re-note" rows="3" class="w-full box-border px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63] resize-y"></textarea>
                                </div>
                            </div>
                        </div>
                    </form>

                    <div class="px-5 py-3 border-t border-[#E5E2DC] bg-white flex items-center justify-end gap-2 shrink-0">
                        <button type="button" onclick="window.closeRealEstateModal()" class="px-4 py-2 bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer">取消</button>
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
            return `<div class="text-center py-10 text-stone-400 text-xs bg-[#FAFAF8] border border-dashed border-[#E5E2DC] rounded-xl">尚無不動產買賣案件紀錄，點擊「新增現勘紀錄」開始建立。</div>`;
        }
        return list.map(item => `
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 py-3 bg-[#FAFAF8] border border-[#E5E2DC] hover:border-[#C59B63] rounded-xl transition">
                <div class="w-full min-w-0">
                    <div class="font-bold text-sm text-[#2C2A29] truncate">${item.name || '未命名案件'}</div>
                    <div class="text-[11px] text-stone-500 mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                        ${item.totalPrice ? `<span>總價：<strong class="text-stone-700">${item.totalPrice}</strong></span>` : ''}
                        ${item.unitPrice ? `<span>單價：<strong class="text-stone-700">${item.unitPrice}</strong></span>` : ''}
                        ${item.address ? `<span>地址：${item.address}</span>` : ''}
                        ${item.landNo ? `<span>地號：${item.landNo}</span>` : ''}
                    </div>
                </div>
                <div class="flex items-center justify-end gap-1.5 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-200/60">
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
        const filtered = loadCases().filter(c =>
            (c.name || '').toLowerCase().includes(q) ||
            (c.address || '').toLowerCase().includes(q) ||
            (c.landNo || '').toLowerCase().includes(q)
        );
        const container = document.getElementById('re-cases-list-container');
        if (container) container.innerHTML = renderListHtml(filtered);
    };

    window.openRealEstateModal = function (id) {
        const modal = document.getElementById('reCaseModal');
        const form = document.getElementById('re-case-form');
        if (!modal || !form) return;
        form.reset();

        const titleEl = document.getElementById('re-modal-title');
        if (id) {
            const item = loadCases().find(c => c.id === id);
            if (item) {
                if (titleEl) titleEl.textContent = '編輯不動產買賣現勘紀錄';
                document.getElementById('re-id').value = item.id || '';
                document.getElementById('re-name').value = item.name || '';
                document.getElementById('re-total-price').value = item.totalPrice || '';
                document.getElementById('re-unit-price').value = item.unitPrice || '';
                document.getElementById('re-real-price').value = item.realPrice || '';
                document.getElementById('re-address').value = item.address || '';
                document.getElementById('re-land-no').value = item.landNo || '';
                document.getElementById('re-zoning').value = item.zoning || '';
                document.getElementById('re-announced-value').value = item.announcedValue || '';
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
                document.getElementById('re-eave').value = item.eave || '';
                document.getElementById('re-ridge').value = item.ridge || '';
                document.getElementById('re-note').value = item.note || '';
            }
        } else {
            if (titleEl) titleEl.textContent = '新增不動產買賣現勘紀錄';
            document.getElementById('re-id').value = '';
        }
        modal.classList.remove('hidden');
    };

    window.closeRealEstateModal = function () {
        document.getElementById('reCaseModal')?.classList.add('hidden');
    };

    window.saveRealEstateCase = function (e) {
        e.preventDefault();
        const list = loadCases();
        const id = document.getElementById('re-id').value || ('RE-' + Date.now());
        const record = {
            id,
            name: document.getElementById('re-name').value.trim(),
            totalPrice: document.getElementById('re-total-price').value.trim(),
            unitPrice: document.getElementById('re-unit-price').value.trim(),
            realPrice: document.getElementById('re-real-price').value.trim(),
            address: document.getElementById('re-address').value.trim(),
            landNo: document.getElementById('re-land-no').value.trim(),
            zoning: document.getElementById('re-zoning').value.trim(),
            announcedValue: document.getElementById('re-announced-value').value.trim(),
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
            ridge: document.getElementById('re-ridge').value.trim(),
            note: document.getElementById('re-note').value.trim()
        };

        const idx = list.findIndex(c => c.id === id);
        if (idx >= 0) {
            list[idx] = record;
        } else {
            list.unshift(record);
        }
        saveCases(list);
        window.closeRealEstateModal();
        window.renderRealEstateCasesView();
    };

    window.deleteRealEstateCase = function (id) {
        if (!confirm('確定要刪除這筆不動產買賣紀錄嗎？')) return;
        const list = loadCases().filter(c => c.id !== id);
        saveCases(list);
        window.renderRealEstateCasesView();
    };
})();
