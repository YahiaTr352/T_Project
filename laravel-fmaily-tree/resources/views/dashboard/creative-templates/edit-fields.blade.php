@extends('layouts.app')

@section('title', 'تعديل التصميم')

@push('styles')
    @include('dashboard.notifications.partials.styles')
    <link rel="stylesheet" href="{{ asset('css/invitations/creative-field-editor.css') }}?v={{ filemtime(public_path('css/invitations/creative-field-editor.css')) }}">
@endpush

@section('content')
    @include('dashboard.creative-templates.upload-modal', ['design' => $template])
@endsection

@push('scripts')
    <script id="creativeSavedFields" type="application/json">@json($fields)</script>
    <script id="creativeSavedImages" type="application/json">@json($template->editorImageLayers())</script>
    <script src="{{ asset('js/invitations/creative-field-editor.js') }}?v={{ filemtime(public_path('js/invitations/creative-field-editor.js')) }}" defer></script>
    <script>
        $('#visualUploadModal').one('hidden.bs.modal', function () {
            window.location.replace(@js(route('dashboard.creatives.index', ['status' => $template->status], absolute: false)));
        }).modal('show');
    </script>
@endpush
