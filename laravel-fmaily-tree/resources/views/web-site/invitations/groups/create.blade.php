@extends('web-site.invitations.layout')

@section('title', 'إنشاء مجموعة')

@section('content')
    <div class="max-w-5xl mx-auto space-y-5">
        <section class="inv-hero">
            <img src="{{ asset('images/invitations/reminder.jpg') }}" alt="إنشاء مجموعة" class="inv-hero-img">
            <div class="inv-hero-overlay">
                <h2 class="text-xl sm:text-2xl font-extrabold text-white">إنشاء مجموعة</h2>
                <p class="text-xs sm:text-sm text-emerald-50/90 mt-1 font-medium">سمِّ المجموعة واختر من الشجرة من لديهم واتساب</p>
            </div>
        </section>

        <form action="{{ route('invitations.groups.store') }}" method="POST" class="inv-group-form inv-group-editor"
            data-group-mode="create" data-sheet-title="مجموعة جديدة" data-close-url="{{ route('invitations.groups.index') }}">
            @csrf
            <div class="inv-group-editor-grid">
            <div class="inv-card rounded-3xl p-5 sm:p-6 space-y-4">
                <div class="inv-section-heading">
                    <span class="inv-section-title"><span class="inv-dot"></span>بيانات المجموعة</span>
                </div>
                <div class="inv-group-field">
                    <i class="fas fa-users" aria-hidden="true"></i>
                    <input type="text" name="name" required value="{{ old('name') }}" class="inv-input w-full px-4 py-3 text-sm font-medium" aria-label="اسم المجموعة" placeholder="اسم المجموعة">
                </div>
                <div class="inv-group-field">
                    <i class="fas fa-align-right" aria-hidden="true"></i>
                    <textarea name="description" rows="3" class="inv-input w-full px-4 py-3 text-sm font-medium" aria-label="الوصف (اختياري)" placeholder="الوصف (اختياري)">{{ old('description') }}</textarea>
                </div>
            </div>

            <div class="inv-card rounded-3xl p-5 sm:p-6">
                <div class="inv-section-heading">
                    <span class="inv-section-title"><span class="inv-dot"></span>الأعضاء</span>
                    <span class="inv-pill" data-inv-member-count aria-live="polite">{{ count(old('person_ids', [])) }} عضو</span>
                </div>
                <p class="inv-group-member-hint">اختر أفراد العائلة الذين تريد إضافتهم إلى المجموعة.</p>
                @include('web-site.invitations.partials.tree-picker', ['pickerId' => 'groupCreatePicker', 'selectedIds' => old('person_ids', [])])
            </div>
            </div>

            <div class="inv-group-editor-actions">
                <p class="inv-muted text-xs">سمِّ المجموعة واختر أعضاءها، ثم اضغط إنشاء المجموعة.</p>
                <button type="submit" class="inv-btn-primary py-3 px-6 text-sm cursor-pointer">
                    <i class="fas fa-check-circle ml-1.5" aria-hidden="true"></i> إنشاء المجموعة
                </button>
                <a href="{{ route('invitations.groups.index') }}" class="inv-btn-outline px-6 py-3 text-center text-sm">إلغاء</a>
            </div>
        </form>
    </div>
@endsection

@section('scripts')
    @include('web-site.invitations.partials.tree-picker-script')
@endsection
