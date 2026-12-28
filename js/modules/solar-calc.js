// 太陽能試算
function setSolarText(id, text) { const el = document.getElementById(id); if (el) el.textContent = text; }
window.openSolarModal = function() {
    const m = document.getElementById('solar-modal');
    if (m) { m.classList.remove('hidden'); m.classList.add('flex'); m.style.setProperty('display','flex','important'); }
    window.calculateSolarAll();
};
window.closeSolarModal = function() {
    const m = document.getElementById('solar-modal');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); m.style.setProperty('display','none','important'); }
};
window.toggleSolarRefModal = function(show) {
    const m = document.getElementById('solar-ref-modal');
    if (!m) return;
    m.classList.toggle('hidden', !show);
    m.classList.toggle('flex', !!show);
    m.style.setProperty('display', show ? 'flex' : 'none', 'important');
};
window.calculateSolarAll = function() {
    try {
        const v = id => parseFloat(document.getElementById(id)?.value || 0);
        const roofPing = v('solar-roof-ping');
        const price = parseFloat(document.getElementById('solar-taipower-price')?.value || 4.5);
        const daily = (roofPing / 1.5) * (590 / 1000) * 4;
        const annualGen = daily * 365;
        const annualRev = annualGen * price;
        const estB = annualRev * 0.06;
        const estC = v('solar-est-rent-ping') * v('solar-est-rent-unit-price') * 12;
        const estD = annualGen * v('solar-est-green-price');
        let estTotal = annualRev + estB + (estC > 0 ? estC : 0) + (estD > 0 ? estD : 0);
        setSolarText('res-solar-daily-gen', daily.toFixed(1) + ' 度');
        setSolarText('res-solar-monthly-gen', Math.round(daily * 30).toLocaleString() + ' 度');
        setSolarText('res-solar-annual-gen', Math.round(annualGen).toLocaleString() + ' 度');
        setSolarText('res-solar-monthly-rev', 'NT$ ' + Math.round(annualRev / 12).toLocaleString());
        setSolarText('res-solar-annual-rev', 'NT$ ' + Math.round(annualRev).toLocaleString());
        setSolarText('res-solar-est-b', 'NT$ ' + Math.round(estB).toLocaleString());
        setSolarText('res-solar-est-c', 'NT$ ' + Math.round(estC).toLocaleString());
        setSolarText('res-solar-est-d', 'NT$ ' + Math.round(estD).toLocaleString());
        setSolarText('res-solar-est-total', 'NT$ ' + Math.round(estTotal).toLocaleString());

        const panelCount = v('solar-panel-count');
        const panelWatt = parseFloat(document.getElementById('solar-panel-watt')?.value || 590);
        const calcGen = panelCount > 0 ? panelCount * panelWatt / 1000 * 4 * 365 : 0;
        const calcRev = calcGen * price;
        const calcB = calcRev * 0.06;
        const calcC = v('solar-rent-ping') * v('solar-rent-unit-price') * 12;
        const calcD = calcGen * v('solar-green-price');
        let total = calcRev + calcB + (calcC > 0 ? calcC : 0) + (calcD > 0 ? calcD : 0);
        const cost = v('solar-total-cost');
        const payback = (total > 0 && cost > 0) ? cost / total : 0;
        setSolarText('res-solar-calc-a', 'NT$ ' + Math.round(calcRev).toLocaleString());
        setSolarText('res-solar-calc-b', 'NT$ ' + Math.round(calcB).toLocaleString());
        setSolarText('res-solar-calc-c', 'NT$ ' + Math.round(calcC).toLocaleString());
        setSolarText('res-solar-calc-d', 'NT$ ' + Math.round(calcD).toLocaleString());
        setSolarText('res-solar-total-rev', 'NT$ ' + Math.round(total).toLocaleString());
        setSolarText('res-solar-payback-years', (payback > 0 && isFinite(payback)) ? payback.toFixed(1) + ' 年' : '0.0 年');
    } catch (e) { console.error('太陽能試算異常已被攔截：', e); }
};
