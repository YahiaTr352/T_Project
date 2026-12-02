(() => {
    const byId = (id) => document.getElementById(id);
    const form = byId('creativeSubmission');
    if (!form) return;
    const adminUpload = form.hasAttribute('data-admin-upload');
    const editingDesign = form.hasAttribute('data-edit-design');
    const savedSource = form.dataset.savedSource;
    const upload = byId('submissionImage');
    const editor = byId('creativeFieldEditor');
    const stage = byId('creativeCanvasStage');
    const scroll = byId('creativeCanvasScroll');
    const image = byId('creativeCanvasImage');
    const thumbnail = byId('submissionArtworkThumbnail');
    const editorToggle = byId('creativeEditorToggle');
    const editorIntroHint = byId('creativeEditorIntroHint');
    const overlays = byId('creativeCanvasFields');
    const fieldsList = byId('creativeFieldList');
    const settings = byId('creativeFieldSettings');
    const add = byId('creativeAddField');
    const send = byId('submissionSend');
    const zoom = byId('creativeZoom');
    const inputs = Array.from(settings.querySelectorAll('[data-field-property]'));
    const toolbar = editor.querySelector('.creative-editor-tools');
    const tools = Array.from(toolbar.querySelectorAll('[data-creative-tool]'));
    const textTool = tools.find((button) => button.dataset.creativeTool === 'text');
    const panels = Array.from(settings.querySelectorAll('[data-creative-panel]'));
    const sizeInput = byId('creativeFontSize');
    const sizeRange = byId('creativeFontSizeRange');
    const sizeSteps = Array.from(settings.querySelectorAll('[data-font-size-step]'));
    const colorInput = settings.querySelector('[data-field-property="color"]');
    const colorSwatches = Array.from(settings.querySelectorAll('[data-color-swatch]'));
    const fieldViews = new Map();
    let fileUrl;
    let fileReady = false;
    let editorReady = false;
    let imageVersion = 0;
    let fields = [];
    let active = null;
    let activeTool = null;
    let sizeBaseline = null;
    let fontPreviewFrame = null;
    let nextId = 1;
    let drag = null;
    let dragFrame = null;
    let submitting = false;
    let sampler;
    let savedFields;

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const percent = (value) => Math.round(value * 100) / 100;

    function status(id, message, error = false) {
        const element = byId(id);
        if (element.textContent !== message) element.textContent = message;
        element.toggleAttribute('data-error', error);
    }

    function buttons() {
        if (upload) upload.disabled = submitting;
        editorToggle.disabled = !editorReady || submitting;
        add.disabled = !fileReady || fields.length >= 12 || submitting;
        send.disabled = submitting || (editingDesign && !fileReady);
        settings.disabled = submitting;
        for (const tool of tools) tool.disabled = !active || submitting;
        stage.toggleAttribute('inert', submitting);
    }

    function clearStatus() {
        status('creativePreviewStatus', '');
        status('submissionStatus', '');
    }

    function fit() {
        if (editor.hidden || !image.naturalWidth) return;
        const width = Math.min(Math.max(140, scroll.clientWidth - 32), 580 * image.naturalWidth / image.naturalHeight);
        const displayedWidth = Math.round(width * Number(zoom.value) / 100);
        const scale = String(displayedWidth / image.naturalWidth);
        if (stage.style.width !== displayedWidth + 'px') stage.style.width = displayedWidth + 'px';
        if (stage.style.getPropertyValue('--creative-artwork-scale') !== scale) stage.style.setProperty('--creative-artwork-scale', scale);
    }

    function setEditorOpen(open) {
        editor.hidden = !open;
        editorToggle.setAttribute('aria-expanded', String(open));
        byId('creativeEditorToggleLabel').textContent = open ? 'إخفاء محرّر المتغيّرات' : 'فتح محرّر المتغيّرات';
        if (open) fit();
        else if (activeTool === 'text') showTool(null);
    }

    function applyPosition(element, field) {
        Object.assign(element.style, {
            left: field.x + '%', top: field.y + '%',
            width: field.width + '%', height: field.height + '%',
        });
    }

    function updateFieldView(field) {
        const view = fieldViews.get(field.id);
        if (!view) return;
        const { region, label, content, chip, input, target } = view;
        const title = field.label || 'حقل كتابة';
        target.setAttribute('aria-label', 'تحديد ' + title);
        input.setAttribute('aria-label', 'نص ' + title);
        if (label.textContent !== title) label.textContent = chip.textContent = title;
        updateFieldText(field, view);
        Object.assign(content.style, {
            color: field.color, textAlign: field.alignment,
            fontFamily: field.fontFamily === 'amiri' ? '"Creative Amiri", serif' : '"Creative Tajawal", sans-serif',
            fontWeight: field.bold ? '700' : '400',
        });
        content.style.setProperty('--creative-font-size', field.fontPixels + 'px');
        applyPosition(region, field);
    }

    function updateFieldText(field, { text, input }) {
        const value = field.text || 'النص';
        const displayed = value.endsWith('\n') ? value + '\u00a0' : value;
        if (text.textContent !== displayed) text.textContent = displayed;
        if (input.value !== field.text) input.value = field.text;
    }

    function updateSelection(field) {
        const view = fieldViews.get(field?.id);
        if (!view) return;
        const selected = field === active;
        const editing = selected && activeTool === 'text';
        view.region.toggleAttribute('data-selected', selected);
        view.region.toggleAttribute('data-editing', editing);
        view.target.setAttribute('aria-pressed', String(selected));
        view.chip.setAttribute('aria-pressed', String(selected));
        view.target.hidden = editing;
        view.input.hidden = !editing;
    }

    function renderFields() {
        fieldViews.clear();
        const regions = document.createDocumentFragment();
        const chips = document.createDocumentFragment();
        for (const field of fields) {
            const region = document.createElement('div');
            region.dataset.field = field.id;
            region.className = 'creative-editor-region';
            const target = document.createElement('button');
            target.type = 'button';
            target.className = 'creative-editor-region-target';
            target.addEventListener('click', (event) => {
                if (event.detail !== 0 || submitting) return;
                select(field);
                showTool('text');
            });
            const label = document.createElement('span');
            label.dir = 'auto';
            label.className = 'creative-editor-region-label';
            const content = document.createElement('div');
            content.className = 'creative-editor-region-content';
            const lines = document.createElement('div');
            lines.className = 'creative-editor-region-lines';
            const text = document.createElement('span');
            text.className = 'creative-editor-region-text';
            text.setAttribute('aria-hidden', 'true');
            const input = document.createElement('textarea');
            input.id = 'creative-field-text-' + field.id;
            input.className = 'creative-editor-region-input';
            input.dir = 'rtl';
            input.rows = 1;
            input.maxLength = 255;
            input.placeholder = 'النص';
            input.addEventListener('input', () => {
                field.text = input.value;
                updateFieldText(field, { text, input });
                clearStatus();
            });
            input.addEventListener('blur', () => {
                if (field === active && activeTool === 'text') showTool(null);
            });
            input.addEventListener('keydown', (event) => {
                if (event.key !== 'Escape' || event.isComposing) return;
                event.preventDefault();
                event.stopPropagation();
                showTool(null);
                target.focus({ preventScroll: true });
            });
            lines.append(text, input);
            content.append(lines);
            const handle = document.createElement('span');
            handle.className = 'creative-editor-handle';
            handle.dataset.resize = 'true';
            handle.setAttribute('aria-hidden', 'true');
            region.append(label, content, target, handle);
            regions.append(region);

            const chip = document.createElement('button');
            chip.type = 'button';
            chip.dataset.select = field.id;
            chips.append(chip);
            fieldViews.set(field.id, { region, label, content, text, chip, input, target });
            updateFieldView(field);
            updateSelection(field);
        }
        overlays.replaceChildren(regions);
        fieldsList.replaceChildren(chips);
    }

    function syncSettings() {
        settings.hidden = !active || activeTool === 'text';
        byId('creativeFieldsEmpty').hidden = Boolean(active);
        for (const tool of tools) tool.disabled = !active || submitting;
        if (!active) {
            textTool.removeAttribute('aria-controls');
            return;
        }
        textTool.setAttribute('aria-controls', fieldViews.get(active.id).input.id);
        for (const input of inputs) {
            const value = active[input.dataset.fieldProperty];
            if (input.type === 'checkbox') input.checked = value;
            else if (input === sizeInput) input.value = Math.max(1, Math.round(active.fontPixels));
            else input.value = value;
        }
        sizeRange.value = active.fontPixels;
        syncSizeSteps();
        syncColorSwatches();
    }

    function syncColorSwatches() {
        for (const button of colorSwatches) {
            button.setAttribute('aria-pressed', String(button.dataset.colorSwatch === active.color));
        }
    }

    function showTool(tool) {
        activeTool = tool;
        sizeBaseline = tool === 'size' && active ? { ...active } : null;
        for (const button of tools) button.setAttribute('aria-pressed', String(button.dataset.creativeTool === tool));
        const editing = tool === 'text' && Boolean(active);
        toolbar.hidden = editing;
        settings.hidden = !active || editing;
        for (const panel of panels) {
            panel.hidden = panel.dataset.creativePanel !== tool;
            for (const input of panel.querySelectorAll('input, select')) input.disabled = panel.hidden;
        }
        updateSelection(active);
        if (editing) {
            const { input } = fieldViews.get(active.id);
            if (document.activeElement === input) return;
            input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            input.focus({ preventScroll: true });
            input.setSelectionRange(input.value.length, input.value.length);
        }
    }

    function select(field) {
        if (field === active) return;
        const previous = active;
        sizeBaseline = activeTool === 'size' && field ? { ...field } : null;
        active = field;
        syncSettings();
        updateSelection(previous);
        updateSelection(active);
    }

    function point(event, box) {
        return {
            x: clamp((event.clientX - box.left) * 100 / box.width, 0, 100),
            y: clamp((event.clientY - box.top) * 100 / box.height, 0, 100),
        };
    }

    function bounded(field) {
        field.x = percent(clamp(field.x, 0, 99));
        field.y = percent(clamp(field.y, 0, 99));
        field.width = percent(clamp(field.width, 1, 100 - field.x));
        field.height = percent(clamp(field.height, 1, 100 - field.y));
    }

    function growFieldForFont(box, pixels) {
        const { x, y, width, height } = box;
        if (pixels <= box.fontPixels) return { x, y, width, height };
        const scale = pixels / box.fontPixels;
        const right = x + width;
        const bottom = y + height;
        const clearance = .0002;
        let minX = 0;
        let maxX = 100;
        for (const other of fields) {
            if (other.id === box.id || other.y >= bottom || other.y + other.height <= y) continue;
            const otherRight = other.x + other.width;
            if (otherRight <= x + 1e-8) minX = Math.max(minX, Math.min(x, otherRight + clearance));
            if (other.x >= right - 1e-8) maxX = Math.min(maxX, Math.max(right, other.x - clearance));
        }
        const grownWidth = Math.min(width * scale, maxX - minX);
        const anchor = box.alignment === 'right' ? 1 : box.alignment === 'left' ? 0 : .5;
        const grownX = clamp(x - (grownWidth - width) * anchor, minX, maxX - grownWidth);

        let minY = 0;
        let maxY = 100;
        for (const other of fields) {
            if (other.id === box.id || other.x >= grownX + grownWidth || other.x + other.width <= grownX) continue;
            const otherBottom = other.y + other.height;
            if (otherBottom <= y + 1e-8) minY = Math.max(minY, Math.min(y, otherBottom + clearance));
            if (other.y >= bottom - 1e-8) maxY = Math.min(maxY, Math.max(bottom, other.y - clearance));
        }
        const grownHeight = Math.min(height * scale, maxY - minY);
        const grownY = clamp(y - (grownHeight - height) / 2, minY, maxY - grownHeight);
        const precision = 10000;
        const leftUnits = Math.round(grownX * precision);
        const topUnits = Math.round(grownY * precision);
        return {
            x: leftUnits / precision,
            y: topUnits / precision,
            width: Math.min(Math.round(grownWidth * precision), 100 * precision - leftUnits) / precision,
            height: Math.min(Math.round(grownHeight * precision), 100 * precision - topUnits) / precision,
        };
    }

    function updateFontSize(pixels) {
        if (active.fontPixels === pixels) return;
        if (!sizeBaseline || sizeBaseline.id !== active.id) sizeBaseline = { ...active };
        Object.assign(active, growFieldForFont(sizeBaseline, pixels), { fontPixels: pixels });
        syncSizeSteps();
        clearStatus();
        if (fontPreviewFrame !== null) return;
        fontPreviewFrame = requestAnimationFrame(() => {
            fontPreviewFrame = null;
            const view = fieldViews.get(active?.id);
            if (!view) return;
            view.content.style.setProperty('--creative-font-size', active.fontPixels + 'px');
            applyPosition(view.region, active);
        });
    }

    function syncSizeSteps() {
        const pixels = Math.round(active.fontPixels);
        for (const button of sizeSteps) {
            const next = pixels + Number(button.dataset.fontSizeStep);
            button.disabled = next < 1 || next > Number(sizeInput.max);
        }
    }

    function matchColor(region) {
        if (!sampler) return '#182f28';
        const x = region.x * sampler.canvas.width / 100;
        const y = region.y * sampler.canvas.height / 100;
        const dx = region.width * sampler.canvas.width / 100;
        const dy = region.height * sampler.canvas.height / 100;
        const backdrop = [[.22, .24], [.75, .24], [.22, .74], [.75, .74], [.5, .5]].map(([rx, ry]) => {
            const [r, g, b, a] = sampler.getImageData(Math.floor(x + dx * rx), Math.floor(y + dy * ry), 1, 1).data;
            return a < 50 ? 245 : .299 * r + .587 * g + .114 * b;
        }).sort((left, right) => left - right);
        return backdrop[2] < 142 ? '#fff5e8' : '#182f28';
    }

    function createField() {
        if (!editorReady || fields.length >= 12 || submitting) return;
        const region = { x: 32, y: 44, width: 36, height: 12 };
        const shortSide = Math.min(image.naturalWidth, image.naturalHeight);
        const suggested = clamp(Math.round(region.height / 100 * image.naturalHeight * .32), 1, shortSide);
        const id = nextId++;
        const field = {
            ...region, id, label: 'حقل ' + id, text: '', fontPixels: suggested,
            fontFamily: 'tajawal', bold: false, alignment: 'center', color: matchColor(region),
        };
        showTool(null);
        fields.push(field);
        clearStatus();
        renderFields();
        select(field);
        buttons();
    }

    function prepareEditorImage() {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 320 / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        sampler = canvas.getContext('2d', { willReadFrequently: true });
        sampler?.drawImage(image, 0, 0, canvas.width, canvas.height);
        sizeInput.max = sizeRange.max = Math.min(image.naturalWidth, image.naturalHeight);
        editorReady = true;
    }

    async function openSavedDesign(version) {
        fileReady = true;
        if (!savedSource || form.hasAttribute('data-saved-svg')) {
            if (savedSource) {
                thumbnail.src = savedSource;
                thumbnail.hidden = false;
            }
            editorIntroHint.textContent = form.hasAttribute('data-saved-svg') ? 'تُعدّل حقول هذا الملف في محرّر SVG.' :
                'اختر صورة بديلة لفتح محرّر المتغيّرات.';
            buttons();
            return;
        }
        image.src = savedSource;
        fileReady = false;
        buttons();
        try {
            await image.decode();
            if (version !== imageVersion) return;
            prepareEditorImage();
            fields = Object.entries(JSON.parse(byId('creativeSavedFields').textContent)).map(([key, values]) => {
                const { fontSize, wrap, ...field } = values;
                return {
                    ...field,
                    id: Number(key.replace('creative_text_', '')),
                    fontPixels: fontSize * Number(sizeInput.max) / 100,
                };
            });
            nextId = Math.max(0, ...fields.map((field) => field.id)) + 1;
            savedFields = fieldsPayload();
            thumbnail.src = savedSource;
            thumbnail.hidden = false;
            renderFields();
            setEditorOpen(true);
            select(fields[0] ?? null);
            status('submissionStatus', '');
        } catch {
            if (version !== imageVersion) return;
            editorReady = false;
            setEditorOpen(false);
            status('submissionStatus', 'تعذّر فتح التصميم المحفوظ.', true);
        }
        fileReady = true;
        buttons();
    }

    async function openFile() {
        const version = ++imageVersion;
        if (fileUrl) URL.revokeObjectURL(fileUrl);
        fileReady = false;
        editorReady = false;
        sampler = null;
        fields = [];
        active = null;
        showTool(null);
        nextId = 1;
        setEditorOpen(false);
        thumbnail.hidden = true;
        thumbnail.removeAttribute('src');
        image.removeAttribute('src');
        editorIntroHint.textContent = editingDesign ? 'عدّل الحقول المحفوظة أو أضف حقولًا جديدة.' :
            'اختر صورة، ثم افتح المحرّر لتحديد مكان كل حقل وضبط تنسيقه.';
        zoom.value = '100';
        clearStatus();
        syncSettings();
        renderFields();
        const file = upload.files[0];
        byId('submissionFileName').textContent = file?.name || (editingDesign ? 'اختر صورة بديلة (اختياري)' :
            adminUpload ? 'اختر صورة التصميم' : 'اختر صورة تصميمك');
        if (!file && editingDesign) {
            await openSavedDesign(version);
            return;
        }
        if (!file) return;
        if (file.size > 16 * 1024 * 1024) {
            status('submissionStatus', 'اختر صورة حجمها ١٦ ميغابايت أو أقل.', true);
            return;
        }
        const isSvg = /svg/i.test(file.type) || /\.svg$/i.test(file.name);
        const source = isSvg ? thumbnail : image;
        fileUrl = URL.createObjectURL(file);
        source.src = fileUrl;
        try {
            await source.decode();
            if (version !== imageVersion) return;
            if (!isSvg && Math.max(source.naturalWidth, source.naturalHeight) > 4096) {
                status('submissionStatus', 'اختر صورة أبعادها ٤٠٩٦ بكسل أو أقل لكل ضلع.', true);
                return;
            }
            fileReady = true;
            thumbnail.hidden = false;
            if (isSvg) {
                editorIntroHint.textContent = 'حقول SVG بتنعرف من النصوص الموجودة بالملف عند مراجعته.';
            } else {
                thumbnail.src = fileUrl;
                prepareEditorImage();
                editorIntroHint.textContent = 'صورتك جاهزة. افتح المحرّر إذا بدّك تضيف متغيّرات.';
            }
            buttons();
        } catch {
            if (version === imageVersion) status('submissionStatus', 'تعذّر عرض التصميم. اختر ملف صورة آخر.', true);
        }
    }

    function fieldsPayload() {
        const shortSide = Math.min(image.naturalWidth, image.naturalHeight);
        return JSON.stringify(fields.map(({ fontPixels, ...field }) => ({
            ...field,
            fontSize: Math.round(fontPixels * 1000000 / shortSide) / 10000,
        })));
    }

    async function responseData(response, fallback) {
        if (response.redirected || [401, 419].includes(response.status)) {
            throw new Error('انتهت جلسة الموقع. سجّل الدخول مجددًا ثم حاول مرة أخرى.');
        }
        const result = await response.json().catch(() => null);
        if (!response.ok || !result) {
            throw new Error(Object.values(result?.errors || {}).flat()[0] || result?.message || fallback);
        }
        return result;
    }

    async function prepareFields(fieldsJson) {
        const data = new FormData();
        data.set('_token', form.elements._token.value);
        data.set('image', upload.files[0]);
        data.set('fields', fieldsJson);
        const response = await fetch(form.dataset.previewUrl, {
            method: 'POST', body: data, headers: { Accept: 'application/json' },
        });
        const result = await responseData(response, 'تعذّر تجهيز التصميم للحفظ.');
        if (!result.proof) throw new Error('تعذّر تجهيز التصميم للحفظ.');
        return result.proof;
    }

    upload?.addEventListener('change', () => void openFile());
    const dropzone = form.querySelector('[data-creative-dropzone]');
    if (dropzone) {
        dropzone.addEventListener('dragover', (event) => {
            event.preventDefault();
            dropzone.toggleAttribute('data-dragging', !submitting);
        });
        dropzone.addEventListener('dragleave', () => dropzone.removeAttribute('data-dragging'));
        dropzone.addEventListener('drop', (event) => {
            event.preventDefault();
            dropzone.removeAttribute('data-dragging');
            if (submitting) return;
            if (event.dataTransfer.files.length !== 1) {
                status('submissionStatus', 'اختر ملف صورة واحدًا في كل مرة.', true);
                return;
            }
            upload.files = event.dataTransfer.files;
            void openFile();
        });
    }
    editorToggle.addEventListener('click', () => {
        if (!editorReady) return;
        setEditorOpen(editor.hidden);
    });
    add.addEventListener('click', createField);
    zoom.addEventListener('input', fit);
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe(scroll);
    else window.addEventListener('resize', fit);
    fieldsList.addEventListener('click', (event) => {
        const id = event.target.closest('[data-select]')?.dataset.select;
        if (!id || submitting) return;
        select(fields.find((field) => field.id === Number(id)));
        showTool('text');
    });
    for (const button of tools) {
        button.addEventListener('click', () => showTool(button.dataset.creativeTool === activeTool ? null : button.dataset.creativeTool));
    }
    settings.addEventListener('input', (event) => {
        const input = event.target;
        const key = input.dataset.fieldProperty;
        if (!active || !key || submitting) return;
        if (input === sizeInput) {
            const value = sizeInput.valueAsNumber;
            if (!(value >= 1 && value <= Number(sizeInput.max))) return;
            sizeRange.value = value;
            updateFontSize(value);
            return;
        }
        active[key] = input.type === 'checkbox' ? input.checked : input.value;
        if (input === colorInput) syncColorSwatches();
        clearStatus();
        updateFieldView(active);
    });
    sizeRange.addEventListener('input', () => {
        if (!active || submitting) return;
        const pixels = sizeRange.valueAsNumber;
        const displayed = String(Math.round(pixels));
        if (sizeInput.value !== displayed) sizeInput.value = displayed;
        updateFontSize(pixels);
    });
    sizeRange.addEventListener('change', () => {
        if (!active || submitting) return;
        const pixels = Math.round(sizeRange.valueAsNumber);
        sizeInput.value = sizeRange.value = pixels;
        updateFontSize(pixels);
    });
    for (const button of sizeSteps) {
        button.addEventListener('click', () => {
            if (!active || submitting) return;
            const pixels = clamp(Math.round(active.fontPixels) + Number(button.dataset.fontSizeStep), 1, Number(sizeInput.max));
            sizeInput.value = sizeRange.value = pixels;
            updateFontSize(pixels);
        });
    }
    for (const button of colorSwatches) {
        button.addEventListener('click', () => {
            if (!active || submitting) return;
            colorInput.value = button.dataset.colorSwatch;
            colorInput.dispatchEvent(new Event('input', { bubbles: true }));
        });
    }
    settings.addEventListener('change', (event) => {
        if (event.target === sizeInput) syncSettings();
    });
    byId('creativeRemoveField').addEventListener('click', () => {
        showTool(null);
        fields = fields.filter((field) => field !== active);
        clearStatus();
        select(fields[0] ?? null);
        renderFields();
        buttons();
    });
    stage.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || drag || submitting || event.target.closest('textarea, button:not(.creative-editor-region-target)')) return;
        const field = fields.find((item) => item.id === Number(event.target.closest('[data-field]')?.dataset.field));
        if (activeTool === 'text') showTool(null);
        if (!field) return;
        const bounds = stage.getBoundingClientRect();
        const start = point(event, bounds);
        const resize = Boolean(event.target.closest('[data-resize]'));
        select(field);
        drag = { pointer: event.pointerId, start, bounds, field, before: { ...field }, resize, changed: false };
        event.preventDefault();
        stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener('pointermove', (event) => {
        if (drag?.pointer !== event.pointerId) return;
        const next = point(event, drag.bounds);
        const dx = next.x - drag.start.x;
        const dy = next.y - drag.start.y;
        if (!drag.changed && Math.hypot(dx, dy) < .25) return;
        const { field, before } = drag;
        if (!drag.changed) clearStatus();
        drag.changed = true;
        if (drag.resize) {
            field.width = before.width + dx;
            field.height = before.height + dy;
        } else {
            field.x = clamp(before.x + dx, 0, 100 - before.width);
            field.y = clamp(before.y + dy, 0, 100 - before.height);
        }
        bounded(field);
        if (dragFrame !== null) return;
        dragFrame = requestAnimationFrame(() => {
            dragFrame = null;
            if (!drag) return;
            const { field, before, bounds, resize } = drag;
            const element = fieldViews.get(field.id)?.region;
            if (!element) return;
            if (resize) applyPosition(element, field);
            else element.style.transform = 'translate(' + (field.x - before.x) * bounds.width / 100
                + 'px, ' + (field.y - before.y) * bounds.height / 100 + 'px)';
        });
    });
    stage.addEventListener('pointerup', (event) => {
        if (drag?.pointer !== event.pointerId) return;
        const current = drag;
        drag = null;
        finishDrag(current);
        if (!current.resize && !current.changed) showTool('text');
    });
    function interruptDrag(event) {
        if (drag?.pointer !== event.pointerId) return;
        finishDrag(drag);
        drag = null;
    }
    stage.addEventListener('pointercancel', interruptDrag);
    stage.addEventListener('lostpointercapture', interruptDrag);
    function finishDrag(current) {
        if (dragFrame !== null) cancelAnimationFrame(dragFrame);
        dragFrame = null;
        if (!current.changed) return;
        const element = fieldViews.get(current.field.id)?.region;
        if (!element) return;
        element.style.transform = '';
        applyPosition(element, current.field);
        if (activeTool === 'size') sizeBaseline = { ...current.field };
        syncSettings();
    }
    async function submitDesign() {
        const data = new FormData(form);
        const editingOriginal = editingDesign && !upload.files.length;
        const currentFields = editorReady && (editingOriginal || fields.length) ? fieldsPayload() : null;
        const fieldsJson = editingOriginal && currentFields === savedFields ? null : currentFields;
        submitting = true;
        buttons();
        const fallback = adminUpload ? 'تعذّر حفظ القالب. حاول مرة أخرى.' : 'تعذّر إرسال التصميم. حاول مرة أخرى.';
        status('submissionStatus', adminUpload ? 'جارٍ حفظ القالب…' : 'جارٍ إرسال التصميم للمراجعة…');
        try {
            if (fieldsJson) {
                data.set('fields', fieldsJson);
                if (!editingDesign) data.set('proof', await prepareFields(fieldsJson));
            }
            const response = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' }, body: data });
            const result = await responseData(response, fallback);
            const redirect = result.redirect_url || result.data?.redirect_url;
            if (!redirect) {
                throw new Error(adminUpload ? 'تعذّر تأكيد الحفظ. راجع قائمة القوالب قبل المحاولة مجددًا.'
                    : 'تعذّر تأكيد إرسال التصميم. راجع «تصاميمي» قبل المحاولة مجددًا.');
            }
            window.location.assign(redirect);
        } catch (error) {
            status('submissionStatus', error.message || fallback, true);
            if (fieldsJson) status('creativePreviewStatus', error.message || fallback, true);
            submitting = false;
            buttons();
        }
    }

    form.addEventListener('invalid', (event) => {
        if (event.target !== form.querySelector('input:invalid, select:invalid, textarea:invalid')) return;
        const messages = {
            image: 'اختر صورة التصميم أولًا.',
            invitation_type: 'اختر نوع الدعوة أولًا.',
            publication_consent: 'وافق على عرض التصميم بعد اعتماده حتى تقدر ترسله.',
        };
        status('submissionStatus', messages[event.target.name] || event.target.validationMessage, true);
    }, true);
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (submitting || drag) return;
        if (!fileReady) {
            if (!byId('submissionStatus').hasAttribute('data-error')) {
                status('submissionStatus', 'انتظر حتى تظهر الصورة، ثم حاول مرة أخرى.');
            }
            return;
        }
        const invalid = fields.find((field) => !field.label.trim() || !field.text.trim());
        if (invalid) {
            setEditorOpen(true);
            select(invalid);
            showTool('text');
            status('creativePreviewStatus', 'اكتب النص داخل الحقل المحدد.', true);
            status('submissionStatus', 'أكمل بيانات الحقول قبل المتابعة.', true);
            return;
        }
        await submitDesign();
    });
    showTool(null);
    buttons();
    if (editingDesign) void openSavedDesign(imageVersion);
})();
