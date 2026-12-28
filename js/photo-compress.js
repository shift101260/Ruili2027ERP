// 照片自動壓縮：最長邊 1600px、JPEG 品質 0.8，避免容量爆掉
window.ruiliCompressPhoto = function (file, cb) {
    const reader = new FileReader();
    reader.onload = e => {
        const img = new Image();
        img.onload = () => {
            const max = 1600;
            let w = img.width, h = img.height;
            if (w > max || h > max) { const r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r); }
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            cb(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.onerror = () => cb(e.target.result);
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
};
