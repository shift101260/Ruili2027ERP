// 工具專區資料與功能模組

const TOOL_GROUPS = [
    {
        category: '一般調查',
        icon: 'fa-map-location-dot',
        iconColor: 'text-emerald-600',
        items: [
            { name: '測繪雲', desc: '地籍圖快速定位與查詢', url: 'https://maps.nlsc.gov.tw/T09/mobilemap.action', id: 'nlsc', icon: 'fa-map', box: 'bg-emerald-50 text-emerald-700' },
            { name: '商業司', desc: '企業背景與登記資訊', url: 'https://findbiz.nat.gov.tw/fts/query/QueryBar/queryInit.do?disj=26AB7560D2261C68C6ACED2F1A9BDD54&fhl=zh_TW', id: 'findbiz', icon: 'fa-building', box: 'bg-sky-50 text-sky-600' },
            { name: '工廠登記證', desc: '工廠登記資料查驗', url: 'https://serv.gcis.nat.gov.tw/Fidbweb/index.jsp', id: 'fidb', icon: 'fa-industry', box: 'bg-amber-50 text-amber-600' },
            { name: '法學資料庫', desc: '司法院裁判書查詢', url: 'https://judgment.judicial.gov.tw/LAW_Mobile_FJUD/FJUD/default.aspx', id: 'law', icon: 'fa-scale-balanced', box: 'bg-indigo-50 text-indigo-600' },
            { name: '農林行航照', desc: '歷史航空照片圖資', url: 'https://www.asrs.gov.tw/', id: 'asrs', icon: 'fa-plane-up', box: 'bg-teal-50 text-teal-600' },
            { name: '特登公開資訊', desc: '特定工廠名單與公告', url: 'https://sdd.nat.gov.tw/FactoryMCLA/web/information/list.php', id: 'sdd', icon: 'fa-file-pdf', box: 'bg-orange-50 text-orange-600' }
        ]
    },
    {
        category: '不動產買賣調查',
        icon: 'fa-calculator',
        iconColor: 'text-indigo-600',
        items: [
            { name: '實價登錄', desc: '不動產交易行情查詢', url: 'https://lvr.land.moi.gov.tw/', id: 'lvr', icon: 'fa-chart-simple', box: 'bg-indigo-50 text-indigo-600' },
            { name: '嫌惡設施', desc: '周邊環境與設施檢視', url: 'https://www.map.com.tw', id: 'map_com', icon: 'fa-triangle-exclamation', box: 'bg-rose-50 text-rose-600' },
            { name: '土壤液化', desc: '地質敏感與潛勢圖', url: 'https://www.liquid.net.tw/cgs/Web/Map.aspx', id: 'liquid', icon: 'fa-water', box: 'bg-cyan-50 text-cyan-600' },
            { name: '謄本調閱', desc: '地政電傳謄本申請', url: 'https://ep1.land.nat.gov.tw/Home/EpaperManual1', id: 'ep1', icon: 'fa-file-lines', box: 'bg-purple-50 text-purple-600' },
            { name: '光特謄本調閱', desc: '快速謄本查詢系統', url: 'https://pqt-kcgetw.land.nat.gov.tw/Logout.action', id: 'pqt', icon: 'fa-bolt', box: 'bg-violet-50 text-violet-600' },
            { name: '高雄使用分區', desc: '都市計畫分區查詢', url: 'https://urban-web.kcg.gov.tw/KDA/web_page/KDAN030100.jsp?PK01=KDA010400', id: 'kcg_urban', icon: 'fa-city', box: 'bg-blue-50 text-blue-600' }
        ]
    },
    {
        category: '睿立官方網站',
        icon: 'fa-globe',
        iconColor: 'text-[#C59B63]',
        items: [
            { name: '官方網站', desc: '睿立／元業前台首頁', url: 'https://www.yuanyeh.com.tw/', id: 'yuanyeh_web', icon: 'fa-globe', box: 'bg-[#FAF3E6] text-[#B38952]' },
            { name: '官方網站後台', desc: '網站內容管理入口', url: 'https://www.yuanyeh.com.tw/AWS-Backyard/login', id: 'yuanyeh_admin', icon: 'fa-sliders', box: 'bg-stone-100 text-stone-700' }
        ]
    }
];

window.openToolPopup = function(url, winId, name) {
    const width = 1100;
    const height = 760;
    window._popupCount = ((window._popupCount || 0) + 1) % 6;
    const offset = window._popupCount * 28;
    const left = Math.max(40, Math.round((window.screen.width - width) / 2) + offset);
    const top = Math.max(40, Math.round((window.screen.height - height) / 2) + offset);

    const features = `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes,status=yes`;
    const popup = window.open(url, `ruili_tool_${winId}`, features);
    if (!popup) {
        alert(`瀏覽器封鎖了「${name}」的彈跳視窗，請在網址列右側允許彈出式視窗。`);
    } else {
        popup.focus();
    }
};

window.copyToolUrl = function(e, url, btnEl) {
    e.stopPropagation();
    navigator.clipboard.writeText(url).then(() => {
        const icon = btnEl.querySelector('i');
        if (icon) icon.className = 'fa-solid fa-check text-emerald-600';
        btnEl.classList.add('bg-emerald-50', 'border-emerald-200');
        btnEl.title = '已複製網址！';
        setTimeout(() => {
            if (icon) icon.className = 'fa-regular fa-copy';
            btnEl.classList.remove('bg-emerald-50', 'border-emerald-200');
            btnEl.title = '複製網址';
        }, 1400);
    }).catch(() => {
        prompt('複製失敗，請手動複製網址：', url);
    });
};

window.renderToolsView = function() {
    let html = `<div class="space-y-7">`;
    TOOL_GROUPS.forEach(group => {
        html += `
            <div>
                <h3 class="text-[15px] font-bold text-stone-700 mb-3.5 flex items-center gap-2 tracking-wide">
                    <i class="fa-solid ${group.icon} ${group.iconColor} text-base"></i>
                    <span>${group.category}</span>
                </h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        `;
        group.items.forEach(item => {
            const safeUrl = item.url.replace(/'/g, "\\'");
            const safeName = item.name.replace(/'/g, "\\'");
            html += `
                <div onclick="openToolPopup('${safeUrl}', '${item.id}', '${safeName}')" class="group bg-white border border-[#E5E2DC] rounded-2xl p-4 flex items-center gap-3.5 cursor-pointer hover:border-[#C59B63] hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
                    <div class="w-12 h-12 rounded-xl ${item.box} flex items-center justify-center text-lg shrink-0 transition-transform duration-200 group-hover:scale-105">
                        <i class="fa-solid ${item.icon}"></i>
                    </div>
                    <div class="min-w-0 flex-1">
                        <div class="font-bold text-[#2C2A29] text-[14px] leading-snug truncate">${item.name}</div>
                        <div class="text-[11px] text-stone-400 truncate mt-0.5">${item.desc}</div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                        <button type="button" onclick="copyToolUrl(event, '${safeUrl}', this)" title="複製網址" class="w-7 h-7 rounded-lg border border-transparent hover:border-[#E5E2DC] hover:bg-stone-50 text-stone-400 hover:text-stone-700 flex items-center justify-center transition cursor-pointer bg-transparent">
                            <i class="fa-regular fa-copy text-xs"></i>
                        </button>
                        <span title="彈窗查詢" class="w-7 h-7 rounded-lg text-stone-300 group-hover:text-[#C59B63] flex items-center justify-center transition">
                            <i class="fa-solid fa-up-right-from-square text-xs"></i>
                        </span>
                    </div>
                </div>
            `;
        });
        html += `</div></div>`;
    });
    html += `</div>`;
    return html;
};
