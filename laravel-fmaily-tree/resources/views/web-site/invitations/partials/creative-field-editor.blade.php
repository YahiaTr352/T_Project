<div class="creative-editor-intro">
    <img id="submissionArtworkThumbnail" class="creative-editor-thumbnail" alt="معاينة التصميم المختار" hidden>
    <div class="creative-editor-intro-copy">
        <span class="creative-editor-intro-icon" aria-hidden="true"><i class="fas fa-pen-ruler"></i></span>
        <div>
            <h3>متغيّرات التصميم</h3>
            <p>أضف حقلًا للاسم أو التاريخ أو المكان ليقدر العضو يغيّر قيمته عند استخدام التصميم.</p>
            <p class="creative-editor-hint" id="creativeEditorIntroHint">اختر صورة، ثم افتح المحرّر لتحديد مكان كل حقل وضبط تنسيقه.</p>
        </div>
    </div>
    <button id="creativeEditorToggle" type="button" class="creative-editor-button creative-editor-primary"
        aria-controls="creativeFieldEditor" aria-expanded="false" disabled>
        <i class="fas fa-pen-to-square" aria-hidden="true"></i>
        <span id="creativeEditorToggleLabel">فتح محرّر المتغيّرات</span>
    </button>
</div>
<section id="creativeFieldEditor" class="creative-field-editor" aria-label="محرّر المتغيّرات" hidden>
    <header class="creative-editor-heading">
        <button id="creativeAddField" type="button" class="creative-editor-button creative-editor-primary">
            <i class="fas fa-plus" aria-hidden="true"></i> إضافة حقل
        </button>
    </header>

    <div class="creative-editor-workspace">
        <div class="creative-editor-board">
            <div class="creative-editor-toolbar">
                <label class="creative-editor-zoom">تكبير <input id="creativeZoom" type="range" min="100" max="250" step="10" value="100"></label>
            </div>
            <div id="creativeCanvasScroll" class="creative-editor-scroll" dir="ltr">
                <div id="creativeCanvasStage" class="creative-editor-stage" tabindex="0" aria-label="صورة التصميم">
                    <img id="creativeCanvasImage" alt="تصميم الدعوة" draggable="false">
                    <div id="creativeCanvasFields" class="creative-editor-overlays"></div>
                </div>
            </div>
            <p class="creative-editor-hint">اضغط على الحقل للكتابة، واسحبه لتحريكه أو اسحب المقبض لتغيير حجمه.</p>
        </div>
        <aside class="creative-editor-inspector" aria-label="إعدادات الحقول">
            <h4>حقول الكتابة</h4>
            <div id="creativeFieldList" class="creative-editor-field-list"></div>
            <p id="creativeFieldsEmpty" class="creative-editor-hint">تظهر إعدادات الحقل بعد تحديد مكانه على التصميم.</p>
            <div class="creative-editor-tools" role="group" aria-label="أدوات الحقل">
                @foreach ([
                    'text' => ['تحرير', 'fa-pen-to-square'], 'font' => ['الخط', 'fa-font'],
                    'format' => ['تنسيق', 'fa-align-center'], 'size' => ['الحجم', 'fa-text-height'],
                    'color' => ['اللون', 'fa-palette'], 'position' => ['الموضع', 'fa-arrows-up-down-left-right'],
                ] as $tool => [$caption, $icon])
                    <button type="button" disabled data-creative-tool="{{ $tool }}" aria-pressed="false"
                        @if($tool !== 'text') aria-controls="creative-tool-{{ $tool }}" @endif>
                        <i class="fas {{ $icon }}" aria-hidden="true"></i>
                        <span>{{ $caption }}</span>
                    </button>
                @endforeach
            </div>
            <fieldset id="creativeFieldSettings" hidden>
                <div id="creative-tool-font" data-creative-panel="font" hidden>
                    <label>الخط <select data-field-property="fontFamily"><option value="tajawal">تجوال</option><option value="amiri">أميري</option></select></label>
                </div>
                <div id="creative-tool-size" data-creative-panel="size" hidden>
                    <div class="creative-editor-size-row">
                        <button type="button" class="creative-editor-button" data-font-size-step="-1" aria-label="تصغير حجم الخط">−</button>
                        <div class="creative-editor-size-entry">
                            <button type="button" class="creative-editor-button" data-font-size-step="1" aria-label="تكبير حجم الخط">+</button>
                            <input id="creativeFontSize" data-field-property="fontPixels" type="number" min="1" step="1" inputmode="numeric" aria-label="حجم الخط بالبكسل">
                        </div>
                    </div>
                    <input id="creativeFontSizeRange" type="range" min="1" step="any" aria-label="تغيير حجم الخط">
                </div>
                <div id="creative-tool-format" data-creative-panel="format" hidden>
                    <label>المحاذاة <select data-field-property="alignment"><option value="center">وسط</option><option value="right">يمين</option><option value="left">يسار</option></select></label>
                    <label class="creative-editor-check"><input type="checkbox" data-field-property="bold"> خط عريض</label>
                </div>
                <div id="creative-tool-color" data-creative-panel="color" hidden>
                    <label>لون الخط <input data-field-property="color" type="color"></label>
                </div>
                <div id="creative-tool-position" data-creative-panel="position" hidden>
                    <div class="creative-editor-settings-grid">
                        <label>من اليسار (%) <input data-field-property="x" type="number" min="0" max="99" step="any"></label>
                        <label>من الأعلى (%) <input data-field-property="y" type="number" min="0" max="99" step="any"></label>
                        <label>العرض (%) <input data-field-property="width" type="number" min="1" max="100" step="any"></label>
                        <label>الارتفاع (%) <input data-field-property="height" type="number" min="1" max="100" step="any"></label>
                    </div>
                </div>
                <button id="creativeRemoveField" type="button" class="creative-editor-remove"><i class="fas fa-trash" aria-hidden="true"></i> حذف الحقل</button>
            </fieldset>
            <p id="creativePreviewStatus" class="creative-editor-status" role="status"></p>
        </aside>
    </div>
</section>
