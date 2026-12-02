<div class="creative-editor-intro">
    <img id="submissionArtworkThumbnail" class="creative-editor-thumbnail" alt="معاينة التصميم المختار" hidden>
    <div class="creative-editor-intro-copy">
        <span class="creative-editor-intro-icon" aria-hidden="true"><i class="fas fa-pen-ruler"></i></span>
        <div>
            <h3>متغيّرات التصميم</h3>
            <p>أضف حقلًا للاسم أو التاريخ أو المكان ليقدر العضو يغيّر قيمته عند استخدام التصميم.</p>
            <p class="creative-editor-hint" id="creativeEditorIntroHint">{{ ($editingSavedDesign ?? false) ? 'عدّل الحقول المحفوظة أو أضف حقولًا جديدة.' : 'اختر صورة، ثم افتح المحرّر لتحديد مكان كل حقل وضبط تنسيقه.' }}</p>
        </div>
    </div>
    <button id="creativeEditorToggle" type="button" class="creative-editor-button creative-editor-primary"
        aria-controls="creativeFieldEditor" aria-expanded="false" disabled>
        <i class="fas fa-pen-to-square" aria-hidden="true"></i>
        <span id="creativeEditorToggleLabel">فتح محرّر المتغيّرات</span>
    </button>
</div>
<section id="creativeFieldEditor" class="creative-field-editor" aria-label="محرّر المتغيّرات" hidden>
    <div class="creative-editor-workspace">
        <div class="creative-editor-board">
            <div class="creative-editor-toolbar">
                <label class="creative-editor-zoom">تكبير <input id="creativeZoom" type="range" min="100" max="250" step="10" value="100"></label>
                <div role="group" class="creative-editor-actions" aria-label="عناصر التصميم">
                    <div class="creative-editor-action-buttons">
                        <button id="creativeAddToggle" type="button" class="creative-editor-button creative-editor-primary"
                            aria-controls="creativeAddPanel" aria-expanded="false">
                            <i class="fas fa-plus" aria-hidden="true"></i> إضافة
                        </button>
                        <button id="creativeElementToggle" type="button" class="creative-editor-button"
                            aria-controls="creativeElementPanel" aria-expanded="false" disabled>
                            <i class="fas fa-layer-group" aria-hidden="true"></i> المتغيّرات والصور المضافة
                        </button>
                    </div>
                    <div id="creativeAddPanel" class="creative-editor-popup" hidden>
                        <button id="creativeAddField" type="button" class="creative-editor-button">
                            <i class="fas fa-font" aria-hidden="true"></i> إضافة حقل
                        </button>
                        <button id="creativeAddImage" type="button" class="creative-editor-button">
                            <i class="fas fa-image" aria-hidden="true"></i> إضافة صورة
                        </button>
                    </div>
                    <div id="creativeElementPanel" class="creative-editor-popup creative-editor-elements" hidden></div>
                    <input id="creativeOverlayFile" type="file" accept="image/jpeg,image/png,image/webp"
                        data-max-images="{{ \App\Services\Invitations\CreativeImageOverlay::MAX_IMAGES }}" hidden>
                </div>
            </div>
            <div class="creative-editor-legend">
                <span class="creative-editor-legend-fields">حقول الكتابة</span>
                <span class="creative-editor-legend-images">الصور المضافة</span>
            </div>
            <div id="creativeCanvasScroll" class="creative-editor-scroll" dir="ltr">
                <div id="creativeCanvasStage" class="creative-editor-stage" tabindex="0" aria-label="صورة التصميم">
                    <img id="creativeCanvasImage" alt="تصميم الدعوة" draggable="false">
                    <div id="creativeImageOverlays"></div>
                    <template id="creativeImageOverlayTemplate">
                        <div class="creative-editor-image-overlay">
                            <img alt="" draggable="false">
                            <button type="button" class="creative-editor-region-target"></button>
                            <button type="button" class="creative-editor-handle" data-overlay-resize></button>
                        </div>
                    </template>
                    <div id="creativeCanvasFields" class="creative-editor-overlays"></div>
                </div>
            </div>
            <p class="creative-editor-hint">اضغط على حقل أو صورة لتحديدها، واسحب العنصر أو مقبضه لتغيير الموضع أو الحجم.</p>
        </div>
        <aside class="creative-editor-inspector" aria-label="إعدادات العنصر">
            <h4>إعدادات العنصر</h4>
            <p id="creativeFieldsEmpty" class="creative-editor-hint">حدّد حقلًا أو صورة على التصميم.</p>
            <div id="creativeOverlaySettings" class="creative-editor-overlay-settings" hidden>
                <button id="creativeReplaceImage" type="button" class="creative-editor-button">استبدال الصورة</button>
                <button id="creativeRemoveImage" type="button" class="creative-editor-remove">إزالة الصورة المحددة</button>
            </div>
            <div class="creative-editor-tools" role="group" aria-label="أدوات الحقل">
                @foreach ([
                    'text' => ['تحرير', 'fa-pen-to-square'], 'font' => ['الخط', 'fa-font'],
                    'format' => ['تنسيق', 'fa-align-center'], 'size' => ['الحجم', 'fa-text-height'],
                    'color' => ['اللون', 'fa-palette'],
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
                        <div class="creative-editor-size-entry">
                            <button type="button" class="creative-editor-button" data-font-size-step="1" aria-label="تكبير حجم الخط">+</button>
                            <input id="creativeFontSize" data-field-property="fontPixels" type="number" min="1" step="1" inputmode="numeric" aria-label="حجم الخط بالبكسل">
                            <button type="button" class="creative-editor-button" data-font-size-step="-1" aria-label="تصغير حجم الخط">−</button>
                        </div>
                        <input id="creativeFontSizeRange" type="range" min="1" step="any" dir="rtl" aria-label="تغيير حجم الخط">
                    </div>
                </div>
                <div id="creative-tool-format" data-creative-panel="format" hidden>
                    @if ($editingSavedDesign ?? false)
                        <label>اسم الحقل <input type="text" maxlength="60" data-field-property="label"></label>
                    @endif
                    <label>المحاذاة <select data-field-property="alignment"><option value="center">وسط</option><option value="right">يمين</option><option value="left">يسار</option></select></label>
                    <label class="creative-editor-check"><input type="checkbox" data-field-property="bold"> خط عريض</label>
                    @if ($editingSavedDesign ?? false)
                        <label class="creative-editor-check"><input type="checkbox" data-field-property="replacePrinted"> استبدال الكتابة الموجودة في الصورة داخل الحقل</label>
                    @endif
                </div>
                <div id="creative-tool-color" data-creative-panel="color" hidden>
                    <div class="creative-editor-swatches" role="group" aria-label="ألوان الخط الجاهزة">
                        @foreach ([
                            'أبيض' => '#ffffff', 'رمادي' => '#8b929c', 'أسود' => '#111827', 'بيج' => '#f8dfba',
                            'أحمر' => '#e63946', 'برتقالي' => '#f2994a', 'أصفر' => '#f2c94c', 'أخضر' => '#168451',
                            'فيروزي' => '#19b8ae', 'أزرق' => '#2878dc', 'بنفسجي' => '#793bd1', 'وردي' => '#eb64a2',
                        ] as $label => $color)
                            <button type="button" class="creative-editor-swatch" data-color-swatch="{{ $color }}"
                                aria-label="{{ $label }}" title="{{ $label }}" aria-pressed="false">
                                <span style="background-color: {{ $color }}" aria-hidden="true"></span>
                            </button>
                        @endforeach
                    </div>
                    <label>لون مخصّص <input data-field-property="color" type="color"></label>
                </div>
                <button id="creativeRemoveField" type="button" class="creative-editor-remove"><i class="fas fa-trash" aria-hidden="true"></i> حذف الحقل</button>
            </fieldset>
            <p id="creativePreviewStatus" class="creative-editor-status" role="status"></p>
        </aside>
    </div>
</section>
