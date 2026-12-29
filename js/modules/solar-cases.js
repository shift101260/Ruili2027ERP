// 工廠型太陽能 / 房屋太陽能（共用 solar_cases 表，data.category 區分）
(function () {
    const TABLE = 'solar_cases';
    const CATS = { factory: '工廠型太陽能', house: '住家型太陽能' };
    const FIELDS = {"factory": [["公司名稱", "text"], ["聯絡人", "text"], ["聯絡電話", "text"], ["Email", "text"], ["工廠地址", "text"], ["產業類型", "text"], ["工廠規模", ["小型（300坪以下）", "中型（300-1000坪）", "大型（1000坪以上）"]], ["是否為屋頂所有權人", ["是", "否（需業主同意）"]], ["屋頂類型", ["鋼構鐵皮屋", "RC 混凝土", "其他"]], ["屋頂面積（坪）", "text"], ["屋頂面積（平方公尺）", "text"], ["屋頂使用年限（年）", "text"], ["是否有漏水問題", ["無", "有"]], ["漏水說明", "text"], ["廠內是否有生產化學用品或排放化學氣體", ["是", "否"]], ["化學用品說明", "text"], ["附近是否有化學製品相關產業", ["是", "否"]], ["附近化學產業說明", "text"], ["廠區是否臨海", ["是", "否"]], ["臨海距離", ["臨海距離1公里以內", "臨海距離1-5公里"]], ["屋頂設備（可複選）", ["空調設備", "排氣設備", "水塔", "管線密集", "無"]], ["遮蔽狀況", ["無", "有"]], ["遮蔽說明", "text"], ["是否有結構計算書", ["有", "無"]], ["是否曾做過結構補強", ["無", "有"]], ["結構補強年份", "text"], ["是否可接受結構檢測", ["是", "否"]], ["是否有違建", ["無", "有"]], ["違建說明", "text"], ["建物使用類別", "text"], ["每月平均電費（元）", "text"], ["契約容量（kW）", "text"], ["是否為高壓用電", ["是", "否"]], ["是否為時間電價", ["是", "否", "不清楚"]], ["用電時段", ["白天為主（適合自用）", "夜間為主", "平均分布"]], ["偏好模式", ["全部躉售", "自發自用（降低電費）", "混合模式"]], ["混合模式說明", "text"], ["是否考慮儲能", ["是", "否", "評估中"]], ["是否有 ESG 或碳盤查需求", ["有", "無", "規劃中"]], ["是否需要綠電憑證（T-REC）", ["是", "否", "不清楚"]], ["合作模式", ["屋頂出租（穩定租金）", "合資開發（收益分潤）", "自建（企業投資）"]], ["是否有預算投資", ["有", "無", "評估中"]], ["是否希望取得完整財務試算", ["是", "否"]], ["備註", "textarea"]], "house": [["屋主姓名", "text"], ["聯絡電話", "text"], ["LINE / Email", "text"], ["住家地址", "text"], ["建物類型", ["透天厝", "華夏", "公寓", "其他"]], ["屋齡（年）", "text"], ["是否為頂樓所有權人", ["是", "否（需管委會同意）"]], ["屋頂類型", ["RC 平屋頂", "鐵皮屋", "斜屋頂", "其他"]], ["屋頂設備（可複選）", ["水塔", "冷氣主機", "電梯機房", "太陽能熱水器", "其他"]], ["遮蔽狀況", ["無明顯遮蔽", "有遮蔽"]], ["遮蔽說明", "text"], ["屋頂使用狀況", ["閒置", "曬衣", "種植", "其他"]], ["是否有違建或增建", ["無", "有"]], ["違建增建說明", "text"], ["是否曾進行防水工程", ["無", "有"]], ["防水工程年份", "text"], ["每月平均電費（元）", "text"], ["是否為時間電價用戶", ["是", "否", "不清楚"]], ["是否考慮儲能系統", ["是", "否", "評估中"]], ["使用模式偏好", ["全部躉售（售電給台電）", "自發自用（降低電費）", "混合模式（自用＋售電）"]], ["合作模式偏好", ["屋頂出租（固定租金）", "共同投資（收益分潤）", "自行投資（完整收益）"]], ["是否有預算自行投資", ["有", "無", "可評估"]], ["是否希望提供收益試算報告", ["是", "否"]], ["備註", "textarea"]]}
;
    let cache = { factory: null, house: null };
    let currentCat = 'factory';
    let editingId = null;
    let photos = [];

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const branch = () => window.ruiliRole === 'renwu_staff' ? 'RENWU' : 'HQ';
    const lsKey = cat => 'ruili_solar_' + cat;

    function loadLocal(cat) {
        try { return JSON.parse(localStorage.getItem(lsKey(cat)) || '[]'); } catch (e) { return []; }
    }
    function saveLocal(cat, list) { try { localStorage.setItem(lsKey(cat), JSON.stringify(list)); } catch (e) { try { localStorage.setItem(lsKey(cat), JSON.stringify(list.map(x => ({ ...x, photos: [] })))); } catch (e2) {} } }

    async function cloudUpsert(rec) {
        const sb = window.supabaseClient; if (!sb) return false;
        const attempts = [
            { id: rec.id, branch: rec.branch, name: rec.name || '', data: rec, updated_at: new Date().toISOString() },
            { id: rec.id, branch: rec.branch, data: rec, updated_at: new Date().toISOString() },
            { id: rec.id, branch: rec.branch, data: rec },
            { id: rec.id, data: rec },
            { id: rec.id, payload: rec }
        ];
        for (const row of attempts) {
            const { error } = await sb.from(TABLE).upsert(row);
            if (!error) return true;
        }
        return false;
    }
    async function cloudDelete(id) {
        const sb = window.supabaseClient; if (!sb) return false;
        const { error } = await sb.from(TABLE).delete().eq('id', id);
        return !error;
    }
    async function sync(cat) {
        const sb = window.supabaseClient;
        let list = loadLocal(cat);
        if (sb) {
            try {
                const { data, error } = await sb.from(TABLE).select('*');
                if (!error && data) {
                    const cloud = data.map(r => r.data || r.payload || r.record || r)
                        .filter(r => r && r.category === cat && (window.ruiliRole !== 'renwu_staff' || (r.branch || 'HQ') === 'RENWU'));
                    const cloudIds = new Set(cloud.map(r => r.id));
                    for (const r of list) if (!cloudIds.has(r.id)) await cloudUpsert(r);
                    const localMap = new Map(list.map(r => [r.id, r]));
                    const mergedCloud = cloud.map(c => { const l = localMap.get(c.id); return (l && (l.updatedAt || '') > (c.updatedAt || '')) ? l : c; });
                    const merged = [...mergedCloud, ...list.filter(r => !cloudIds.has(r.id))];
                    list = merged; saveLocal(cat, list);
                }
            } catch (e) {}
        }
        cache[cat] = list;
        return list;
    }

    window.filterSolarList = function (q) {
        q = (q || '').trim().toLowerCase();
        document.querySelectorAll('#solar-list > div').forEach(el => {
            el.style.display = !q || el.textContent.toLowerCase().includes(q) ? '' : 'none';
        });
    };
    window.renderSolarCasesView = async function (cat) {
        currentCat = cat;
        const view = document.getElementById('view-content');
        view.innerHTML = '<p style="color:#78716C;font-size:13px;">載入中...</p>';
        const list = await sync(cat);
        const cards = list.map(r => `
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 py-3 rounded-xl border border-[#E5E2DC] bg-[#FAFAF8] hover:border-[#C59B63] transition">
                <div class="w-full min-w-0">
                    <div class="font-bold text-sm text-[#2C2A29] truncate">${esc(r.name || '未命名')}</div>
                    <div class="text-xs text-[#C59B63] font-semibold mt-0.5">${esc((r.fields && (r.fields['工廠地址'] || r.fields['住家地址'])) || r.date || '')}</div>
                </div>
                <div class="flex items-center justify-end gap-1.5 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-200/60">
                    <button type="button" onclick="exportSolarPdf('${r.id}')" class="px-3 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"><i class="fa-solid fa-file-pdf mr-1"></i>列印 / 匯出PDF</button>
                    <button type="button" onclick="openSolarCaseModal('${r.id}')" class="px-3 py-1.5 bg-white hover:bg-stone-100 border border-[#E5E2DC] text-stone-700 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap">編輯</button>
                    <button type="button" onclick="deleteSolarCase('${r.id}')" class="p-1.5 text-stone-400 hover:text-rose-500 hover:bg-rose-50 border-0 bg-transparent rounded-lg cursor-pointer shrink-0" title="刪除"><i class="fa-regular fa-trash-can"></i></button>
                </div>
            </div>`).join('');
        view.innerHTML = `
            <div class="space-y-3">
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-[#E5E2DC]">
                    <div class="flex items-center gap-2 shrink-0">
                        <i class="fa-solid ${cat === 'factory' ? 'fa-industry' : 'fa-solar-panel'} text-[#C59B63] text-base"></i>
                        <h2 class="text-base font-bold text-[#2C2A29] m-0 whitespace-nowrap">${CATS[cat]}</h2>
                        <span class="px-2 py-0.5 bg-[#F5F4F0] text-stone-600 rounded-full text-[11px] font-bold whitespace-nowrap">${list.length} 筆</span>
                    </div>
                    <div class="flex items-center gap-2 w-full sm:w-auto">
                        <input type="text" oninput="window.filterSolarList(this.value)" placeholder="搜尋案件..." class="flex-1 min-w-0 sm:w-64 px-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs focus:outline-none focus:border-[#C59B63]">
                        <button onclick="openSolarCaseModal()" class="px-3.5 py-1.5 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap"><i class="fa-solid fa-plus"></i><span>新增案件</span></button>
                    </div>
                </div>
                <div id="solar-list" class="space-y-2.5">${cards || '<p class="text-xs text-stone-400">尚無資料，按右上新增。</p>'}</div>
            </div>
            <div id="solar-case-modal" class="hidden fixed inset-0 z-[95] items-center justify-center p-3 bg-black/60" style="display:none">
                <div class="bg-[#FAF8F5] rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-3">
                    <div class="flex items-center justify-between">
                        <h3 class="text-sm font-bold m-0">新增 / 編輯 ${CATS[cat]}</h3>
                        <button onclick="closeSolarCaseModal()" class="bg-transparent border-0 text-stone-500 cursor-pointer text-base">×</button>
                    </div>
                    <div id="solar-fields" class="space-y-3"></div>
                    <div><label class="block text-[11px] font-bold text-stone-600 mb-1">照片（屋頂現況等）</label>
                    <input type="file" id="solar-photos" accept="image/*" multiple class="text-xs">
                    <div id="solar-photo-preview" class="flex gap-2 flex-wrap pt-2"></div></div>
                    <div class="flex justify-end gap-2 pt-1">
                        <button onclick="closeSolarCaseModal()" class="px-5 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold cursor-pointer">取消</button>
                        <button onclick="saveSolarCase()" class="px-5 py-2 bg-[#C59B63] hover:bg-[#B38952] text-white border-0 rounded-xl text-xs font-bold cursor-pointer">✓ 儲存</button>
                    </div>
                </div>
            </div>`;
        const fileInput = document.getElementById('solar-photos');
        fileInput.addEventListener('change', () => {
            [...fileInput.files].forEach(f => {
                window.ruiliCompressPhoto(f, dataUrl => { photos.push(dataUrl); renderPhotoPreview(); });
            });
        });
    };

    function renderPhotoPreview() {
        const box = document.getElementById('solar-photo-preview');
        if (box) box.innerHTML = photos.map((p, i) => `<span class="relative"><img src="${p}" class="w-16 h-16 object-cover rounded-lg border border-stone-200"><button onclick="removeSolarPhoto(${i})" class="absolute -top-1 -right-1 bg-rose-500 text-white border-0 rounded-full w-4 h-4 text-[10px] cursor-pointer">×</button></span>`).join('');
    }
    window.removeSolarPhoto = function (i) { photos.splice(i, 1); renderPhotoPreview(); };

    window.openSolarCaseModal = function (id) {
        editingId = id || null;
        const list = cache[currentCat] || loadLocal(currentCat);
        const r = id ? list.find(x => x.id === id) : null;
        photos = r && r.photos ? [...r.photos] : [];
        const box = document.getElementById('solar-fields');
        const vals = (r && r.fields) || {};
        box.innerHTML = FIELDS[currentCat].map(([label, type], i) => {
            const v = vals[label] || '';
            const cls = 'w-full box-border px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs';
            let input;
            if (Array.isArray(type)) {
                input = `<select data-solar-field="${label}" class="${cls}"><option value=""></option>${type.map(o => `<option value="${o}" ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
            } else if (type === 'textarea') {
                input = `<textarea data-solar-field="${label}" rows="3" class="${cls}">${esc(v)}</textarea>`;
            } else {
                input = `<input type="text" data-solar-field="${label}" value="${esc(v)}" class="${cls}">`;
            }
            return `<div><label class="block text-[11px] font-bold text-stone-600 mb-1">${label}</label>${input}</div>`;
        }).join('');
        renderPhotoPreview();
        const m = document.getElementById('solar-case-modal');
        m.classList.remove('hidden'); m.style.display = 'flex';
    };
    window.closeSolarCaseModal = function () {
        const m = document.getElementById('solar-case-modal');
        if (m) { m.classList.add('hidden'); m.style.display = 'none'; }
    };
    window.saveSolarCase = async function () {
        const fields = {};
        document.querySelectorAll('[data-solar-field]').forEach(el => { if (el.value) fields[el.dataset.solarField] = el.value; });
        const name = fields['公司名稱'] || fields['屋主姓名'] || '';
        if (!name) { alert('請輸入' + (currentCat === 'factory' ? '公司名稱' : '屋主姓名')); return; }
        const rec = {
            id: editingId || 'solar-' + Date.now(),
            category: currentCat,
            branch: branch(),
            date: new Date().toISOString().slice(0,10),
            name,
            fields,
            photos,
            updatedAt: new Date().toISOString()
        };
        let list = cache[currentCat] || loadLocal(currentCat);
        const idx = list.findIndex(x => x.id === rec.id);
        if (idx >= 0) list[idx] = rec; else list.unshift(rec);
        saveLocal(currentCat, list); cache[currentCat] = list;
        const ok = await cloudUpsert(rec);
        if (!ok) { alert('雲端儲存失敗，資料可能存不起來，請檢查網路後再按一次儲存。'); return; }
        closeSolarCaseModal();
        renderSolarCasesView(currentCat);
    };
    window.exportSolarPdf = function (id) {
        const list = cache[currentCat] || loadLocal(currentCat);
        const r = list.find(x => x.id === id); if (!r) return;
        const filled = FIELDS[currentCat];
        const photos = r.photos || [];
        const perPage = 16;
        const fieldPages = Math.max(1, Math.ceil(filled.length / perPage));
        const totalPages = fieldPages + Math.ceil(photos.length / 2);
        const pageStyle = 'width:794px;height:1123px;padding:48px 56px;box-sizing:border-box;background:#fff;display:flex;flex-direction:column;font-family:"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;color:#2C2A29;overflow:hidden;';
        let html = '';
        for (let pg = 0; pg < fieldPages; pg++) {
            const rows = filled.slice(pg * perPage, (pg + 1) * perPage).map(([label]) =>
                `<div style="display:flex;border-bottom:1px dashed #E5E2DC;padding:9px 2px;"><div style="width:38%;font-size:13px;font-weight:700;color:#8A6D3B;">${esc(label)}</div><div style="flex:1;font-size:14px;">${esc((r.fields || {})[label] || '—')}</div></div>`).join('');
            html += `<div class="eval-a4-page" style="${pageStyle}">
                <div style="height:4px;background:#C59B63;border-radius:2px;"></div>
                <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 0 6px;">
                    <span style="font-size:12px;font-weight:700;letter-spacing:0.25em;color:#C59B63;">睿立集團</span>
                    <span style="font-size:12.5px;font-weight:700;color:#fff;background:#C59B63;padding:5px 16px;border-radius:999px;">${CATS[currentCat]}</span>
                </div>
                <div style="font-size:26px;font-weight:800;margin:10px 0 4px;">${esc(r.name || CATS[currentCat] + '評估申請表')}</div>
                <div style="font-size:12px;color:#999;margin-bottom:14px;">列印日期：${new Date().toISOString().slice(0,10)}</div>
                <div>${rows || '<div style="font-size:13px;color:#999;">（尚未填寫欄位）</div>'}</div>
                <div style="margin-top:auto;display:flex;justify-content:space-between;border-top:1px solid #EAE4D9;padding-top:12px;">
                    <span style="font-size:10px;letter-spacing:0.2em;color:#B0A99F;">RUILI GROUP</span>
                    <span style="font-size:10px;color:#B0A99F;font-family:monospace;">${pg + 1} / ${totalPages}</span>
                </div></div>`;
        }
        for (let i = 0; i < photos.length; i += 2) {
            const pair = photos.slice(i, i + 2);
            html += `<div class="eval-a4-page" style="${pageStyle}">
                <div style="height:4px;background:#C59B63;border-radius:2px;"></div>
                <div style="font-size:18px;font-weight:800;margin:18px 0 14px;">照片</div>
                ${pair.map(p => `<img src="${p}" style="width:100%;max-height:460px;object-fit:contain;border-radius:10px;margin-bottom:16px;">`).join('')}
                <div style="margin-top:auto;display:flex;justify-content:space-between;border-top:1px solid #EAE4D9;padding-top:12px;">
                    <span style="font-size:10px;letter-spacing:0.2em;color:#B0A99F;">RUILI GROUP</span>
                    <span style="font-size:10px;color:#B0A99F;font-family:monospace;">${fieldPages + i / 2 + 1} / ${totalPages}</span>
                </div></div>`;
        }
        const area = document.createElement('div');
        area.innerHTML = html;
        document.body.appendChild(area);
        const name = r.name || r.id;
        Promise.resolve(window.ruiliExportPdf(area, CATS[currentCat] + '-' + name + '.pdf')).finally(() => area.remove());
    };
    window.deleteSolarCase = async function (id) {
        if (!confirm('確定刪除這筆？')) return;
        let list = (cache[currentCat] || loadLocal(currentCat)).filter(x => x.id !== id);
        saveLocal(currentCat, list); cache[currentCat] = list;
        const ok = await cloudDelete(id);
        if (!ok) alert('雲端刪除失敗，這筆可能還在雲端，請檢查網路後再刪一次。');
        renderSolarCasesView(currentCat);
    };
})();
