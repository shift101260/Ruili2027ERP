// 土地變更評估與回饋金試算
window.openLandChangeModal = function() {
    const m = document.getElementById('land-change-modal');
    if (m) { m.classList.remove('hidden'); m.style.display = 'flex'; }
    if (!document.querySelector('.feedback-row')) window.addFeedbackRow();
};
window.closeLandChangeModal = function() {
    const m = document.getElementById('land-change-modal');
    if (m) { m.classList.add('hidden'); m.style.display = 'none'; }
};
window.calcFactoryArea = function(input) {
    const parent = input.closest('div.p-3');
    if (!parent) return;
    const sqm = parseFloat(input.value) || 0;
    const ping = parent.querySelector('.factory-ping');
    if (ping) ping.value = sqm > 0 ? (sqm * 0.3025).toFixed(2) + ' 坪' : '';
};
window.calcPing = function(inputEl, outputId) {
    const val = parseFloat(inputEl.value || 0);
    const t = document.getElementById(outputId);
    if (t) t.value = (val * 0.3025).toFixed(2) + ' 坪';
};
window.addFeedbackRow = function() {
    const c = document.getElementById('feedback-rows-container');
    if (!c) return;
    c.insertAdjacentHTML('beforeend', `
        <div class="feedback-row grid grid-cols-[1.5fr_1fr_1fr_1.2fr_1.2fr_32px] gap-2 items-center bg-white p-2 rounded-lg border border-stone-200 text-xs min-w-[580px]">
            <input type="text" placeholder="例：頂番段123地號" class="px-2 py-1 border border-stone-300 rounded-lg focus:outline-none focus:border-[#C59B63]">
            <input type="number" step="0.01" placeholder="面積(㎡)" oninput="window.calcFeedbackTotal()" class="fb-area px-2 py-1 border border-stone-300 rounded-lg font-mono focus:outline-none focus:border-[#C59B63]">
            <input type="number" step="0.01" placeholder="公告現值" oninput="window.calcFeedbackTotal()" class="fb-price px-2 py-1 border border-stone-300 rounded-lg font-mono focus:outline-none focus:border-[#C59B63]">
            <select onchange="window.calcFeedbackTotal()" class="fb-zone px-2 py-1 border border-stone-300 rounded-lg bg-white font-medium focus:outline-none focus:border-[#C59B63]">
                <option value="都內">都內 (×0.1)</option>
                <option value="非都">非都 (×0.5)</option>
            </select>
            <span class="fb-result font-bold text-emerald-700 text-xs font-mono text-center">NT$ 0</span>
            <button type="button" onclick="this.closest('.feedback-row').remove(); window.calcFeedbackTotal();" class="text-stone-400 hover:text-rose-600 cursor-pointer flex justify-center p-1 transition rounded-lg hover:bg-rose-50 bg-transparent border-0" title="刪除">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>`);
};
window.calcFeedbackTotal = function() {
    let total = 0;
    document.querySelectorAll('.feedback-row').forEach(row => {
        const area = parseFloat(row.querySelector('.fb-area')?.value) || 0;
        const price = parseFloat(row.querySelector('.fb-price')?.value) || 0;
        const zone = row.querySelector('.fb-zone')?.value;
        const sub = zone === '都內' ? area * price * 0.1 : zone === '非都' ? area * price * 0.5 : 0;
        const span = row.querySelector('.fb-result');
        if (span) span.textContent = 'NT$ ' + Math.round(sub).toLocaleString();
        total += sub;
    });
    const g = document.getElementById('feedback-grand-total');
    if (g) g.textContent = 'NT$ ' + Math.round(total).toLocaleString();
};
window.calcUrbanAltTotal = function() {
    const area = parseFloat(document.getElementById('urban-alt-area')?.value) || 0;
    const price = parseFloat(document.getElementById('urban-alt-price')?.value) || 0;
    const r = document.getElementById('urban-alt-result');
    if (r) r.value = 'NT$ ' + Math.round(area * 0.3 * price * 0.5).toLocaleString();
};
