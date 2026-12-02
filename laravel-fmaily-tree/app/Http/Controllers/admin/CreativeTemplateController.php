<?php

namespace App\Http\Controllers\admin;

use App\Exceptions\InvitationException;
use App\Http\Controllers\Controller;
use App\Models\CreativeTemplate;
use App\Services\Invitations\CreativeArtworkReview;
use App\Services\Invitations\CreativeImageOverlay;
use App\Services\Invitations\CreativeSvgArtwork;
use App\Services\Invitations\CreativeTemplateService;
use App\Services\Invitations\CreativeTextLayout;
use App\Services\Invitations\InvitationCardRenderer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CreativeTemplateController extends Controller
{
    public function __construct(
        protected CreativeTemplateService $creatives,
    ) {}

    public function index(Request $request): View
    {
        $status = $request->query('status', 'pending');
        if (! in_array($status, ['pending', 'approved', 'rejected', 'all'], true)) {
            $status = 'pending';
        }

        $invitationTypes = array_column(config('invitation_templates.templates', []), 'name', 'key');
        $type = $request->query('invitation_type');
        $type = is_string($type) && ($type === 'unclassified' || isset($invitationTypes[$type])) ? $type : null;
        $source = $request->query('source');
        $source = in_array($source, ['admin', 'members'], true) ? $source : null;
        $modes = CreativeTemplate::MODES;
        $mode = $request->query('design_mode');
        $mode = is_string($mode) && isset($modes[$mode]) ? $mode : null;
        $filters = array_filter(['invitation_type' => $type, 'source' => $source, 'design_mode' => $mode]);

        $library = CreativeTemplate::query();
        if ($mode !== null) {
            $library->forDesignMode($mode);
        }
        if ($type === 'unclassified') {
            $library->whereNull('invitation_type');
        } elseif ($type !== null) {
            $library->where('invitation_type', $type);
        }
        if ($source === 'admin') {
            $library->whereNull('uploaded_by')->whereNull('publication_consented_at');
        } elseif ($source === 'members') {
            $library->where(fn ($query) => $query->whereNotNull('uploaded_by')->orWhereNotNull('publication_consented_at'));
        }

        $creatives = (clone $library)->with('uploader')->latest()->orderByDesc('id')
            ->when($status !== 'all', fn ($query) => $query->where('status', $status))
            ->paginate(24)->appends(['status' => $status] + $filters);
        $counts = $library->selectRaw('status, COUNT(*) AS total')->groupBy('status')->pluck('total', 'status')->all();
        $disk = Storage::disk('public');
        $previewUrls = $creatives->getCollection()->mapWithKeys(function (CreativeTemplate $template) use ($disk) {
            $path = $template->image_path;
            $available = $path && (filter_var($path, FILTER_VALIDATE_URL) || $disk->exists($path));

            return [$template->id => $this->creatives->previewImageUrl($template) ?? ($available ? $template->image_url : null)];
        });

        return view('dashboard.creative-templates.index', compact('creatives', 'status', 'counts', 'type', 'source', 'mode', 'modes', 'filters', 'invitationTypes', 'previewUrls'));
    }

    public function previewUploadFields(Request $request, CreativeArtworkReview $review): JsonResponse
    {
        $validated = $request->validate([
            'image' => CreativeTemplateService::ARTWORK_RULES,
            'fields' => 'required|string|json|max:30000',
        ] + CreativeImageOverlay::RULES);

        try {
            return response()->json($review->previewUpload($request->user(), $request->file('image'), $validated['fields'], CreativeImageOverlay::layers($validated)));
        } catch (InvitationException $error) {
            return response()->json(['message' => $error->getMessage(), 'code' => $error->errorCode], $error->httpStatus);
        }
    }

    public function store(Request $request, CreativeSvgArtwork $svg, CreativeArtworkReview $review): JsonResponse
    {
        $mode = $request->input('design_mode');
        $image = $request->file('image');
        if ($mode === CreativeTemplate::MODE_SVG || ($mode === null && $image instanceof UploadedFile && $image->isValid() && $image->getMimeType() === 'image/svg+xml')) {
            $validated = $request->validate([
                'image' => CreativeSvgArtwork::UPLOAD_RULES,
                'name' => 'nullable|string|max:255',
                'description' => 'nullable|string|max:1000',
                'invitation_type' => ['required', Rule::in(array_column(config('invitation_templates.templates', []), 'key'))],
                'fields' => 'prohibited',
                'proof' => 'prohibited',
                'image_overlay' => 'prohibited',
                'image_overlays' => 'prohibited',
            ], ['image.mimes' => 'اختر ملف SVG صادرًا من محرّر التصميم.']);
            try {
                $template = $svg->upload(null, $request->file('image'), $validated['invitation_type'], $validated['name'] ?? null, $validated['description'] ?? null);
            } catch (InvitationException $e) {
                return response()->json(['message' => $e->getMessage()], $e->httpStatus);
            }

            return response()->json([
                'success' => true,
                'message' => 'تم رفع ملف SVG. راجع نتيجة الفحص.',
                'data' => ['redirect_url' => route('dashboard.creatives.svg.edit', $template, absolute: false)],
            ], 201);
        }

        $validated = $request->validate([
            'image' => CreativeTemplateService::ARTWORK_RULES,
            'name' => 'nullable|string|max:255',
            'description' => 'nullable|string|max:1000',
            'invitation_type' => ['required', Rule::in(array_column(config('invitation_templates.templates', []), 'key'))],
            'fields' => 'required_with:proof|prohibits:text_layout,design_mode|nullable|string|json|max:30000',
            'proof' => 'nullable|string|regex:/^[a-f0-9]{64}$/',
        ] + CreativeTemplateService::designRules() + CreativeImageOverlay::RULES, [
            'text_layout.required_if' => 'احفظ توزيع النص في المحرر.',
        ]);

        if (isset($validated['fields']) || isset($validated['image_overlay']) || isset($validated['image_overlays'])) {
            try {
                $template = $review->submitUpload(
                    $request->user(), $request->file('image'), $validated['invitation_type'],
                    $validated['name'] ?? null, $validated['fields'] ?? null, $validated['proof'] ?? null, $validated['description'] ?? null,
                    CreativeImageOverlay::layers($validated),
                );
            } catch (InvitationException $error) {
                return response()->json(['message' => $error->getMessage(), 'code' => $error->errorCode], $error->httpStatus);
            }

            return $this->approvedUploadResponse($template);
        }

        $template = $this->creatives->upload(
            null,
            $request->file('image'),
            $validated['name'] ?? null,
            $validated['description'] ?? null,
            $validated['invitation_type'],
            textLayout: CreativeTextLayout::validate($validated['text_layout'] ?? null, $validated['invitation_type'], $validated['design_mode'] ?? null),
            designMode: $validated['design_mode'] ?? null,
        );
        if ($template->designMode() === CreativeTemplate::MODE_ARTWORK) {
            return response()->json([
                'success' => true,
                'message' => 'تم رفع التصميم. حدّد حقول الكتابة وراجعها قبل الاعتماد.',
                'data' => ['redirect_url' => route('dashboard.creatives.artwork.edit', $template, absolute: false)],
            ], 201);
        }

        return $this->approvedUploadResponse($this->creatives->approve($template, $request->user()));
    }

    private function approvedUploadResponse(CreativeTemplate $template): JsonResponse
    {
        return response()->json([
            'success' => true,
            'message' => 'تم رفع التصميم واعتماده كقالب.',
            'data' => [
                'template' => $template->toPickerArray(),
                'redirect_url' => route('dashboard.creatives.index', [
                    'status' => 'approved',
                    'invitation_type' => $template->invitation_type,
                    'source' => 'admin',
                ], absolute: false),
            ],
        ], 201);
    }

    public function update(Request $request, CreativeTemplate $template): JsonResponse
    {
        $validated = $request->validate([
            'invitation_type' => ['present', 'nullable', Rule::in(array_column(config('invitation_templates.templates', []), 'key'))],
        ]);
        DB::transaction(function () use ($template, $validated) {
            $template = CreativeTemplate::lockForUpdate()->findOrFail($template->id);
            if ($template->invitation_type !== $validated['invitation_type']) {
                $template->update($validated + [
                    'text_layout' => CreativeTextLayout::reclassify($template, $validated['invitation_type']),
                ]);
            }
        });

        return response()->json(['success' => true, 'message' => 'تم حفظ نوع الدعوة.']);
    }

    public function updateVisibility(Request $request, CreativeTemplate $template): RedirectResponse
    {
        $request->validate(['is_hidden' => ['required', 'boolean']]);
        $isHidden = $request->boolean('is_hidden');

        DB::transaction(function () use ($template, $isHidden) {
            $template = CreativeTemplate::lockForUpdate()->findOrFail($template->id);
            abort_unless($template->status === CreativeTemplate::STATUS_APPROVED, 422, 'يمكن تغيير ظهور التصاميم المعتمدة فقط.');

            $template->is_hidden = $isHidden;
            $template->save();
        });

        return back();
    }

    public function editLayout(CreativeTemplate $template): View
    {
        abort_unless($template->designMode() === CreativeTemplate::MODE_OVERLAY && $template->invitation_type && $template->image_url, 404);
        $fields = CreativeTextLayout::editableFields($template->invitation_type);
        $layout = CreativeTextLayout::messageLayout($template->invitation_type, $template->text_layout);

        return view('dashboard.creative-templates.edit-layout', compact('template', 'fields', 'layout'));
    }

    public function editArtwork(CreativeTemplate $template): View
    {
        $this->requireArtwork($template);
        $fields = $template->editable_text ?? [];
        if ($template->usesArtworkFieldEditor()) {
            return $this->edit($template);
        }

        return view('dashboard.creative-templates.review-artwork', compact('template', 'fields'));
    }

    public function edit(CreativeTemplate $template): View
    {
        $imagePath = $template->editorImagePath();
        $source = $imagePath && ! filter_var($imagePath, FILTER_VALIDATE_URL) && Storage::disk('public')->exists($imagePath)
            ? route('dashboard.creatives.edit.image', $template, absolute: false) : null;
        $fields = $template->designMode() === CreativeTemplate::MODE_SVG ? [] : $template->editorTextFields();

        return view('dashboard.creative-templates.edit-fields', compact('template', 'source', 'fields'));
    }

    public function editImage(CreativeTemplate $template): StreamedResponse
    {
        $disk = Storage::disk('public');
        $path = $template->editorImagePath();
        abort_unless($path && ! filter_var($path, FILTER_VALIDATE_URL) && $disk->exists($path), 404);

        return $disk->response($path, headers: ['Cache-Control' => 'private, no-store']);
    }

    public function saveEdit(Request $request, CreativeTemplate $template, CreativeArtworkReview $review, CreativeSvgArtwork $svg): JsonResponse
    {
        $image = $request->file('image');
        $isSvg = $image instanceof UploadedFile && ($image->getMimeType() === 'image/svg+xml'
            || strtolower($image->getClientOriginalExtension()) === 'svg');
        $validated = $request->validate([
            'name' => 'present|nullable|string|max:255',
            'invitation_type' => [$isSvg ? 'required' : 'present', 'nullable', Rule::in(array_column(config('invitation_templates.templates', []), 'key'))],
            'image' => $isSvg ? CreativeSvgArtwork::UPLOAD_RULES : str_replace('required|', 'sometimes|', CreativeTemplateService::ARTWORK_RULES),
            'fields' => $isSvg ? 'prohibited' : 'sometimes|required|string|json|max:30000',
            'revision' => 'required|string|regex:/^[a-f0-9]{64}$/',
            'clear_image_overlays' => $isSvg ? 'prohibited' : 'sometimes|boolean|prohibits:image_overlay,image_overlays',
        ] + ($isSvg ? ['image_overlay' => 'prohibited', 'image_overlays' => 'prohibited'] : CreativeImageOverlay::editorRules()));
        $metadata = array_intersect_key($validated, array_flip(['name', 'invitation_type']));

        try {
            $saved = $isSvg
                ? $svg->replaceSource($template, $image, $metadata, $validated['revision'])
                : $review->updateDesign(
                    $template, $metadata, $image, $validated['fields'] ?? null, $validated['revision'],
                    $request->boolean('clear_image_overlays') ? [] : CreativeImageOverlay::layers($validated),
                );
        } catch (InvitationException $error) {
            return response()->json(['message' => $error->getMessage(), 'code' => $error->errorCode], $error->httpStatus);
        }

        $redirect = $isSvg
            ? route('dashboard.creatives.svg.edit', ['template' => $saved, 'editing' => 1], absolute: false)
            : route('dashboard.creatives.index', ['status' => $saved->status], absolute: false);

        return response()->json(['redirect_url' => $redirect]);
    }

    public function editSvg(Request $request, CreativeTemplate $template): View
    {
        abort_unless($template->designMode() === CreativeTemplate::MODE_SVG, 404);
        $editing = $request->boolean('editing');

        return view('dashboard.creative-templates.review-svg', compact('template', 'editing'));
    }

    public function svgSource(CreativeTemplate $template, CreativeSvgArtwork $svg): JsonResponse
    {
        return response()->json($svg->source($template), headers: ['Cache-Control' => 'private, no-store']);
    }

    public function saveSvg(Request $request, CreativeTemplate $template, CreativeSvgArtwork $svg): JsonResponse
    {
        $editing = $request->boolean('editing');
        abort_unless($template->svgReadyForReview() && ($editing || $template->status !== CreativeTemplate::STATUS_REJECTED), 422, 'راجع التنبيهات الظاهرة في فحص SVG.');
        $validated = $request->validate([
            'fields' => 'required|array|min:1|max:12',
            'fields.*' => 'required|array',
            'original' => 'required|'.CreativeSvgArtwork::PNG_RULES,
            'preview' => 'required|'.CreativeSvgArtwork::PNG_RULES,
            'revision' => 'nullable|string|regex:/^[a-f0-9]{64}$/',
        ]);
        try {
            $saved = $svg->save($template, $request->user(), $validated['fields'], $request->file('original'), $request->file('preview'), $validated['revision'] ?? null, $editing);
        } catch (InvitationException $error) {
            return response()->json(['message' => $error->getMessage()], $error->httpStatus);
        }

        return response()->json(['redirect_url' => route('dashboard.creatives.index', ['status' => $saved->status], absolute: false)]);
    }

    public function artworkSource(CreativeTemplate $template): StreamedResponse
    {
        $this->requireArtwork($template);
        $disk = Storage::disk('public');
        abort_unless($disk->exists($template->image_path), 404);

        return $disk->response($template->image_path);
    }

    public function previewArtwork(Request $request, CreativeTemplate $template, CreativeArtworkReview $review): JsonResponse
    {
        $this->requireArtwork($template);
        [$fields, $background, $reuse] = $this->artworkInput($request);
        try {
            return response()->json($review->preview($template, $fields, $background, $reuse));
        } catch (InvitationException $error) {
            return response()->json(['message' => $error->getMessage(), 'code' => $error->errorCode], $error->httpStatus);
        }
    }

    public function saveArtwork(Request $request, CreativeTemplate $template, CreativeArtworkReview $review): JsonResponse
    {
        $this->requireArtwork($template);
        [$fields, $background, $reuse] = $this->artworkInput($request);
        $proof = $request->validate(['proof' => 'required|string|regex:/^[a-f0-9]{64}$/'])['proof'];
        try {
            $saved = $review->save($template, $request->user(), $fields, $background, $reuse, $proof);
        } catch (InvitationException $error) {
            return response()->json(['message' => $error->getMessage(), 'code' => $error->errorCode], $error->httpStatus);
        }

        return response()->json([
            'redirect_url' => route('dashboard.creatives.index', ['status' => 'approved'], absolute: false),
            'template' => $saved->toPickerArray(),
        ]);
    }

    private function artworkInput(Request $request): array
    {
        $validated = $request->validate([
            'fields' => 'required|string|json|max:30000',
            'background' => str_replace('required|', 'nullable|', CreativeTemplateService::ARTWORK_RULES),
            'reuse_background' => 'sometimes|boolean',
        ]);

        return [$validated['fields'], $request->file('background')?->get(), $request->boolean('reuse_background')];
    }

    private function requireArtwork(CreativeTemplate $template): void
    {
        abort_unless($template->canEditArtwork(), 404);
    }

    public function saveLayout(Request $request, CreativeTemplate $template): RedirectResponse|JsonResponse
    {
        DB::transaction(function () use ($template, $request) {
            $template = CreativeTemplate::lockForUpdate()->findOrFail($template->id);
            $layout = $this->submittedLayout($request, $template);
            $template->text_layout = $layout;
            if (isset($layout['message'])) {
                $template->design_mode = CreativeTemplate::MODE_OVERLAY;
            }
            $template->save();
        });

        if ($request->expectsJson()) {
            return response()->json(['success' => true]);
        }

        return back()->with('layout_saved', 'تم حفظ توزيع النص.');
    }

    public function previewLayout(Request $request, CreativeTemplate $template, InvitationCardRenderer $renderer): JsonResponse
    {
        $template->text_layout = $this->submittedLayout($request, $template);
        if (isset($template->text_layout['message'])) {
            $template->design_mode = CreativeTemplate::MODE_OVERLAY;
        }
        try {
            $path = $renderer->renderTemplatePreview($template, allowOverflow: false);
        } catch (InvitationException $e) {
            return response()->json(['message' => $e->getMessage()], $e->httpStatus);
        }
        if (! $path) {
            return response()->json(['message' => 'تعذّر إنشاء معاينة القالب.'], 422);
        }

        return response()->json(['image_url' => url('storage/'.$path)]);
    }

    private function submittedLayout(Request $request, CreativeTemplate $template): array
    {
        abort_unless($template->designMode() === CreativeTemplate::MODE_OVERLAY && $template->invitation_type, 404);
        $validated = $request->validate([
            'invitation_type' => 'required|string|max:64',
            'text_layout' => 'required|string|max:12000',
        ]);
        if ($template->invitation_type !== $validated['invitation_type']) {
            throw ValidationException::withMessages(['text_layout' => 'تغيّر نوع الدعوة. حدّث الصفحة وجرّب مرة ثانية.']);
        }

        return CreativeTextLayout::validate($validated['text_layout'], $template->invitation_type, $template->design_mode);
    }

    public function approve(Request $request, CreativeTemplate $template): JsonResponse
    {
        try {
            $result = $this->creatives->approve($template, $request->user());
        } catch (InvitationException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
                'code' => $e->errorCode,
            ], $e->httpStatus);
        }

        return response()->json([
            'success' => true,
            'message' => 'تم اعتماد التصميم واضافته للقوالب.',
            'data' => ['template' => $result->toPickerArray()],
        ]);
    }

    public function reject(Request $request, CreativeTemplate $template): JsonResponse
    {
        $validated = $request->validate([
            'reason' => 'required|string|max:1000',
        ]);

        try {
            $result = $this->creatives->reject($template, $request->user(), $validated['reason']);
        } catch (InvitationException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
                'code' => $e->errorCode,
            ], $e->httpStatus);
        }

        return response()->json([
            'success' => true,
            'message' => 'تم رفض التصميم واشعار الرافع بالسبب.',
            'data' => ['template' => $result->toPickerArray()],
        ]);
    }

    public function destroy(CreativeTemplate $template): JsonResponse
    {
        $this->creatives->destroy($template);

        return response()->json([
            'success' => true,
            'message' => 'تم حذف التصميم.',
        ]);
    }
}
