// Polyfill String.prototype.endsWith for older browsers
if (!String.prototype.endsWith) {
    String.prototype.endsWith = function (suffix) {
        return this.indexOf(suffix, this.length - suffix.length) !== -1;
    };
}

// ─── State ────────────────────────────────────────────────────────────────────
var currentFileName = '';
var currentScale    = 1;
var lastPattern     = null;

// ─── Browser support check ────────────────────────────────────────────────────
if (!window.FileReader) {
    document.querySelector('body').innerHTML =
        '<p style="padding:2rem;color:#e94560">متصفحك لا يدعم File API. يرجى تحديث المتصفح.</p>';
} else {
    var dropBox = document.getElementById('fileDropBox');
    dropBox.addEventListener('dragover',  handleDragOver,      false);
    dropBox.addEventListener('drop',      handleFileSelection, false);
    dropBox.addEventListener('dragleave', handleDragLeave,     false);
    document.getElementById('files').addEventListener('change', handleFileSelection, false);
}

// ─── Status helpers ───────────────────────────────────────────────────────────
function showStatus(message, type, loading) {
    var el = document.getElementById('status');
    el.className = type || 'info';
    el.innerHTML = message + (loading ? '<span class="spinner"></span>' : '');
}

function hideStatus() {
    var el = document.getElementById('status');
    el.className = '';
    el.style.display = 'none';
}

// ─── Download button ──────────────────────────────────────────────────────────
var downloadBtn = document.getElementById('btn-download');
downloadBtn.addEventListener('click', function (e) {
    var canvas  = document.getElementById('mycanvas');
    var dataURL = canvas.toDataURL('image/png');
    downloadBtn.href     = dataURL;
    downloadBtn.download = currentFileName.replace(/\.[^/.]+$/, '') + '.png';
});

// ─── Zoom controls ────────────────────────────────────────────────────────────
document.getElementById('btn-zoom-in').addEventListener('click', function () {
    currentScale = Math.min(currentScale * 1.25, 8);
    applyZoom();
});

document.getElementById('btn-zoom-out').addEventListener('click', function () {
    currentScale = Math.max(currentScale / 1.25, 0.1);
    applyZoom();
});

document.getElementById('btn-reset-zoom').addEventListener('click', function () {
    currentScale = 1;
    applyZoom();
});

function applyZoom() {
    if (!lastPattern) { return; }
    var canvas = document.getElementById('mycanvas');
    canvas.style.width  = Math.round(lastPattern.right  * currentScale) + 'px';
    canvas.style.height = Math.round(lastPattern.bottom * currentScale) + 'px';
}

// ─── Core: read & render ──────────────────────────────────────────────────────
function displayFileText(filename, evt) {
    currentFileName = filename;
    currentScale    = 1;

    showStatus('جاري تحميل ' + filename + ' …', 'info', true);

    var view    = new jDataView(evt.target.result, 0, evt.size);
    var pattern = new Pattern();
    var ext     = filename.toLowerCase();

    try {
        if      (ext.endsWith('dst')) { dstRead(view, pattern); }
        else if (ext.endsWith('exp')) { expRead(view, pattern); }
        else if (ext.endsWith('exy')) { exyRead(view, pattern); }
        else if (ext.endsWith('jef')) { jefRead(view, pattern); }
        else if (ext.endsWith('pcs')) { pcsRead(view, pattern); }
        else if (ext.endsWith('pec')) { pecRead(view, pattern); }
        else if (ext.endsWith('pes')) { pesRead(view, pattern); }
        else if (ext.endsWith('sew')) { sewRead(view, pattern); }
        else if (ext.endsWith('vp3')) { vp3Read(view, pattern); }
        else if (ext.endsWith('xxx')) { xxxRead(view, pattern); }
        else if (ext.endsWith('zsk') || ext.endsWith('z00')) { zskRead(view, pattern); }
        else {
            showStatus('صيغة الملف غير مدعومة: ' + filename, 'error');
            return;
        }

        pattern.moveToPositive();
        var canvas = document.getElementById('mycanvas');
        pattern.drawShape(canvas);

        lastPattern = pattern;
        canvas.style.width  = '';
        canvas.style.height = '';

        renderInfoPanel(filename, pattern);
        renderColorSwatches(pattern.colors);

        document.getElementById('infoPanel').style.display    = 'block';
        document.getElementById('toolbar').style.display      = 'flex';
        document.getElementById('canvasWrapper').style.display = 'block';

        showStatus('تم تحميل ' + filename + ' بنجاح ✓', 'success');
    } catch (err) {
        showStatus('خطأ في قراءة الملف «' + filename + '»: ' + err.message, 'error');
        console.error(err);
    }
}

function renderInfoPanel(filename, pattern) {
    document.getElementById('infoFileName').textContent  = filename;
    document.getElementById('infoStitches').textContent = pattern.stitches.length.toLocaleString();
    document.getElementById('infoColors').textContent   = pattern.colors.length;
    // coordinates are in 0.1 mm units → divide by 10 for mm
    document.getElementById('infoWidth').textContent    = Math.round(pattern.right  / 10);
    document.getElementById('infoHeight').textContent   = Math.round(pattern.bottom / 10);
}

function renderColorSwatches(colors) {
    var row = document.getElementById('colorsRow');
    row.innerHTML = '';
    for (var i = 0; i < colors.length; i++) {
        var c    = colors[i];
        var swatch = document.createElement('div');
        swatch.className = 'color-swatch';
        swatch.style.background = 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')';
        swatch.title = (c.description || '') + ' #' + toHex(c.r) + toHex(c.g) + toHex(c.b);
        row.appendChild(swatch);
    }
}

function toHex(n) {
    var h = (n & 0xFF).toString(16).toUpperCase();
    return h.length === 1 ? '0' + h : h;
}

// ─── File read event handlers ─────────────────────────────────────────────────
function handleFileReadAbort() {
    showStatus('تم إلغاء قراءة الملف.', 'error');
}

function handleFileReadError(evt) {
    var messages = {
        NotFoundError    : 'لم يتم العثور على الملف.',
        SecurityError    : 'خطأ أمني: تعذّر الوصول إلى الملف.',
        NotReadableError : 'تعذّر قراءة الملف. ربما يكون مفتوحًا في تطبيق آخر.',
        EncodingError    : 'خطأ في ترميز الملف.'
    };
    var name = evt.target.error.name;
    showStatus(messages[name] || 'خطأ في الملف: ' + name, 'error');
}

function startFileRead(fileObject) {
    var reader      = new FileReader();
    reader.onloadend = function (x) { displayFileText(fileObject.name, x); };
    reader.onabort   = handleFileReadAbort;
    reader.onerror   = handleFileReadError;
    if (fileObject) {
        reader.readAsArrayBuffer(fileObject);
    }
}

// ─── Drag & drop handlers ─────────────────────────────────────────────────────
function handleDragOver(evt) {
    evt.stopPropagation();
    evt.preventDefault();
    evt.dataTransfer.dropEffect = 'copy';
    document.getElementById('fileDropBox').classList.add('dragover');
}

function handleDragLeave() {
    document.getElementById('fileDropBox').classList.remove('dragover');
}

function handleFileSelection(evt) {
    evt.stopPropagation();
    evt.preventDefault();
    document.getElementById('fileDropBox').classList.remove('dragover');

    var files = evt.dataTransfer ? evt.dataTransfer.files : evt.target.files;

    if (!files || files.length === 0) {
        showStatus('لم يتم اختيار أي ملف.', 'error');
        return;
    }

    for (var i = 0; i < files.length; i++) {
        var file = files[i];
        if (!file) {
            showStatus('تعذّر الوصول إلى الملف.', 'error');
            continue;
        }
        if (file.size === 0) {
            showStatus('الملف «' + file.name + '» فارغ.', 'error');
            continue;
        }
        startFileRead(file);
    }
}
