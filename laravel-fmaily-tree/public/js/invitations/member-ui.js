(() => {
    'use strict';
    const imageDialog = document.getElementById('invImageViewer');
    const image = document.getElementById('invImage');
    const stage = document.getElementById('invImageStage');
    const pointers = new Map();
    let scale = 1, x = 0, y = 0, start = null;
    const distance = (points) => Math.hypot(points[0].clientX - points[1].clientX, points[0].clientY - points[1].clientY);
    const apply = () => {
        scale = Math.min(4, Math.max(1, scale));
        const width = image.clientWidth, height = image.clientHeight;
        x = Math.min(width * (scale - 1) / 2, Math.max(-width * (scale - 1) / 2, x));
        y = Math.min(height * (scale - 1) / 2, Math.max(-height * (scale - 1) / 2, y));
        image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    };
    function rebase() {
        const points = [...pointers.values()];
        start = points.length ? { points, scale, x, y, distance: points.length > 1 ? Math.max(1, distance(points)) : 0 } : null;
    }
    function openImage(url, title) {
        if (!url) return;
        pointers.clear(); scale = 1; x = 0; y = 0; start = null;
        image.style.transform = '';
        image.hidden = true;
        document.getElementById('invImageLoading').hidden = false;
        document.getElementById('invImageError').hidden = true;
        image.src = url;
        image.alt = title || 'صورة الدعوة';
        document.getElementById('invImageTitle').textContent = title || 'صورة الدعوة';
        if (!imageDialog.open) imageDialog.showModal();
    }
    stage.addEventListener('pointerdown', (event) => {
        pointers.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
        stage.setPointerCapture(event.pointerId); rebase(); event.preventDefault();
    });
    stage.addEventListener('pointermove', (event) => {
        if (!pointers.has(event.pointerId) || !start) return;
        pointers.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
        const points = [...pointers.values()];
        if (points.length > 1) scale = start.scale * distance(points) / start.distance;
        else { x = start.x + points[0].clientX - start.points[0].clientX; y = start.y + points[0].clientY - start.points[0].clientY; }
        apply();
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => stage.addEventListener(name, (event) => { pointers.delete(event.pointerId); rebase(); }));
    stage.addEventListener('wheel', (event) => { event.preventDefault(); scale *= Math.exp(-event.deltaY * .002); apply(); }, { passive: false });
    stage.addEventListener('dblclick', () => { scale = scale > 1 ? 1 : 2.5; x = 0; y = 0; apply(); });
    image.addEventListener('load', () => { image.hidden = false; document.getElementById('invImageLoading').hidden = true; apply(); });
    image.addEventListener('error', () => { image.hidden = true; document.getElementById('invImageLoading').hidden = true; document.getElementById('invImageError').hidden = false; });

    document.addEventListener('click', (event) => {
        const close = event.target.closest('[data-inv-close]');
        if (close) close.closest('dialog')?.close();
        const target = event.target.closest('img[data-zoomable], [data-inv-image]');
        if (target) { event.preventDefault(); event.stopPropagation(); openImage(target.dataset.invImage || target.currentSrc || target.src, target.dataset.imageTitle || target.alt); }
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.matches('img[data-zoomable]')) openImage(event.target.currentSrc || event.target.src, event.target.alt);
    });
    document.querySelectorAll('dialog').forEach((dialog) => {
        dialog.addEventListener('click', (event) => {
            if (event.target !== dialog) return;
            const bounds = dialog.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
        });
    });

    const logDialog = document.getElementById('invLogDialog');
    const logBody = document.getElementById('invLogBody');
    let activeLog = null;
    function showLog(details) {
        if (activeLog) logDialog.close();
        activeLog = details;
        const summary = details.querySelector(':scope > summary');
        document.getElementById('invLogTitle').textContent = summary.querySelector('.invitation-log-text')?.textContent.trim() || 'تفاصيل الدعوة';
        logBody.dataset.invitationFont = details.dataset.invitationFont || '';
        logBody.dataset.invitationWeight = details.dataset.invitationWeight || '';
        [...details.children].filter((node) => node !== summary).forEach((node) => logBody.append(node));
        details.open = false;
        logDialog.showModal();
    }
    logDialog.addEventListener('close', () => {
        if (activeLog) { while (logBody.firstChild) activeLog.append(logBody.firstChild); activeLog = null; }
    });
    document.querySelectorAll('details.log-item').forEach((details) => {
        const summary = details.querySelector(':scope > summary');
        summary.addEventListener('click', (event) => { event.preventDefault(); showLog(details); });
        if (details.open && !activeLog) showLog(details);
    });

    document.querySelectorAll('.inv-sila-tree').forEach((root) => {
        const dialog = document.createElement('dialog');
        dialog.className = 'inv-dialog inv-sheet inv-recipient-dialog';
        dialog.setAttribute('aria-label', 'اختيار المستلمين من العائلة');
        const header = document.createElement('header'); header.className = 'inv-dialog-header';
        const title = document.createElement('h2'); title.textContent = 'اختيار المستلمين من العائلة';
        const close = document.createElement('button'); close.type = 'button'; close.className = 'inv-dialog-close'; close.dataset.invClose = ''; close.setAttribute('aria-label', 'إغلاق اختيار المستلمين'); close.textContent = '×';
        header.append(title, close);
        const content = document.createElement('div'); content.className = 'inv-dialog-content';
        [...root.children].filter((node) => !node.matches('.inv-picker-hidden, .inv-picker-selected')).forEach((node) => content.append(node));
        const footer = document.createElement('footer'); footer.className = 'inv-dialog-footer';
        const confirm = document.createElement('button'); confirm.type = 'button'; confirm.className = 'inv-btn-primary'; confirm.textContent = 'تأكيد الاختيار'; confirm.dataset.invClose = ''; footer.append(confirm);
        dialog.append(header, content, footer);
        const open = document.createElement('button'); open.type = 'button'; open.className = 'inv-btn-outline inv-picker-open'; open.textContent = 'اختيار من الشجرة'; open.setAttribute('aria-haspopup', 'dialog');
        open.addEventListener('click', () => dialog.showModal());
        root.prepend(open); root.append(dialog);
    });

    document.querySelectorAll('img[data-zoomable]').forEach((photo) => {
        if (photo.id === 'invitationPreviewArtwork') return;
        const parent = photo.parentElement;
        parent.style.position = 'relative';
        const expand = document.createElement('button'); expand.type = 'button'; expand.className = 'inv-image-expand';
        expand.setAttribute('aria-label', 'تكبير ' + (photo.alt || 'الصورة')); expand.innerHTML = '<i class="fas fa-expand-alt" aria-hidden="true"></i>';
        expand.addEventListener('click', () => openImage(photo.currentSrc || photo.src, photo.alt)); parent.append(expand);
    });

    ['preparedArtworkOriginal', 'creativeCanvasImage'].forEach((id) => {
        const photo = document.getElementById(id);
        if (!photo) return;
        const expand = document.createElement('button'); expand.type = 'button'; expand.className = 'inv-image-expand';
        expand.setAttribute('aria-label', 'تكبير صورة التصميم'); expand.innerHTML = '<i class="fas fa-expand-alt" aria-hidden="true"></i>';
        expand.addEventListener('click', () => {
            const preview = document.getElementById(id === 'preparedArtworkOriginal' ? 'preparedArtworkLive' : 'creativeCanvasPreview');
            const current = preview && !preview.hidden ? preview : photo;
            openImage(current.currentSrc || current.src, current.alt);
        });
        photo.parentElement.append(expand);
    });

    const groupForm = document.querySelector('form.inv-group-form');
    if (groupForm && typeof HTMLDialogElement !== 'undefined') {
        const dialog = document.createElement('dialog');
        dialog.className = 'inv-dialog inv-sheet inv-group-form-sheet';
        dialog.setAttribute('aria-label', groupForm.dataset.sheetTitle);
        dialog.setAttribute('dir', 'rtl');
        const header = document.createElement('header'); header.className = 'inv-dialog-header';
        const title = document.createElement('h2'); title.textContent = groupForm.dataset.sheetTitle;
        const close = document.createElement('a'); close.className = 'inv-dialog-close'; close.href = groupForm.dataset.closeUrl; close.setAttribute('aria-label', 'إغلاق'); close.textContent = '×';
        if (groupForm.classList.contains('inv-group-editor')) {
            const identity = document.createElement('div'); identity.className = 'inv-group-dialog-identity';
            const isNew = groupForm.dataset.groupMode === 'create';
            const icon = document.createElement('span'); icon.className = 'inv-group-dialog-icon'; icon.innerHTML = isNew ? '<i class="fas fa-users" aria-hidden="true"></i>' : '<i class="fas fa-user-pen" aria-hidden="true"></i>';
            const text = document.createElement('div');
            const subtitle = document.createElement('p'); subtitle.className = 'inv-group-dialog-subtitle'; subtitle.textContent = isNew ? 'قائمة عائلية لدعواتك القادمة' : groupForm.elements.name.value;
            text.append(title, subtitle); identity.append(icon, text); header.append(identity, close);
            const memberInputs = groupForm.querySelector('.inv-picker-hidden');
            const count = groupForm.querySelector('[data-inv-member-count]');
            const updateCount = () => { count.textContent = `${memberInputs.querySelectorAll('input').length} عضو`; };
            new MutationObserver(updateCount).observe(memberInputs, { childList: true, subtree: true });
        } else header.append(title, close);
        dialog.append(header, groupForm); document.body.append(dialog);
        dialog.addEventListener('cancel', (event) => { event.preventDefault(); window.location.assign(groupForm.dataset.closeUrl); });
        dialog.showModal();
    }

    window.InvitationUI = { openImage };
})();
