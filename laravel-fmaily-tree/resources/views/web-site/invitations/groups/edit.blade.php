@extends('web-site.invitations.layout')

@section('title', 'تعديل المجموعة')

@section('content')
    <div class="max-w-5xl mx-auto space-y-5">
        <section class="inv-hero">
            <img src="{{ asset('images/invitations/reminder.jpg') }}" alt="تعديل المجموعة" class="inv-hero-img">
            <div class="inv-hero-overlay flex items-center justify-between gap-3">
                <div>
                    <h2 class="text-xl sm:text-2xl font-extrabold text-white">تعديل: {{ $group->name }}</h2>
                    <p class="text-xs sm:text-sm text-emerald-50/90 mt-1 font-medium">حدّث بيانات المجموعة أو أضف وأزل الأعضاء من الشجرة</p>
                </div>
            </div>
        </section>

        <form action="{{ route('invitations.groups.update', $group) }}" method="POST" class="inv-group-form inv-group-editor"
            data-sheet-title="تعديل المجموعة" data-close-url="{{ route('invitations.groups.index') }}">
            @csrf @method('PUT')
            <div class="inv-group-editor-grid">
            <div class="inv-card rounded-3xl p-5 sm:p-6 space-y-4">
                <div class="inv-section-heading">
                    <span class="inv-section-title"><span class="inv-dot"></span>بيانات المجموعة</span>
                </div>
                <div class="inv-group-field">
                    <i class="fas fa-users" aria-hidden="true"></i>
                    <input type="text" name="name" required value="{{ old('name', $group->name) }}" class="inv-input w-full px-4 py-3 text-sm font-medium" aria-label="اسم المجموعة" placeholder="اسم المجموعة">
                </div>
                <div class="inv-group-field">
                    <i class="fas fa-align-right" aria-hidden="true"></i>
                    <textarea name="description" rows="3" class="inv-input w-full px-4 py-3 text-sm font-medium" aria-label="الوصف (اختياري)" placeholder="الوصف (اختياري)">{{ old('description', $group->description) }}</textarea>
                </div>
            </div>

            <div class="inv-card rounded-3xl p-5 sm:p-6">
                <div class="inv-section-heading">
                    <span class="inv-section-title"><span class="inv-dot"></span>الأعضاء</span>
                    <span class="inv-pill" data-inv-member-count aria-live="polite">{{ count(old('person_ids', $group->persons->pluck('id')->all())) }} عضو</span>
                </div>
                <p class="inv-group-member-hint">اختر أفراد العائلة الذين تريد إضافتهم إلى المجموعة.</p>
                @include('web-site.invitations.partials.tree-picker', [
                    'pickerId' => 'groupEditPicker',
                    'selectedIds' => old('person_ids', $group->persons->pluck('id')->all()),
                    'selectedPeople' => $group->persons->map(fn ($member) => ['id' => $member->id, 'first_name' => $member->first_name, 'photo_url' => $member->avatar])->values()->all(),
                ])
            </div>
            </div>

            <div class="inv-group-editor-actions">
                <p class="inv-muted text-xs">راجع بيانات المجموعة وأعضاءها قبل الحفظ.</p>
                <button type="submit" class="inv-btn-primary py-3 px-6 text-sm cursor-pointer">
                    <i class="fas fa-save ml-1.5" aria-hidden="true"></i> حفظ التغييرات
                </button>
                <a href="{{ route('invitations.groups.index') }}" class="inv-btn-outline px-6 py-3 text-center text-sm">إلغاء</a>
            </div>
        </form>
    </div>
@endsection

@section('scripts')
    @include('web-site.invitations.partials.tree-picker-script')
@endsection
