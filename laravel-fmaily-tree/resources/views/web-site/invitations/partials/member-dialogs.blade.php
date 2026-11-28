<dialog id="invLogDialog" class="inv-dialog inv-sheet" dir="rtl" aria-labelledby="invLogTitle">
    <header class="inv-dialog-header">
        <h2 id="invLogTitle">تفاصيل الدعوة</h2>
        <button type="button" class="inv-dialog-close" data-inv-close aria-label="إغلاق تفاصيل الدعوة"><i class="fas fa-times" aria-hidden="true"></i></button>
    </header>
    <div id="invLogBody" class="inv-dialog-content"></div>
    <footer class="inv-dialog-footer"><button type="button" class="inv-btn-primary" data-inv-close>إغلاق</button></footer>
</dialog>
<dialog id="invImageViewer" dir="rtl" aria-labelledby="invImageTitle">
    <header class="inv-image-header">
        <h2 id="invImageTitle">صورة الدعوة</h2>
        <button type="button" class="inv-dialog-close" data-inv-close aria-label="إغلاق الصورة"><i class="fas fa-times" aria-hidden="true"></i></button>
    </header>
    <div id="invImageStage" class="inv-image-stage">
        <div id="invImageLoading" class="inv-skeleton" style="width:80%;height:55dvh" role="status" aria-label="جارٍ تحميل الصورة" hidden></div>
        <img id="invImage" alt="صورة الدعوة" draggable="false">
        <p id="invImageError" role="alert" hidden>تعذّر تحميل الصورة.</p>
    </div>
    <p class="inv-image-hint">استخدم إصبعين للتكبير والتصغير، أو عجلة الفأرة · انقر مرتين لاستعادة الحجم</p>
</dialog>
