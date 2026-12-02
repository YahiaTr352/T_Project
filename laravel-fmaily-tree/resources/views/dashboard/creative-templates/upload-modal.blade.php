@php
    $editing = isset($design);
    $isSvg = $editing && $design->designMode() === \App\Models\CreativeTemplate::MODE_SVG;
    $acceptSvg = ! $editing || $design->status !== \App\Models\CreativeTemplate::STATUS_APPROVED;
@endphp
<div class="modal fade" id="visualUploadModal" tabindex="-1" role="dialog" aria-hidden="true" aria-labelledby="creativeUploadTitle" dir="rtl" style="font-family: 'Tajawal', sans-serif;">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-xl" role="document">
        <div class="modal-content border-0 shadow-lg" style="border-radius:18px;">
            <div class="modal-header align-items-center">
                <h5 id="creativeUploadTitle" class="modal-title notif-title font-bold mb-0">
                    <i class="fas {{ $editing ? 'fa-pen-to-square' : 'fa-cloud-upload-alt' }} ml-1" aria-hidden="true"></i>
                    {{ $editing ? 'تعديل التصميم' : 'رفع قالب' }}
                </h5>
                <button type="button" class="close" data-dismiss="modal" aria-label="إغلاق"><span aria-hidden="true">&times;</span></button>
            </div>

            <form id="creativeSubmission" action="{{ $editing ? route('dashboard.creatives.edit.save', $design, absolute: false) : route('dashboard.creatives.store', absolute: false) }}" method="POST" enctype="multipart/form-data"
                class="d-flex flex-column" style="min-height:0;" data-admin-upload
                @if ($editing)
                    data-edit-design data-saved-source="{{ $source }}" @if ($isSvg) data-saved-svg @endif
                @else
                    data-preview-url="{{ route('dashboard.creatives.fields.preview', absolute: false) }}"
                @endif>
                @csrf
                @if ($editing)
                    <input type="hidden" name="revision" value="{{ $design->editRevision() }}">
                @endif
                <div class="modal-body p-3 p-md-4">
                    <div class="creative-upload-details mb-3">
                        <div>
                            <label class="creative-editor-upload mb-0" for="submissionImage" data-creative-dropzone>
                                <i class="fas fa-cloud-upload-alt" aria-hidden="true"></i>
                                <span id="submissionFileName">{{ $editing ? 'اختر صورة بديلة (اختياري)' : 'اختر صورة التصميم' }}</span>
                                <small>اسحب الصورة أو اضغط للاختيار · JPG أو PNG أو WebP أو GIF{{ $acceptSvg ? ' أو SVG' : '' }} · حتى ١٦ ميغابايت</small>
                            </label>
                            <input id="submissionImage" name="image" type="file" accept=".jpg,.jpeg,.png,.webp,.gif{{ $acceptSvg ? ',.svg,image/svg+xml' : '' }}" @required(! $editing) class="sr-only">
                        </div>
                        <div>
                            <label for="submissionType" class="notif-title font-bold d-block mb-1">نوع الدعوة</label>
                            <select id="submissionType" class="dashboard-input w-100" name="invitation_type" @required(! $editing)>
                                <option value="">{{ $editing ? 'تصميم عام' : 'اختر نوع الدعوة' }}</option>
                                @foreach (config('invitation_templates.templates', []) as $preset)
                                    <option value="{{ $preset['key'] }}" @selected($editing && $design->invitation_type === $preset['key'])>{{ $preset['name'] }}</option>
                                @endforeach
                            </select>
                        </div>
                        <div>
                            <label for="submissionName" class="notif-title font-bold d-block mb-1">اسم التصميم (اختياري)</label>
                            <input id="submissionName" class="dashboard-input w-100" name="name" maxlength="255" value="{{ $design->name ?? '' }}">
                        </div>
                    </div>

                    @if ($isSvg)
                        <a class="btn btn-outline-primary btn-sm mb-3" href="{{ route('dashboard.creatives.svg.edit', ['template' => $design, 'editing' => 1], absolute: false) }}">فتح محرّر SVG</a>
                    @elseif ($editing && $design->designMode() === \App\Models\CreativeTemplate::MODE_OVERLAY && $design->invitation_type && $design->image_url)
                        <a class="btn btn-outline-secondary btn-sm mb-3" href="{{ route('dashboard.creatives.layout.edit', $design, absolute: false) }}">تعديل توزيع نص الدعوة</a>
                    @endif
                    @include('web-site.invitations.partials.creative-field-editor', ['editingSavedDesign' => $editing])
                </div>

                <div class="modal-footer creative-editor-footer">
                    <p id="submissionStatus" class="creative-editor-status flex-grow-1" role="status"></p>
                    <button type="button" class="btn btn-secondary" data-dismiss="modal">إلغاء</button>
                    <button type="submit" id="submissionSend" class="creative-editor-button creative-editor-primary">{{ $editing ? 'حفظ التعديلات' : 'حفظ القالب' }}</button>
                </div>

            </form>
        </div>
    </div>
</div>
