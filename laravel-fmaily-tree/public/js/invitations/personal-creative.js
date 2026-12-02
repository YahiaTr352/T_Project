(() => {
    const selector = document.getElementById('creative_id');
    const invitation = document.getElementById('invitationForm');
    const dialog = document.getElementById('personalCreativeDialog');
    const editor = document.getElementById('creativeSubmission');
    const preview = document.getElementById('preparedArtworkPreview');
    const open = document.getElementById('preparedArtworkOpen');
    const status = document.getElementById('submissionStatus');
    let saved;
    let editing;
    let request;

    open.addEventListener('click', async () => {
        const card = Array.from(document.querySelectorAll('.creative-pick')).find((item) => item.dataset.id === selector.value);
        if (!card?.dataset.personalEditor || dialog.open) return;
        editing = undefined;
        document.getElementById('creativeFieldEditor').hidden = true;
        document.getElementById('submissionSend').disabled = true;
        document.getElementById('creativeEditorToggle').disabled = true;
        document.getElementById('submissionArtworkThumbnail').hidden = true;
        status.removeAttribute('data-error');
        status.textContent = 'جارٍ فتح القالب…';
        dialog.showModal();
        const pending = new AbortController();
        request = pending;
        try {
            const response = await fetch(card.dataset.personalEditor, {
                headers: { Accept: 'application/json' }, signal: pending.signal,
            });
            if (!response.ok) throw new Error('تعذّر فتح هذا القالب.');
            const source = await response.json();
            if (!dialog.open || pending.signal.aborted || selector.value !== card.dataset.id) return;
            const changes = saved?.id === card.dataset.id && saved.revision === source.revision ? saved : null;
            if (source.legacyText && !changes) {
                const values = new FormData(invitation);
                const field = source.fields.creative_text_1;
                field.text = field.text.replace(/\{([a-z_]+)\}/g, (placeholder, key) =>
                    values.get('template_vars[' + key + ']') || placeholder).slice(0, 255);
            }
            if (saved && !changes) {
                saved = undefined;
                delete preview.dataset.previewImage;
            }
            editing = { id: card.dataset.id, revision: source.revision };
            editor.dispatchEvent(new CustomEvent('creative-personal-open', {
                detail: changes ? { ...source, fields: changes.fields, images: changes.images } : source,
            }));
        } catch (error) {
            if (pending.signal.aborted) return;
            status.textContent = error.message;
            status.setAttribute('data-error', '');
        }
    });

    editor.addEventListener('creative-personal-apply', (event) => {
        if (!dialog.open || !editing || editing.id !== selector.value) return;
        saved = { ...editing, ...event.detail };
        preview.dataset.templateId = saved.id;
        preview.dataset.previewImage = saved.image;
        dialog.close();
        preview.dispatchEvent(new Event('change'));
    });

    dialog.addEventListener('close', () => request?.abort());
    selector.addEventListener('change', () => {
        if (saved && saved.id !== selector.value) saved = undefined;
        if (dialog.open && editing && editing.id !== selector.value) dialog.close();
    });

    invitation.addEventListener('formdata', ({ formData }) => {
        if (!saved || saved.id !== selector.value) return;
        formData.set('personal_fields', saved.data.get('fields'));
        formData.set('personal_revision', saved.revision);
        for (const [key, value] of saved.data) {
            if (key.startsWith('image_overlays[')) formData.set(key, value);
        }
    });
})();
