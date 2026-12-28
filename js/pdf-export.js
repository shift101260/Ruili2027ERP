/**
 * 睿立 ERP｜手機 PDF 匯出 (js/pdf-export.js)
 * 手機瀏覽器 window.print() 常常沒反應，改為直接產生 PDF 檔案：
 * 手機跳分享選單（可存檔案、傳 LINE），電腦直接下載。
 */
window.ruiliExportPdf = async function (area, filename) {
    if (!window.html2canvas || !window.jspdf) {
        alert('PDF 元件還沒載入完成，請等幾秒再按一次。');
        return;
    }
    const pages = area.querySelectorAll('.eval-a4-page, .re-a4-page');
    const targets = pages.length ? Array.from(pages) : [area];

    // 把列印區暫時顯示在畫面外，讓截圖元件讀得到
    const prevDisplay = area.style.display;
    area.style.display = 'block';
    area.style.position = 'fixed';
    area.style.left = '-10000px';
    area.style.top = '0';
    area.style.width = '794px';
    area.style.background = '#ffffff';

    try {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
        for (let i = 0; i < targets.length; i++) {
            const canvas = await window.html2canvas(targets[i], {
                scale: 2, useCORS: true, backgroundColor: '#ffffff', width: 794
            });
            const img = canvas.toDataURL('image/jpeg', 0.92);
            if (i > 0) pdf.addPage();
            pdf.addImage(img, 'JPEG', 0, 0, 210, 297);
        }
        const blob = pdf.output('blob');
        const file = new File([blob], filename, { type: 'application/pdf' });
        const isMobile = /iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);
        if (isMobile && navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: filename });
        } else if (window.showSaveFilePicker) {
            // 電腦版：跳出儲存視窗，可選桌面等位置
            try {
                const handle = await window.showSaveFilePicker({
                    suggestedName: filename,
                    types: [{ description: 'PDF 檔案', accept: { 'application/pdf': ['.pdf'] } }]
                });
                const writable = await handle.createWritable();
                await writable.write(blob);
                await writable.close();
            } catch (e) {
                if (e && e.name === 'AbortError') return;
                throw e;
            }
        } else {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = filename;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
        }
    } catch (err) {
        if (err && err.name === 'AbortError') return; // 使用者取消分享
        alert('PDF 產生失敗：' + (err && err.message ? err.message : err));
    } finally {
        area.style.display = prevDisplay || 'none';
        area.style.position = ''; area.style.left = ''; area.style.top = '';
        area.style.width = ''; area.style.background = '';
    }
};
