@extends('web-site.invitations.layout')

@section('title', 'إرسال دعوة')

@section('head')
    <link rel="stylesheet" href="{{ asset('css/invitations/creative-field-editor.css') }}?v={{ filemtime(public_path('css/invitations/creative-field-editor.css')) }}">
@endsection

@section('extra_styles')
    @include('web-site.invitations.partials.typography-fonts')
    #personalCreativeDialog { width: min(96vw, 70rem); max-width: none; max-height: 92dvh; padding: 0; overflow: hidden; }
    #personalCreativeDialog[open], #personalCreativeDialog > form { display: flex; flex-direction: column; min-height: 0; }
    #personalCreativeDialog .inv-dialog-content { overflow: auto; }
    #personalCreativeDialog :is(.inv-dialog-header, .inv-dialog-footer) { flex-shrink: 0; }
    #personalCreativeDialog .inv-dialog-footer button { flex: 0 0 auto; }
    #personalCreativeDialog .inv-dialog-footer [data-inv-close] { padding: .55rem .95rem; }
    .invitation-typed-text {
        font-family: 'Invitation Amiri', Amiri, serif;
        font-weight: 700;
    }
    .inv-tpl-card {
        position: relative;
        height: 8.5rem;
        border-radius: 1.15rem;
        overflow: hidden;
        border: 1.5px solid var(--inv-border);
        transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
    }
    .inv-tpl-card:hover {
        transform: translateY(-2px);
    }
    .inv-tpl-card.is-active {
        border: 2.5px solid var(--inv-primary);
        box-shadow: 0 10px 24px rgba(25, 132, 74, 0.22);
    }
    .inv-tpl-overlay {
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, rgba(10,36,24,0.08) 0%, rgba(10,36,24,0.34) 45%, rgba(9,31,21,0.88) 100%);
        padding: 0.6rem;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
    }
    .inv-type-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
    }
    .inv-type-pill {
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.5rem 0.875rem;
        border-radius: 999px;
        font-size: 0.75rem;
        line-height: 1rem;
        font-weight: 700;
        cursor: pointer;
    }
    .inv-type-pill:hover {
        opacity: 0.9;
    }
    .inv-type-pill:focus-visible {
        outline: 2px solid var(--inv-primary);
    }
    .inv-type-pill.is-active {
        border-color: var(--inv-primary);
        background: var(--inv-surface-soft);
        color: var(--inv-pill-text);
    }
    .inv-format-pill {
        display: inline-flex;
        align-items: center;
        padding: 0.22rem;
        border-radius: 9999px;
        background: var(--inv-toolbar-bg);
        gap: 0.15rem;
    }
    .inv-format-btn {
        width: 2rem;
        height: 1.7rem;
        border-radius: 9999px;
        color: #ffffff;
        font-size: 0.85rem;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background 0.15s ease;
    }
    .inv-format-btn.is-active,
    .inv-format-btn:hover {
        background: var(--inv-toolbar-active);
    }
@endsection

@section('content')
    @php
        $visualMeta = [
            'event_invitation' => ['img' => 'images/invitations/event-invitation.jpg', 'icon' => 'fa-calendar-days'],
            'wedding'          => ['img' => 'images/invitations/wedding.jpg',          'icon' => 'fa-ring'],
            'reminder'         => ['img' => 'images/invitations/reminder.jpg',         'icon' => 'fa-bell'],
            'greeting'         => ['img' => 'images/invitations/greeting.jpg',         'icon' => 'fa-wand-magic-sparkles'],
        ];
        $pillDots = [
            'announcement' => '#19844a',
            'general'      => '#3b82f6',
            'condolences'  => '#64748b',
            'urgent_alert' => '#ef4444',
        ];
        $visualTemplates = collect($templates)->filter(fn ($t) => isset($visualMeta[$t['key']]))->values();
        $secondaryTemplates = collect($templates)->reject(fn ($t) => isset($visualMeta[$t['key']]))->values();
    @endphp

    <form id="invitationForm" action="{{ route('invitations.send.submit') }}" method="POST" enctype="multipart/form-data"
        class="inv-send-form">
        @csrf

        <div class="space-y-5 inv-composer-panel">
            {{-- ١. نوع الدعوة --}}
            <section class="space-y-3">
                <div class="inv-section-heading">
                    <span class="inv-section-title"><span class="inv-dot"></span>نوع الدعوة</span>
                    <span class="text-xs inv-muted font-medium">اختر القالب المناسب</span>
                </div>

                <select id="template_select" class="sr-only" aria-label="نوع الدعوة">
                    <option value="">— رسالة مخصصة —</option>
                    @foreach($templates as $tpl)
                        <option value="{{ $tpl['key'] }}" @selected(old('template_key') === $tpl['key'])>{{ $tpl['name'] }}</option>
                    @endforeach
                </select>
                <input type="hidden" name="template_key" id="template_key" value="{{ old('template_key') }}">

                @if($visualTemplates->isNotEmpty())
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        @foreach($visualTemplates as $tpl)
                            @php $meta = $visualMeta[$tpl['key']]; @endphp
                            <button type="button" data-tpl-card="{{ $tpl['key'] }}"
                                class="inv-tpl-card text-center cursor-pointer {{ old('template_key') === $tpl['key'] ? 'is-active' : '' }}">
                                <img src="{{ asset($meta['img']) }}" alt="{{ $tpl['name'] }}" class="w-full h-full object-cover">
                                <span class="inv-tpl-overlay">
                                    <span class="flex items-center justify-between">
                                        <span class="w-7 h-7 rounded-xl flex items-center justify-center text-xs shadow-sm"
                                              data-tpl-icon
                                              style="background: rgba(255,255,255,0.92); color: #0f241c;">
                                            <i class="fas {{ $meta['icon'] }}" aria-hidden="true"></i>
                                        </span>
                                        <span class="w-5 h-5 rounded-full bg-white text-emerald-700 items-center justify-center text-[10px] shadow {{ old('template_key') === $tpl['key'] ? 'inline-flex' : 'hidden' }}"
                                              data-tpl-check>
                                            <i class="fas fa-check" aria-hidden="true"></i>
                                        </span>
                                    </span>
                                    <span class="text-white font-extrabold text-xs sm:text-sm leading-tight">{{ $tpl['name'] }}</span>
                                </span>
                            </button>
                        @endforeach
                    </div>
                @endif

                @if($secondaryTemplates->isNotEmpty())
                    <div class="inv-type-pills">
                        @foreach($secondaryTemplates as $tpl)
                            @php $dotColor = $pillDots[$tpl['key']] ?? '#19844a'; @endphp
                            <button type="button" data-tpl-card="{{ $tpl['key'] }}"
                                aria-pressed="{{ old('template_key') === $tpl['key'] ? 'true' : 'false' }}"
                                class="inv-type-pill inv-card {{ old('template_key') === $tpl['key'] ? 'is-active' : '' }}">
                                <span aria-hidden="true" class="w-2 h-2 rounded-full shrink-0" style="background: {{ $dotColor }}"></span>
                                <span>{{ $tpl['name'] }}</span>
                            </button>
                        @endforeach
                    </div>
                @endif
            </section>

            {{-- ٢. تفاصيل الدعوة --}}
            <section class="inv-card rounded-3xl p-5 sm:p-6 relative overflow-hidden">
                <div class="absolute top-0 inset-x-8 h-1 rounded-b-full" style="background: var(--inv-primary-dark);"></div>

                <div class="inv-section-heading mt-1">
                    <span class="inv-section-title"><span class="inv-dot"></span>تفاصيل الدعوة</span>
                </div>

                <div class="space-y-4">
                    <div>
                        <input type="text" name="title" id="title" value="{{ old('title') }}"
                            aria-label="عنوان الدعوة" placeholder="عنوان الدعوة"
                            class="invitation-typed-text inv-input w-full px-4 py-3 text-sm sm:text-base">
                    </div>

                    <div>
                        <div class="flex justify-end mb-1.5">
                            <div class="inv-format-pill" dir="ltr" role="group" aria-label="تنسيق النص">
                                <button type="button" data-format-mark="*" class="inv-format-btn is-active" title="عريض">B</button>
                                <button type="button" data-format-mark="_" class="inv-format-btn italic" title="مائل">I</button>
                                <button type="button" data-format-mark="~" class="inv-format-btn line-through" title="يتوسطه خط">S</button>
                            </div>
                        </div>
                        <textarea name="body" id="body" rows="6" aria-label="نص الرسالة" placeholder="اكتب نص الدعوة (اختياري عند اختيار صورة)"
                            class="invitation-typed-text inv-input w-full px-4 py-3 text-sm sm:text-base">{{ old('body') }}</textarea>
                    </div>
                </div>
            </section>

            {{-- ٣. تفاصيل القالب --}}
            <fieldset id="templateVarSection" class="space-y-3" hidden>
                <div class="inv-section-heading mb-1">
                    <legend class="inv-section-title"><span class="inv-dot"></span>تفاصيل القالب</legend>
                    <span id="templateVarBadge" class="inv-pill">
                        <i class="fas fa-sync-alt text-[11px]" aria-hidden="true"></i>
                        <span>متغيرات القالب</span>
                    </span>
                </div>
                <div id="templateVars" class="grid grid-cols-1 gap-3 sm:grid-cols-2"></div>
            </fieldset>

            {{-- ٤. الصورة والتصميم --}}
            <section class="inv-card rounded-3xl p-5 sm:p-6 space-y-4">
                <div class="inv-section-heading mb-1">
                    <span class="inv-section-title"><span class="inv-dot"></span>الصورة والتصميم</span>
                </div>

                <input type="hidden" name="creative_id" id="creative_id" value="{{ old('creative_id') }}">
                <span id="preparedArtworkPreview" data-template-id="{{ old('creative_id') }}"
                    data-text-styles="{{ json_encode(old('creative_text_styles', [])) }}" hidden></span>
                <input type="hidden" name="creative_edit_source" id="creativeArtworkSource"
                    value="{{ is_string(old('creative_edit_source')) ? old('creative_edit_source') : '' }}">
                <input type="hidden" name="background_id" id="background_id" value="">

                <button type="button" id="creativeOpen" aria-haspopup="dialog" aria-controls="creativeDialog" style="display:none"
                    class="inv-design-entry cursor-pointer">
                    <span class="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                        <i class="fas fa-palette text-lg text-white" aria-hidden="true"></i>
                    </span>
                    <span class="flex-1">
                        <span class="block font-extrabold text-sm">قوالب الصور</span>
                        <span id="creativeSelectionLabel" class="block text-xs mt-0.5">اختر قالبًا للدعوة</span>
                    </span>
                    <i class="fas fa-chevron-left text-sm" aria-hidden="true"></i>
                </button>

                <div class="flex flex-wrap items-center gap-3">
                    <button type="button" id="preparedArtworkOpen" aria-haspopup="dialog" aria-controls="preparedArtworkDialog"
                        class="inv-pill px-4 py-2 text-xs cursor-pointer" hidden>
                        <i class="fas fa-pen ml-1" aria-hidden="true"></i> تعديل القالب
                    </button>
                    <button type="button" id="creativeClear" class="text-xs font-bold underline inv-muted cursor-pointer" hidden>إزالة قالب الصورة</button>
                </div>

                <dialog id="creativeDialog" aria-labelledby="creativeDialogTitle" dir="rtl"
                    class="inv-dialog inv-gallery">
                    <header class="inv-dialog-header">
                        <h3 id="creativeDialogTitle" class="font-extrabold text-xl" style="color: var(--inv-text)">قوالب الصور</h3>
                        <button type="button" id="creativeClose" aria-label="إغلاق قوالب الصور"
                            class="px-3.5 py-2 rounded-xl inv-inset text-xs font-bold cursor-pointer">إغلاق</button>
                    </header>
                    <div class="inv-gallery-body">
                    <p id="creativeLibraryLabel" class="text-sm inv-muted mb-4"></p>
                    <div id="creativeLoading" class="inv-gallery-grid" role="status" aria-label="جارٍ تحميل قوالب الصور" hidden>
                        @for ($i = 0; $i < 8; $i++)<div class="inv-skeleton inv-gallery-loading" aria-hidden="true"></div>@endfor
                    </div>
                    <div id="creativeGrid" class="inv-gallery-grid">
                        @foreach($creatives as $creative)
                            <div class="creative-card rounded-2xl inv-inset p-2" data-gallery-card hidden>
                                <button type="button" class="creative-pick w-full rounded-xl border-2 border-transparent p-1 cursor-pointer"
                                    data-id="{{ $creative->id }}" data-type="{{ $creative->invitation_type }}"
                                    data-prepared-artwork="{{ $creative->hasPreparedArtwork() || $creative->designMode() === \App\Models\CreativeTemplate::MODE_SVG ? 'true' : 'false' }}"
                                    data-artwork-revision="{{ $creative->artworkRevision() }}"
                                    data-editable-image="{{ $creative->editableImageUrl() }}"
                                    @if ($creative->designMode() !== \App\Models\CreativeTemplate::MODE_SVG && $creative->editorImagePath() && ! filter_var($creative->editorImagePath(), FILTER_VALIDATE_URL))
                                        data-personal-editor="{{ route('invitations.creatives.editor', $creative->id, absolute: false) }}"
                                    @endif
                                    @if ($creative->designMode() === \App\Models\CreativeTemplate::MODE_SVG)
                                        data-svg-source="{{ route('invitations.creatives.svg-source', $creative->id, absolute: false) }}"
                                    @endif
                                    data-variables="{{ json_encode($creative->variableKeys()) }}" data-editable-fields="{{ json_encode($creative->editableTextFields(), JSON_UNESCAPED_UNICODE) }}"
                                    data-name="{{ $creative->name }}"
                                    data-url="{{ $creative->designMode() === \App\Models\CreativeTemplate::MODE_WEB_ARTWORK && $creative->hasPreparedArtwork()
                                        ? route('invitations.creatives.preview-image', $creative->id, absolute: false)
                                        : (filter_var($creative->image_path, FILTER_VALIDATE_URL) ? $creative->image_url : ($creative->image_path ? asset('storage/'.$creative->image_path) : '')) }}"
                                    aria-pressed="false">
                                    <img data-gallery-image="{{ route('invitations.creatives.preview-image', $creative->id, absolute: false) }}" alt="" class="w-full h-36 object-contain rounded-lg">
                                    <span class="block mt-1 text-xs font-bold" style="color: var(--inv-text)">{{ $creative->name }}</span>
                                </button>
                                <button type="button" data-gallery-zoom aria-label="معاينة {{ $creative->name }}"><i class="fas fa-expand-alt" aria-hidden="true"></i></button>
                            </div>
                        @endforeach
                    </div>
                    <p id="creativeEmpty" class="inv-gallery-empty" role="status"></p>
                    </div>
                    <footer class="inv-dialog-footer">
                        <button type="button" id="creativeConfirm" disabled class="inv-btn-primary px-5 py-2.5 text-sm cursor-pointer">تأكيد الاختيار</button>
                        <button type="button" data-inv-close class="inv-btn-outline px-4">إلغاء</button>
                    </footer>
                </dialog>

                <dialog id="preparedArtworkDialog" aria-labelledby="preparedArtworkTitle" dir="rtl"
                    data-preview-url="{{ route('invitations.preview-artwork', absolute: false) }}"
                    data-svg-fonts="{{ asset('fonts') }}"
                    class="inv-dialog inv-sheet p-5 shadow-2xl">
                    <div class="flex items-center justify-between gap-3 mb-3">
                        <h3 id="preparedArtworkTitle" class="font-extrabold text-xl" style="color: var(--inv-text)">تعديل كتابة القالب</h3>
                        <button type="button" id="preparedArtworkCancel" class="rounded-xl inv-inset px-3.5 py-2 text-xs font-bold cursor-pointer">إلغاء</button>
                    </div>
                    <p class="text-sm inv-muted mb-3">اضغط على النص في الصورة أو اختر الحقل أدناه.</p>
                    <div class="text-center">
                        <div dir="ltr" style="display:inline-block;position:relative;max-width:100%;line-height:0">
                            <img id="preparedArtworkOriginal" alt="صورة القالب" style="display:block;max-width:100%;max-height:48vh;width:auto;height:auto">
                            <img id="preparedArtworkLive" alt="معاينة الكتابة المعدّلة" hidden
                                style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">
                            <div id="preparedArtworkDraft" aria-hidden="true"></div>
                            <div id="preparedArtworkTargets"></div>
                        </div>
                    </div>
                    <div id="preparedArtworkFields" class="grid gap-3 mt-3"></div>
                    <p id="preparedArtworkStatus" class="text-sm mt-2 inv-text-primary font-bold" role="status"></p>
                    <button type="button" id="preparedArtworkRetry" class="text-sm underline inv-text-primary cursor-pointer" hidden>إعادة المعاينة</button>
                    <button type="button" id="preparedArtworkApply"
                        class="inv-btn-primary mt-4 px-5 py-2.5 text-sm cursor-pointer">تطبيق التعديلات</button>
                </dialog>

                <div class="inv-attachment">
                    <input type="file" id="media" name="media" accept="image/*,video/*,audio/*" class="sr-only" aria-label="اختيار مرفق من جهازك">
                    <input type="hidden" name="media_type" id="media_type" value="">
                    <label for="media" class="inv-attachment-label"><i class="fas fa-cloud-upload-alt" aria-hidden="true"></i><span><strong class="block text-sm">صورة مع الرسالة</strong><span class="block text-xs inv-muted mt-1">اختر مرفقًا من جهازك · صورة أو فيديو أو صوت</span></span></label>
                    <div id="mediaSelection" class="inv-attachment-selection" hidden>
                        <i id="mediaSelectionIcon" class="fas fa-image" aria-hidden="true"></i>
                        <div class="min-w-0 flex-1" role="status">
                            <p id="mediaFileName" class="text-sm font-bold break-words"></p>
                            <p id="mediaFileSize" class="text-xs inv-muted mt-1"></p>
                        </div>
                        <button type="button" id="mediaRemove" class="inv-dialog-close" aria-label="إزالة المرفق"><i class="fas fa-times" aria-hidden="true"></i></button>
                    </div>
                    <div id="mediaImageFrame" class="inv-attachment-preview" hidden>
                        <img id="mediaImage" alt="معاينة المرفق المختار" data-zoomable tabindex="0">
                    </div>
                </div>
            </section>

            {{-- ٥. قنوات الإرسال --}}
            <section class="inv-card rounded-3xl p-5 sm:p-6">
                <div class="inv-section-heading">
                    <span class="inv-section-title"><span class="inv-dot"></span>قنوات الإرسال</span>
                </div>
                <div class="inv-choice-grid">
                    <label class="inv-channel">
                        <input type="checkbox" name="channels[]" value="whatsapp" @checked(in_array('whatsapp', (array) old('channels', ['whatsapp']), true)) class="w-5 h-5 accent-emerald-600">
                        <i class="fab fa-whatsapp text-2xl text-emerald-500" aria-hidden="true"></i>
                        <span class="font-extrabold text-sm" style="color: var(--inv-text)">واتساب</span>
                        <span class="text-xs inv-muted">رسالة على واتساب</span>
                    </label>
                    <label class="inv-channel">
                        <input type="checkbox" name="channels[]" value="push" @checked(in_array('push', (array) old('channels', ['whatsapp']), true)) class="w-5 h-5 accent-blue-600">
                        <i class="fas fa-bell text-2xl text-blue-500" aria-hidden="true"></i>
                        <div class="text-center">
                            <span class="font-extrabold text-sm block" style="color: var(--inv-text)">إشعار التطبيق</span>
                            <span id="pushChannelHint" class="text-[11px] inv-muted block"></span>
                            <span class="text-xs inv-muted">داخل التطبيق</span>
                        </div>
                    </label>
                </div>
            </section>

            {{-- ٦. المستلمون --}}
            <section class="inv-card rounded-3xl p-5 sm:p-6">
                <div class="inv-section-heading">
                    <span class="inv-section-title"><span class="inv-dot"></span>المستلمون</span>
                </div>
                <div class="inv-recipient-tabs">
                    <label>
                        <input type="radio" name="recipient_type" value="persons" @checked(old('recipient_type', 'persons') === 'persons') class="accent-emerald-600">
                        <i class="fas fa-user" aria-hidden="true"></i><span>أشخاص</span>
                    </label>
                    <label>
                        <input type="radio" name="recipient_type" value="group" @checked(old('recipient_type', 'persons') === 'group') class="accent-emerald-600">
                        <i class="fas fa-users" aria-hidden="true"></i><span>مجموعة</span>
                    </label>
                    <label>
                        <input type="radio" name="recipient_type" value="external" @checked(old('recipient_type', 'persons') === 'external') class="accent-emerald-600">
                        <i class="fas fa-globe" aria-hidden="true"></i><span>خارج العائلة</span>
                    </label>
                </div>

                <div id="wrapperGroup">
                    <select name="group_id" class="inv-input w-full px-4 py-3 text-sm font-medium">
                        <option value="">— اختر مجموعة —</option>
                        @foreach($groups as $g)
                            <option value="{{ $g->id }}" @disabled($g->persons_count === 0) @selected($g->persons_count > 0 && (string) old('group_id') === (string) $g->id)>{{ $g->name }} ({{ $g->persons_count }} شخص)</option>
                        @endforeach
                    </select>
                    @if($groups->isEmpty())
                        <p class="text-sm inv-muted mt-2">لا توجد مجموعات. <a href="{{ route('invitations.groups.create') }}" class="inv-text-primary font-bold">أنشئ مجموعة</a></p>
                    @endif
                </div>

                <div id="wrapperPersons" class="hidden">
                    @include('web-site.invitations.partials.tree-picker', ['pickerId' => 'sendPicker', 'inputName' => 'person_ids[]', 'excludedPersonId' => $person->id])
                </div>

                <div id="wrapperExternal" class="hidden">
                    <div class="p-4 inv-inset rounded-2xl space-y-3" style="border-color: var(--inv-border-strong);">
                        <div class="flex items-center gap-2.5">
                            <span class="w-9 h-9 rounded-xl inv-btn-primary flex items-center justify-center text-sm shrink-0">
                                <i class="fab fa-whatsapp text-white" aria-hidden="true"></i>
                            </span>
                            <div>
                                <h3 class="font-bold text-sm" style="color: var(--inv-text)">دعوة ضيف من خارج العائلة عبر واتساب</h3>
                                <p class="text-xs inv-muted m-0">أدخل اسم الضيف ورقم الواتساب لإرسال الدعوة باسمه الشخصي مباشرة.</p>
                            </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                            <div>
                                <input type="text" name="external_name" id="external_name" value="{{ old('external_name') }}" class="inv-input w-full px-4 py-2.5 text-sm" aria-label="اسم الضيف / المدعو" aria-required="true" placeholder="اسم الضيف / المدعو">
                            </div>
                            <div>
                                <div class="flex items-center gap-2" dir="ltr">
                                    <select name="external_country_code" id="external_country_code" class="inv-input px-3 py-2.5 text-xs font-mono">
                                        <option value="+966" {{ old('external_country_code', '+966') === '+966' ? 'selected' : '' }}>🇸🇦 +966 (السعودية)</option>
                                        <option value="+971" {{ old('external_country_code') === '+971' ? 'selected' : '' }}>🇦🇪 +971 (الإمارات)</option>
                                        <option value="+965" {{ old('external_country_code') === '+965' ? 'selected' : '' }}>🇰🇼 +965 (الكويت)</option>
                                        <option value="+974" {{ old('external_country_code') === '+974' ? 'selected' : '' }}>🇶🇦 +974 (قطر)</option>
                                        <option value="+973" {{ old('external_country_code') === '+973' ? 'selected' : '' }}>🇧🇭 +973 (البحرين)</option>
                                        <option value="+968" {{ old('external_country_code') === '+968' ? 'selected' : '' }}>🇴🇲 +968 (عُمان)</option>
                                        <option value="+20" {{ old('external_country_code') === '+20' ? 'selected' : '' }}>🇪🇬 +20 (مصر)</option>
                                        <option value="+962" {{ old('external_country_code') === '+962' ? 'selected' : '' }}>🇯🇴 +962 (الأردن)</option>
                                        <option value="+964" {{ old('external_country_code') === '+964' ? 'selected' : '' }}>🇮🇶 +964 (العراق)</option>
                                        <option value="+963" {{ old('external_country_code') === '+963' ? 'selected' : '' }}>🇸🇾 +963 (سوريا)</option>
                                        <option value="+961" {{ old('external_country_code') === '+961' ? 'selected' : '' }}>🇱🇧 +961 (لبنان)</option>
                                        <option value="+967" {{ old('external_country_code') === '+967' ? 'selected' : '' }}>🇾🇪 +967 (اليمن)</option>
                                        <option value="+212" {{ old('external_country_code') === '+212' ? 'selected' : '' }}>🇲🇦 +212 (المغرب)</option>
                                        <option value="+213" {{ old('external_country_code') === '+213' ? 'selected' : '' }}>🇩🇿 +213 (الجزائر)</option>
                                        <option value="+216" {{ old('external_country_code') === '+216' ? 'selected' : '' }}>🇹🇳 +216 (تونس)</option>
                                        <option value="+249" {{ old('external_country_code') === '+249' ? 'selected' : '' }}>🇸🇩 +249 (السودان)</option>
                                        <option value="+90" {{ old('external_country_code') === '+90' ? 'selected' : '' }}>🇹🇷 +90 (تركيا)</option>
                                        <option value="+44" {{ old('external_country_code') === '+44' ? 'selected' : '' }}>🇬🇧 +44 (بريطانيا)</option>
                                        <option value="+1" {{ old('external_country_code') === '+1' ? 'selected' : '' }}>🇺🇸 +1 (أمريكا/كندا)</option>
                                    </select>
                                    <input type="text" name="external_phone" id="external_phone" value="{{ old('external_phone') }}" class="inv-input flex-1 px-4 py-2.5 text-sm font-mono text-left" aria-label="رقم الواتساب" aria-required="true" inputmode="tel" placeholder="رقم الواتساب">
                                </div>
                            </div>
                        </div>

                        <div class="inv-pill mt-1">
                            <i class="fas fa-circle-check" aria-hidden="true"></i>
                            <span>سيتم استبدال {name} باسم الضيف عند إرسال الدعوة عبر واتساب.</span>
                        </div>
                    </div>
                </div>

                <div id="deceasedWrapper">
                    <label class="mt-4 flex items-center justify-between pt-4 border-t cursor-pointer" style="border-color: var(--inv-border);">
                        <span class="text-sm font-bold" style="color: var(--inv-text)">استبعاد المتوفين</span>
                        <input type="checkbox" name="exclude_deceased" checked class="w-5 h-5 accent-emerald-600">
                    </label>
                </div>
            </section>

            <div class="grid grid-cols-2 gap-3">
                <button type="button" id="previewInvitation" aria-haspopup="dialog" aria-controls="invitationPreviewDialog"
                    class="inv-btn-outline py-3.5 px-4 text-sm sm:text-base cursor-pointer disabled:opacity-50">
                    <i class="fas fa-eye ml-1.5" aria-hidden="true"></i> معاينة
                </button>
                <button type="submit" class="inv-btn-primary py-3.5 px-4 text-sm sm:text-base cursor-pointer">
                    <i class="fas fa-paper-plane ml-1.5" aria-hidden="true"></i> إرسال الدعوة
                </button>
            </div>
            <p id="invitationPreviewStatus" role="status" class="text-sm font-bold" style="color: var(--inv-danger-text)"></p>
        </div>

    </form>

    <dialog id="personalCreativeDialog" aria-labelledby="personalCreativeTitle" dir="rtl" class="inv-dialog inv-creative-page">
        <header class="inv-dialog-header">
            <h2 id="personalCreativeTitle">تعديل القالب لهذه الدعوة</h2>
            <button type="button" data-inv-close class="inv-dialog-close" aria-label="إغلاق المحرّر"><i class="fas fa-times" aria-hidden="true"></i></button>
        </header>
        <form id="creativeSubmission" method="POST" data-edit-design data-personal-editor>
            @csrf
            <input type="hidden" name="revision">
            <div class="inv-dialog-content">
                @include('web-site.invitations.partials.creative-field-editor', ['editingSavedDesign' => true])
            </div>
            <footer class="inv-dialog-footer creative-editor-footer">
                <p id="submissionStatus" class="creative-editor-status" role="status"></p>
                <button type="button" data-inv-close class="inv-btn-outline">إلغاء</button>
                <button type="submit" id="submissionSend" class="creative-editor-button creative-editor-primary" disabled>تطبيق التعديلات</button>
            </footer>
        </form>
    </dialog>

    <dialog id="invitationPreviewDialog" aria-labelledby="invitationPreviewTitle" dir="rtl"
        class="inv-dialog inv-sheet">
        <header class="inv-dialog-header">
            <h2 id="invitationPreviewTitle"><i class="fas fa-eye inv-text-primary ml-2" aria-hidden="true"></i>معاينة الرسالة</h2>
            <button type="button" data-inv-close class="inv-dialog-close" aria-label="إغلاق المعاينة"><i class="fas fa-times" aria-hidden="true"></i></button>
        </header>
        <div class="inv-dialog-content">
        <div id="invitationPreviewLoading" class="inv-loading-card" role="status" aria-label="جارٍ تجهيز معاينة الرسالة" hidden>
            <div class="inv-skeleton" style="width:70%;height:1.4rem"></div>
            <div class="inv-skeleton"></div><div class="inv-skeleton" style="width:90%"></div><div class="inv-skeleton" style="width:55%"></div>
        </div>
        <div id="invitationPreviewImageLoading" class="inv-skeleton mb-3" style="height:220px" role="status" aria-label="جارٍ تحميل صورة الدعوة" hidden></div>
        <img id="invitationPreviewArtwork" data-zoomable tabindex="0" class="mx-auto max-h-[50vh] max-w-full rounded-2xl object-contain" alt="صورة معاينة الدعوة" hidden>
        <p id="invitationPreviewImageError" role="status" class="text-sm font-bold" style="color: var(--inv-danger-text)" hidden>تعذّر تحميل صورة المعاينة.</p>
        <p id="invitationPreviewText" class="invitation-typed-text inv-preview-message"></p>
        </div>
        <form method="dialog" class="inv-dialog-footer"><button class="inv-btn-primary">إغلاق</button></form>
    </dialog>

@endsection

@section('scripts')
    @include('web-site.invitations.partials.tree-picker-script')
    <script src="{{ asset('js/invitations/editable-svg.js') }}?v={{ filemtime(public_path('js/invitations/editable-svg.js')) }}" defer></script>
    <script src="{{ asset('js/invitations/prepared-artwork.js') }}?v={{ filemtime(public_path('js/invitations/prepared-artwork.js')) }}" defer></script>
    <script src="{{ asset('js/invitations/creative-field-editor.js') }}?v={{ filemtime(public_path('js/invitations/creative-field-editor.js')) }}" defer></script>
    <script src="{{ asset('js/invitations/personal-creative.js') }}?v={{ filemtime(public_path('js/invitations/personal-creative.js')) }}" defer></script>
    <script>
        const templates = @json($templates);
        const invitationForm = document.getElementById('invitationForm');
        const creativeInput = document.getElementById('creative_id');
        const preparedArtworkPreview = document.getElementById('preparedArtworkPreview');
        const backgroundInput = document.getElementById('background_id');
        const attachment = document.getElementById('media');
        let attachmentUrl = null;
        const creativeDialog = document.getElementById('creativeDialog');
        const creativeCards = Array.from(creativeDialog.querySelectorAll('.creative-pick'));
        const creativeOpen = document.getElementById('creativeOpen');
        const creativeConfirm = document.getElementById('creativeConfirm');
        const templateSelect = document.getElementById('template_select');
        const tplCards = Array.from(document.querySelectorAll('[data-tpl-card]'));
        let pendingCreative = null;
        let renderedCreativeId = null;

        function syncTemplateVisualCards() {
            const key = templateSelect.value;
            tplCards.forEach((btn) => {
                const active = btn.dataset.tplCard === key;
                if (btn.classList.contains('inv-tpl-card')) {
                    btn.classList.toggle('is-active', active);
                    btn.querySelector('[data-tpl-check]')?.classList.toggle('hidden', !active);
                    btn.querySelector('[data-tpl-check]')?.classList.toggle('inline-flex', active);
                    const iconBox = btn.querySelector('[data-tpl-icon]');
                    if (iconBox) {
                        iconBox.style.background = active ? 'var(--inv-primary)' : 'rgba(255,255,255,0.92)';
                        iconBox.style.color = active ? '#ffffff' : '#0f241c';
                    }
                } else {
                    btn.classList.toggle('is-active', active);
                    btn.setAttribute('aria-pressed', String(active));
                }
            });
            const badge = document.getElementById('templateVarBadge');
            const activeTpl = templates.find((t) => t.key === key);
            if (badge) {
                const span = badge.querySelector('span');
                if (span) span.textContent = 'متغيرات: ' + (activeTpl ? activeTpl.name : 'مخصص');
            }
        }

        tplCards.forEach((btn) => {
            btn.addEventListener('click', () => {
                const next = templateSelect.value === btn.dataset.tplCard ? '' : btn.dataset.tplCard;
                templateSelect.value = next;
                templateSelect.dispatchEvent(new Event('change'));
            });
        });

        // أزرار تنسيق النص (B / I / S) وإدراج المتغيرات
        const bodyEl = document.getElementById('body');
        document.querySelectorAll('[data-format-mark]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const mark = btn.dataset.formatMark;
                document.querySelectorAll('[data-format-mark]').forEach((b) => b.classList.toggle('is-active', b === btn));
                const start = bodyEl.selectionStart ?? bodyEl.value.length;
                const end = bodyEl.selectionEnd ?? bodyEl.value.length;
                const before = bodyEl.value.slice(0, start);
                const mid = bodyEl.value.slice(start, end);
                const after = bodyEl.value.slice(end);
                bodyEl.value = mid ? `${before}${mark}${mid}${mark}${after}` : `${before}${mark}${mark}${after}`;
                const cursor = mid ? end + mark.length * 2 : start + mark.length;
                bodyEl.focus();
                bodyEl.setSelectionRange(cursor, cursor);
                bodyEl.dispatchEvent(new Event('input'));
            });
        });

        document.querySelectorAll('[data-insert-token]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const token = btn.dataset.insertToken;
                if (bodyEl.value.includes(token)) return;
                const start = bodyEl.selectionStart ?? bodyEl.value.length;
                const end = bodyEl.selectionEnd ?? bodyEl.value.length;
                const before = bodyEl.value.slice(0, start);
                const after = bodyEl.value.slice(end);
                const spacer = before && !before.endsWith(' ') && !before.endsWith('\n') ? ' ' : '';
                bodyEl.value = `${before}${spacer}${token}${after}`;
                bodyEl.focus();
                bodyEl.dispatchEvent(new Event('input'));
            });
        });

        creativeOpen.addEventListener('click', function () {
            pendingCreative = getSelectedCreative();
            creativeDialog.showModal();
            refreshGallery();
        });
        document.getElementById('creativeClose').addEventListener('click', function () {
            creativeDialog.close();
        });

        function getSelectedCreative() {
            return creativeCards.find((button) => button.dataset.id === creativeInput.value);
        }

        let galleryRequest = 0;
        async function refreshGallery() {
            const requestId = ++galleryRequest;
            const type = templateSelect.value;
            let count = 0;
            const pendingImages = [];
            creativeCards.forEach((button) => {
                const visible = button.dataset.type === type;
                button.closest('[data-gallery-card]').hidden = !visible;
                if (visible) {
                    count++;
                    const image = button.querySelector('[data-gallery-image]');
                    if (!image.complete || !image.getAttribute('src')) pendingImages.push(new Promise((resolve) => {
                        image.addEventListener('load', resolve, { once: true });
                        image.addEventListener('error', resolve, { once: true });
                    }));
                    if (!image.getAttribute('src')) image.src = image.dataset.galleryImage;
                }
                button.classList.toggle('ring-2', button === pendingCreative);
                button.setAttribute('aria-pressed', String(button === pendingCreative));
            });
            document.getElementById('creativeEmpty').textContent = !count ? 'لا توجد قوالب معتمدة لهذا النوع من الدعوات.' : '';
            document.getElementById('creativeLibraryLabel').textContent = templates.find((item) => item.key === type)?.name || '';
            creativeConfirm.disabled = !pendingCreative;
            document.getElementById('creativeLoading').hidden = pendingImages.length === 0;
            document.getElementById('creativeGrid').hidden = pendingImages.length > 0;
            await Promise.all(pendingImages);
            if (requestId !== galleryRequest) return;
            document.getElementById('creativeLoading').hidden = true;
            document.getElementById('creativeGrid').hidden = false;
        }

        function selectedArtworkUrl() {
            const background = Array.from(document.querySelectorAll('.bg-pick')).find((button) => button.dataset.bgId === backgroundInput.value);
            const edited = preparedArtworkPreview.dataset.templateId === creativeInput.value ? preparedArtworkPreview.dataset.previewImage : null;
            return attachmentUrl || edited || getSelectedCreative()?.dataset.url || background?.dataset.bgUrl;
        }

        function refreshImages() {
            const type = templateSelect.value;
            creativeOpen.style.display = type ? '' : 'none';
            document.getElementById('creativeClear').hidden = !creativeInput.value && !backgroundInput.value;
            const creative = getSelectedCreative();
            document.querySelectorAll('.bg-pick').forEach(function (button) {
                button.setAttribute('aria-pressed', String(backgroundInput?.value === button.dataset.bgId));
                button.classList.toggle('ring-2', backgroundInput?.value === button.dataset.bgId);
                button.classList.toggle('ring-emerald-500', backgroundInput?.value === button.dataset.bgId);
            });
            const background = Array.from(document.querySelectorAll('.bg-pick')).find((button) => button.dataset.bgId === backgroundInput.value);
            document.getElementById('creativeSelectionLabel').textContent = creative || background
                ? 'القالب المختار: ' + (creative || background).dataset.name
                : 'اختر قالبًا للدعوة';
            creativeInput.dispatchEvent(new Event('change'));
        }
        preparedArtworkPreview.addEventListener('change', refreshImages);
        function clearAttachment() {
            attachment.value = '';
            if (attachmentUrl) URL.revokeObjectURL(attachmentUrl);
            attachmentUrl = null;
            document.getElementById('media_type').value = '';
            syncAttachmentDisplay();
        }
        function syncAttachmentDisplay() {
            const file = attachment.files[0];
            document.getElementById('mediaSelection').hidden = !file;
            document.getElementById('mediaFileName').textContent = file?.name || '';
            document.getElementById('mediaFileSize').textContent = file
                ? new Intl.NumberFormat('ar', { maximumFractionDigits: 1 }).format(file.size / (file.size >= 1048576 ? 1048576 : 1024)) + (file.size >= 1048576 ? ' ميغابايت' : ' كيلوبايت')
                : '';
            document.getElementById('mediaSelectionIcon').className = 'fas ' + ({ image: 'fa-image', video: 'fa-video', audio: 'fa-music' }[file?.type.split('/')[0]] || 'fa-file');
            document.getElementById('mediaImageFrame').hidden = !attachmentUrl;
            const image = document.getElementById('mediaImage');
            if (attachmentUrl) image.src = attachmentUrl;
            else image.removeAttribute('src');
        }
        document.getElementById('mediaRemove').addEventListener('click', () => {
            clearAttachment();
            refreshImages();
        });
        creativeCards.forEach((button) => {
            button.addEventListener('click', () => {
                pendingCreative = button;
                refreshGallery();
            });
            button.closest('[data-gallery-card]').querySelector('[data-gallery-zoom]').addEventListener('click', () => {
                const url = button.querySelector('[data-gallery-image]').dataset.galleryImage;
                window.InvitationUI.openImage(url, button.dataset.name);
            });
        });
        creativeConfirm.addEventListener('click', () => {
            if (!pendingCreative) return;
            creativeInput.value = pendingCreative.dataset.id;
            backgroundInput.value = '';
            clearAttachment();
            renderTemplateVars(bodyEl.value);
            refreshImages();
            creativeDialog.close();
            if (pendingCreative.dataset.preparedArtwork !== 'true' && JSON.parse(pendingCreative.dataset.editableFields).length) {
                document.getElementById('inv-var-creative_text_1')?.focus();
            }
        });

        const previewButton = document.getElementById('previewInvitation');
        const previewStatus = document.getElementById('invitationPreviewStatus');
        const previewDialog = document.getElementById('invitationPreviewDialog');
        const dialogImage = document.getElementById('invitationPreviewArtwork');
        const imageError = document.getElementById('invitationPreviewImageError');
        const previewLoading = document.getElementById('invitationPreviewLoading');
        const imageLoading = document.getElementById('invitationPreviewImageLoading');
        const previewText = document.getElementById('invitationPreviewText');
        let previewRequest = 0;
        previewDialog.addEventListener('close', () => { previewRequest++; previewButton.disabled = false; });
        dialogImage.addEventListener('load', () => { imageLoading.hidden = true; dialogImage.hidden = false; });
        dialogImage.addEventListener('error', () => {
            dialogImage.hidden = true;
            imageLoading.hidden = true;
            imageError.hidden = false;
        });
        previewButton.addEventListener('click', async function () {
            const requestId = ++previewRequest;
            const data = new FormData();
            for (const [name, value] of new FormData(invitationForm)) {
                if (name.startsWith('template_vars[') || name.startsWith('creative_text_styles[') || name.startsWith('image_overlays[')
                    || ['_token', 'title', 'body', 'template_key', 'creative_id', 'creative_edit_source', 'svg_card', 'background_id', 'recipient_type',
                        'personal_fields', 'personal_revision'].includes(name)) {
                    data.append(name, value);
                }
                if (name === 'person_ids[]' && !data.has('person_id')) data.set('person_id', value);
            }
            const recipientType = data.get('recipient_type');
            if (recipientType !== 'persons') data.delete('person_id');
            if (recipientType === 'group') data.set('group_id', invitationForm.elements.group_id.value);
            if (recipientType === 'external') data.set('external_name', invitationForm.elements.external_name.value);
            const fallback = selectedArtworkUrl();
            previewButton.disabled = true;
            previewStatus.textContent = '';
            previewLoading.hidden = false;
            previewText.hidden = true;
            dialogImage.hidden = true;
            dialogImage.removeAttribute('src');
            imageLoading.hidden = true;
            imageError.hidden = true;
            previewDialog.showModal();
            try {
                const response = await fetch(@json(route('invitations.preview-message', absolute: false)), { method: 'POST', headers: { Accept: 'application/json' }, body: data });
                const result = await response.json();
                if (requestId !== previewRequest) return;
                if (!response.ok) throw new Error(result.message || 'تعذّر تجهيز المعاينة.');
                const artwork = result.web_card_image_url || fallback;
                if (!artwork && !result.preview) {
                    previewStatus.textContent = 'أضف نص الدعوة أو اختر صورة للمعاينة.';
                    previewDialog.close();
                    return;
                }
                imageError.hidden = true;
                imageLoading.hidden = !artwork;
                if (artwork) dialogImage.src = artwork;
                else dialogImage.removeAttribute('src');
                previewText.textContent = result.preview || '';
                previewText.hidden = !result.preview;
                previewLoading.hidden = true;
                previewStatus.textContent = '';
            } catch (error) {
                if (requestId !== previewRequest) return;
                previewDialog.close();
                previewStatus.textContent = error.message || 'تعذّر تجهيز المعاينة.';
            } finally {
                if (requestId === previewRequest) previewButton.disabled = false;
            }
        });
        document.querySelectorAll('.bg-pick').forEach(function (button) {
            button.addEventListener('click', function () {
                backgroundInput.value = button.dataset.bgId;
                creativeInput.value = '';
                clearAttachment();
                renderTemplateVars(bodyEl.value);
                refreshImages();
                creativeDialog.close();
            });
        });
        document.getElementById('creativeClear').addEventListener('click', function () {
            creativeInput.value = '';
            backgroundInput.value = '';
            renderTemplateVars(bodyEl.value);
            refreshImages();
        });
        attachment.addEventListener('change', function () {
            if (attachmentUrl) URL.revokeObjectURL(attachmentUrl);
            const file = attachment.files[0];
            attachmentUrl = file?.type.startsWith('image/') ? URL.createObjectURL(file) : null;
            document.getElementById('media_type').value = { image: 'image', video: 'video', audio: 'voice' }[file?.type.split('/')[0]] || '';
            syncAttachmentDisplay();
            creativeInput.value = '';
            if (backgroundInput) backgroundInput.value = '';
            renderTemplateVars(bodyEl.value);
            refreshImages();
        });

        function syncRecipientType() {
            const type = invitationForm.elements.recipient_type.value;
            const external = type === 'external';
            document.getElementById('wrapperGroup').classList.toggle('hidden', type !== 'group');
            document.getElementById('wrapperPersons').classList.toggle('hidden', type !== 'persons');
            document.getElementById('wrapperExternal').classList.toggle('hidden', !external);
            document.getElementById('deceasedWrapper').classList.toggle('hidden', external);
            const push = invitationForm.querySelector('[name="channels[]"][value="push"]');
            push.disabled = external;
            if (external) {
                push.checked = false;
                invitationForm.querySelector('[name="channels[]"][value="whatsapp"]').checked = true;
            }
            document.getElementById('pushChannelHint').textContent = external ? 'متاح للأعضاء المسجّلين في التطبيق' : '';
        }
        invitationForm.querySelectorAll('[name="recipient_type"]').forEach((radio) => radio.addEventListener('change', syncRecipientType));

        function extractVars(body) {
            const found = body.match(/\{[a-z_]+\}/g) || [];
            return [...new Set(found)].filter(function (v) {
                return ['{name}','{first_name}','{full_name}','{sender_name}'].indexOf(v) === -1;
            });
        }

        function renderTemplateVars(body, values) {
            const box = document.getElementById('templateVars');
            const creative = getSelectedCreative();
            const creativeId = creative?.dataset.id ?? null;
            const creativeChanged = renderedCreativeId !== creativeId;
            renderedCreativeId = creativeId;
            const designVars = JSON.parse(creative?.dataset.variables || '[]');
            const editableFields = new Map(JSON.parse(creative?.dataset.editableFields || '[]').map((field) => [field.key, field]));
            const vars = [...new Set([...extractVars(body), ...designVars.map((name) => '{' + name + '}')])];
            const inputs = Array.from(box.querySelectorAll('.tpl-var'));
            if (!values && !creativeChanged && inputs.map((input) => input.dataset.var).join() === vars.join()) return;
            values ??= Object.fromEntries(inputs.map((input) => [input.dataset.var.slice(1, -1), input.value])
                .filter(([key]) => !creativeChanged || !key.startsWith('creative_text_')));
            const labels = { hosts: 'أصحاب الدعوة', groom: 'اسم العريس', date: 'التاريخ', time: 'الوقت', location: 'القاعة أو المكان',
                event_name: 'اسم المناسبة', occasion: 'المناسبة', announcement_title: 'عنوان الإعلان', announcement_details: 'تفاصيل الإعلان',
                topic: 'الموضوع', deceased_name: 'اسم المتوفى', urgent_matter: 'موضوع التنبيه' };
            const icons = { date: 'fa-calendar-days', time: 'fa-clock', location: 'fa-location-dot', event_name: 'fa-wand-magic-sparkles',
                occasion: 'fa-wand-magic-sparkles', hosts: 'fa-user', groom: 'fa-user', deceased_name: 'fa-user' };
            box.innerHTML = '';
            const prepared = creative?.dataset.preparedArtwork === 'true';
            document.getElementById('templateVarSection').hidden = !vars.some((key) => !prepared || !editableFields.has(key.slice(1, -1)));
            vars.forEach(function (v) {
                const key = v.replace(/[{}]/g, '');
                const wrap = document.createElement('div');
                wrap.className = 'inv-card rounded-2xl p-3 flex items-center gap-3';
                const field = editableFields.get(key);
                const iconBox = document.createElement('span');
                iconBox.className = 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 inv-text-primary';
                iconBox.style.background = 'var(--inv-surface-soft)';
                iconBox.innerHTML = `<i class="fas ${icons[key] || 'fa-pen'} text-sm" aria-hidden="true"></i>`;
                const inner = document.createElement('div');
                inner.className = 'flex-1 min-w-0';
                const label = field?.label || labels[key] || key;
                const input = document.createElement(prepared && field ? 'textarea' : 'input');
                wrap.hidden = Boolean(prepared && field);
                input.id = 'inv-var-' + key;
                input.name = 'template_vars[' + key + ']';
                input.dataset.var = v;
                input.className = 'tpl-var w-full bg-transparent font-bold text-sm focus:outline-none';
                input.style.color = 'var(--inv-text)';
                input.setAttribute('aria-label', label);
                input.placeholder = label;
                input.maxLength = 255;
                input.value = Object.hasOwn(values, key) ? (values[key] ?? '') : (field?.default_text ?? '');
                inner.append(input);
                wrap.append(iconBox, inner);
                box.appendChild(wrap);
            });
        }

        templateSelect.addEventListener('change', function () {
            const key = this.value;
            creativeInput.value = '';
            refreshImages();
            document.getElementById('template_key').value = key;
            syncTemplateVisualCards();
            if (!key) { renderTemplateVars(bodyEl.value); return; }
            const tpl = templates.find(function (t) { return t.key === key; });
            if (!tpl) return;
            document.getElementById('title').value = tpl.title || '';
            bodyEl.value = tpl.body || '';
            renderTemplateVars(tpl.body || '', {});
        });

        bodyEl.addEventListener('input', function () {
            renderTemplateVars(this.value);
        });
        const previousValues = @json(old('template_vars', [])) || {};
        const currentRevision = getSelectedCreative()?.dataset.artworkRevision;
        const previousRevision = document.getElementById('creativeArtworkSource').value;
        if (currentRevision && previousRevision && currentRevision !== previousRevision) {
            for (const key of Object.keys(previousValues)) {
                if (key.startsWith('creative_text_')) delete previousValues[key];
            }
        }
        renderTemplateVars(bodyEl.value, previousValues);
        syncTemplateVisualCards();
        refreshImages();
        syncRecipientType();
    </script>
@endsection
