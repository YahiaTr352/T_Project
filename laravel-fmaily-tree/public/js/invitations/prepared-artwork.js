(() => {
    const byId = (id) => document.getElementById(id);
    const selection = byId('creative_id');
    const form = byId('invitationForm');
    const dialog = byId('preparedArtworkDialog');
    const open = byId('preparedArtworkOpen');
    const original = byId('preparedArtworkOriginal');
    const live = byId('preparedArtworkLive');
    const status = byId('preparedArtworkStatus');
    const apply = byId('preparedArtworkApply');
    const retry = byId('preparedArtworkRetry');
    const applied = byId('preparedArtworkPreview');
    const artworkSource = byId('creativeArtworkSource');
    const inputs = new Map();
    const draftLayer = byId('preparedArtworkDraft');
    const draftViews = new Map();
    let draftStyles = {};
    let appliedStyles = JSON.parse(applied.dataset.textStyles || '{}') || {};
    let cleanSource;
    let fields = [];
    let card;
    let timer;
    let request;
    let renderTask;
    let draftPaint = null;
    let slidingPointer = null;
    let applying = false;
    let revision = 0;
    let frame = null;
    let svgRenderer;
    let appliedSvg;

    function selectedCard() {
        return Array.from(document.querySelectorAll('.creative-pick')).find((item) =>
            item.dataset.id === selection.value && (item.dataset.preparedArtwork === 'true' || item.dataset.personalEditor));
    }

    function syncSelection() {
        const selected = selectedCard();
        open.hidden = !selected;
        open.setAttribute('aria-controls', selected?.dataset.personalEditor ? 'personalCreativeDialog' : 'preparedArtworkDialog');
        if (applied.dataset.templateId !== selection.value || artworkSource.value !== (selected?.dataset.artworkRevision ?? '')) {
            delete applied.dataset.previewImage;
            appliedStyles = {};
        }
        artworkSource.value = selected?.dataset.artworkRevision ?? '';
        if (appliedSvg && appliedSvg.id !== selection.value) {
            URL.revokeObjectURL(appliedSvg.url);
            appliedSvg = undefined;
        }
        if (dialog.open && card !== selected) dialog.close();
    }

    function appendStyles(data, styles) {
        for (const [key, style] of Object.entries(styles)) {
            for (const [property, value] of Object.entries(style)) {
                data.set('creative_text_styles[' + key + '][' + property + ']', value);
            }
        }
    }

    function position(element, field) {
        Object.assign(element.style, {
            position: 'absolute', left: field.x + '%', top: field.y + '%',
            width: field.width + '%', height: field.height + '%',
        });
    }

    function clearDraft() {
        draftLayer.replaceChildren();
        draftViews.clear();
    }

    function drawDraft(values) {
        if (!cleanSource?.complete || !cleanSource.naturalWidth || !original.clientWidth) return false;
        const width = original.clientWidth;
        const height = original.clientHeight;
        for (const [field, value] of values) {
            const style = draftStyles[field.key];
            const fontSize = style?.fontSize ?? field.fontSize;
            let view = draftViews.get(field.key);
            if ((!style && value === field.default_text) || ![field.x, field.y, field.width, field.height, fontSize].every(Number.isFinite)) {
                view?.region.remove();
                draftViews.delete(field.key);
                continue;
            }
            if (!view) {
                const region = document.createElement('div');
                position(region, field);
                Object.assign(region.style, {
                    overflow: 'hidden', display: 'grid', alignContent: 'center', pointerEvents: 'none',
                });
                const background = document.createElement('img');
                background.src = cleanSource.src;
                const text = document.createElement('div');
                text.dir = 'rtl';
                Object.assign(text.style, {
                    position: 'relative', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
                    fontFamily: field.fontFamily === 'amiri' ? '"Invitation Amiri", serif' : '"Invitation Tajawal", sans-serif',
                    fontWeight: field.bold ? '700' : '400', lineHeight: '1.2', textAlign: field.alignment ?? 'center',
                });
                region.append(background, text);
                draftLayer.append(region);
                view = { region, background, text };
                draftViews.set(field.key, view);
            }
            const { background, text } = view;
            Object.assign(background.style, {
                position: 'absolute', width: width + 'px', height: height + 'px',
                maxWidth: 'none', left: -field.x * width / 100 + 'px', top: -field.y * height / 100 + 'px',
            });
            if (text.textContent !== value) text.textContent = value;
            text.style.fontSize = Math.min(width, height) * fontSize / 100 + 'px';
            text.style.color = style?.color ?? field.color ?? '#ffffff';
        }
        return true;
    }

    function formatting(field, container) {
        if (!Number.isFinite(field.fontSize) || !original.naturalWidth) return;
        const shortSide = Math.min(original.naturalWidth, original.naturalHeight);
        const initial = Math.max(1, Math.round((draftStyles[field.key]?.fontSize ?? field.fontSize) * shortSide / 100));
        const defaultSize = Math.max(1, Math.round(field.fontSize * shortSide / 100));
        const updateStyle = (property, value) => {
            const style = { ...draftStyles[field.key] };
            if (value === undefined) delete style[property];
            else style[property] = value;
            if (Object.keys(style).length) draftStyles[field.key] = style;
            else delete draftStyles[field.key];
            schedulePreview();
        };
        const size = document.createElement('input');
        const slider = document.createElement('input');
        const color = document.createElement('input');
        const sizeLabel = document.createElement('label');
        const colorLabel = document.createElement('label');
        sizeLabel.textContent = 'حجم الخط بالبكسل ';
        colorLabel.textContent = 'لون الخط ';
        for (const [input, type] of [[size, 'number'], [slider, 'range']]) {
            Object.assign(input, { type, min: 1, max: shortSide, step: type === 'range' ? 'any' : 1, value: initial });
            input.addEventListener('input', () => {
                const pixels = input.valueAsNumber;
                if (!(pixels >= 1 && pixels <= shortSide)) return;
                size.value = String(Math.round(pixels));
                if (input === size) slider.value = size.value;
                updateStyle('fontSize', pixels === defaultSize ? undefined : pixels / shortSide * 100);
            });
        }
        size.inputMode = 'numeric';
        size.addEventListener('change', () => { if (!size.checkValidity() || !size.value) size.value = String(Math.round(slider.valueAsNumber)); });
        slider.addEventListener('change', () => {
            slidingPointer = null;
            const pixels = Math.round(slider.valueAsNumber);
            slider.value = size.value = String(pixels);
            updateStyle('fontSize', pixels === defaultSize ? undefined : pixels / shortSide * 100);
        });
        slider.setAttribute('aria-label', 'تغيير حجم الخط');
        slider.addEventListener('pointerdown', (event) => { slidingPointer = event.pointerId; });
        color.type = 'color';
        color.value = draftStyles[field.key]?.color ?? field.color ?? '#ffffff';
        color.addEventListener('input', () => updateStyle('color', color.value === field.color ? undefined : color.value));
        sizeLabel.append(size);
        colorLabel.append(color);
        container.replaceChildren(sizeLabel, slider, colorLabel);
    }

    function cancelPreview() {
        revision++;
        clearTimeout(timer);
        request?.abort();
        request = undefined;
        renderTask = undefined;
        if (frame?.png && frame.url !== appliedSvg?.url) URL.revokeObjectURL(frame.url);
        frame = null;
    }

    function draftValues() {
        return fields.map((field) => [field, inputs.get(field.key).value.trim()]);
    }

    function hasDraftEdits(values) {
        return values.some(([field, value]) => value !== field.default_text || draftStyles[field.key]);
    }

    async function render(values) {
        if (card.dataset.svgSource) {
            svgRenderer ??= window.openEditableSvg(card.dataset.svgSource, dialog.dataset.svgFonts)
                .catch((error) => { svgRenderer = undefined; throw error; });
            const renderer = await svgRenderer;
            if (renderer.design.revision !== card.dataset.artworkRevision) {
                throw new Error('تغيّر القالب. حدّث الصفحة وافتحه من جديد.');
            }
            const png = await renderer.render(
                Object.fromEntries(values.map(([field, value]) => [field.key, value])),
                Object.fromEntries(values.map(([field]) => [field.key, field.label])),
            );
            return { png, url: URL.createObjectURL(png) };
        }
        request = new AbortController();
        const data = new FormData();
        data.set('_token', form.elements._token.value);
        data.set('template_key', card.dataset.type);
        data.set('creative_id', card.dataset.id);
        data.set('creative_edit_source', card.dataset.artworkRevision);
        for (const [field, value] of values) data.set('template_vars[' + field.key + ']', value);
        appendStyles(data, draftStyles);
        const response = await fetch(dialog.dataset.previewUrl, {
            method: 'POST', headers: { Accept: 'application/json' }, body: data, signal: request.signal,
        });
        const result = await response.json();
        if (!response.ok || !result.artwork_image) throw new Error(result.message);
        return { url: result.artwork_image };
    }

    function renderDraft(values, current) {
        if (frame) return Promise.resolve(frame);
        renderTask ??= render(values).then((result) => {
            if (current !== revision) {
                if (result.png) URL.revokeObjectURL(result.url);
                return null;
            }
            frame = result;
            return result;
        }).finally(() => {
            if (current === revision) renderTask = undefined;
        });
        return renderTask;
    }

    function schedulePreview() {
        if (applying) return;
        cancelPreview();
        const current = revision;
        const values = draftValues();
        const dirty = hasDraftEdits(values);
        if (draftPaint === null) {
            draftPaint = requestAnimationFrame(() => {
                draftPaint = null;
                const latest = draftValues();
                if (!hasDraftEdits(latest)) {
                    clearDraft();
                    live.hidden = true;
                } else if (drawDraft(latest)) live.hidden = true;
            });
        }
        retry.hidden = true;
        apply.disabled = false;
        status.textContent = dirty ? 'جارٍ تجهيز المعاينة…' : '';
        if (!dirty || slidingPointer !== null) return;

        timer = setTimeout(async () => {
            try {
                const result = await renderDraft(values, current);
                if (!result || current !== revision) return;
                const decoded = new Image();
                decoded.src = result.url;
                await decoded.decode();
                if (current !== revision) return;
                live.src = result.url;
                clearDraft();
                live.hidden = false;
                status.textContent = '';
            } catch (error) {
                if (current !== revision) return;
                status.textContent = error.message || 'تعذّر تحديث المعاينة.';
                retry.hidden = false;
            }
        }, 300);
    }

    function finishSliding(event) {
        if (event.pointerId !== slidingPointer) return;
        slidingPointer = null;
        if (dialog.open) schedulePreview();
    }

    window.addEventListener('pointerup', finishSliding);
    window.addEventListener('pointercancel', finishSliding);

    open.addEventListener('click', () => {
        card = selectedCard();
        if (!card || card.dataset.personalEditor) return;
        draftStyles = Object.fromEntries(Object.entries(appliedStyles).map(([key, style]) => [key, { ...style }]));
        cleanSource = undefined;
        live.hidden = true;
        clearDraft();
        original.src = card.dataset.url;
        if (card.dataset.editableImage) {
            const image = new Image();
            cleanSource = image;
            image.onload = () => { if (dialog.open && cleanSource === image && !frame) schedulePreview(); };
            image.src = card.dataset.editableImage;
        }
        fields = JSON.parse(card.dataset.editableFields);
        inputs.clear();
        const targets = byId('preparedArtworkTargets');
        const fieldList = byId('preparedArtworkFields');
        targets.replaceChildren();
        fieldList.replaceChildren();
        for (const field of fields) {
            const input = document.createElement('textarea');
            input.className = 'block w-full rounded-xl border p-2 font-normal';
            input.setAttribute('aria-label', field.label);
            input.placeholder = field.label;
            input.rows = Math.max(1, Math.min(3, field.default_text.split('\n').length));
            input.maxLength = 255;
            input.value = byId('inv-var-' + field.key)?.value ?? field.default_text;
            input.addEventListener('input', schedulePreview);
            const controls = document.createElement('div');
            controls.className = 'flex gap-3 flex-wrap items-center';
            const panel = document.createElement('div');
            panel.className = 'grid gap-2';
            panel.append(input, controls);
            fieldList.append(panel);
            if (!card.dataset.svgSource && Number.isFinite(field.fontSize)) {
                const showFormatting = () => formatting(field, controls);
                if (original.complete && original.naturalWidth) showFormatting();
                else original.addEventListener('load', () => { if (controls.isConnected) showFormatting(); }, { once: true });
            }
            inputs.set(field.key, input);

            if (![field.x, field.y, field.width, field.height].every(Number.isFinite)) continue;
            const target = document.createElement('button');
            target.type = 'button';
            target.setAttribute('aria-label', 'تعديل ' + field.label);
            Object.assign(target.style, {
                padding: '0', border: '2px solid #10b981',
            });
            position(target, field);
            target.addEventListener('click', () => input.focus());
            targets.append(target);
        }
        dialog.showModal();
        schedulePreview();
    });

    apply.addEventListener('click', async () => {
        if (applying || card !== selectedCard()) return;
        const values = draftValues();
        if (hasDraftEdits(values) && !frame) {
            const current = revision;
            applying = true;
            apply.disabled = true;
            byId('preparedArtworkFields').toggleAttribute('inert', true);
            clearTimeout(timer);
            status.textContent = 'جارٍ تطبيق التعديلات…';
            try {
                const result = await renderDraft(values, current);
                if (!result || current !== revision || !dialog.open) return;
            } catch (error) {
                if (current === revision) {
                    status.textContent = error.message || 'تعذّر تطبيق التعديلات.';
                    retry.hidden = false;
                }
                return;
            } finally {
                if (current === revision) {
                    applying = false;
                    apply.disabled = false;
                    byId('preparedArtworkFields').removeAttribute('inert');
                }
            }
        }
        for (const [key, input] of inputs) {
            const field = byId('inv-var-' + key);
            if (field) field.value = input.value.trim();
        }
        if (appliedSvg) URL.revokeObjectURL(appliedSvg.url);
        appliedSvg = frame?.png ? { ...frame, id: card.dataset.id } : undefined;
        appliedStyles = draftStyles;
        applied.dataset.templateId = selection.value;
        if (frame) applied.dataset.previewImage = frame.url;
        else delete applied.dataset.previewImage;
        applied.dispatchEvent(new Event('change'));
        dialog.close();
    });
    retry.addEventListener('click', schedulePreview);
    byId('preparedArtworkCancel').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
        cancelPreview();
        if (draftPaint !== null) cancelAnimationFrame(draftPaint);
        draftPaint = null;
        slidingPointer = null;
        applying = false;
        byId('preparedArtworkFields').removeAttribute('inert');
        svgRenderer?.then((renderer) => renderer.close(), () => {});
        svgRenderer = undefined;
    });
    form.addEventListener('formdata', (event) => {
        if (appliedSvg?.id === selection.value) event.formData.set('svg_card', appliedSvg.png, 'invitation.png');
        if (applied.dataset.templateId === selection.value) appendStyles(event.formData, appliedStyles);
    });
    selection.addEventListener('change', syncSelection);
    syncSelection();
})();
