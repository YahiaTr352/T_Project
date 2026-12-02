<?php

namespace App\Services\Invitations;

use App\Exceptions\InvitationException;
use App\Models\CreativeTemplate;
use App\Models\Person;
use App\Models\User;
use GdImage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CreativeArtworkReview
{
    public const PERSONAL_RULES = [
        'creative_id' => 'required_with:personal_fields|nullable|integer',
        'personal_fields' => 'required_with:personal_revision|nullable|string|json|max:30000',
        'personal_revision' => 'required_with:personal_fields|nullable|string|regex:/^[a-f0-9]{64}$/',
    ];

    public function __construct(
        private CreativeArtworkText $artwork,
        private InvitationCardRenderer $renderer,
        private CreativeTemplateService $creatives,
    ) {}

    public function previewUpload(Person|User $actor, UploadedFile $file, string $input, ?array $overlays = null): array
    {
        [$fields, $samples] = $this->fields($input, freeform: true, allowEmpty: $overlays !== null);
        $bytes = $overlays === null ? $file->get() : CreativeImageOverlay::compose($file->get(), $overlays);
        if (! $fields) {
            return [
                'design' => 'data:image/png;base64,'.base64_encode($bytes),
                'proof' => $this->uploadProof($actor, $bytes, $fields, $samples),
            ];
        }
        $cleaned = $this->artwork->prepareUpload($bytes, $fields);
        $draft = new CreativeTemplate([
            'image_path' => 'upload-preview',
            'invitation_type' => 'upload-preview',
            'design_mode' => CreativeTemplate::MODE_WEB_ARTWORK,
            'editable_text' => $fields,
        ]);
        $design = $this->renderer->renderEditableArtwork($draft, inlinePreview: true, cleaned: $cleaned);
        if (! $design) {
            throw new InvitationException('تعذّر إنشاء معاينة التصميم.', 'CREATIVE_RENDER_FAILED');
        }

        $result = ['design' => $design, 'proof' => $this->uploadProof($actor, $bytes, $fields, $samples)];
        if ($samples) {
            $preview = $this->renderer->renderEditableArtwork($draft, $samples, inlinePreview: true, cleaned: $cleaned);
            if (! $preview) {
                throw new InvitationException('تعذّر إنشاء معاينة التصميم.', 'CREATIVE_RENDER_FAILED');
            }
            $result['image'] = $preview;
        }

        return $result;
    }

    public function submitUpload(Person|User $actor, UploadedFile $file, string $type, ?string $name, ?string $input, ?string $proof, ?string $description = null, ?array $overlays = null): CreativeTemplate
    {
        $fields = $path = $layers = null;
        $regions = [];
        $composed = $overlays === null ? null : CreativeImageOverlay::compose($file->get(), $overlays, $regions);
        $disk = Storage::disk('public');
        if ($input !== null) {
            [$fields, $samples] = $this->fields($input, freeform: true, allowEmpty: $overlays !== null);
            $bytes = $composed ?? $file->get();
            if (! $proof || ! hash_equals($this->uploadProof($actor, $bytes, $fields, $samples), $proof)) {
                throw new InvitationException('تعذّر التحقق من آخر تعديلات التصميم. أعد محاولة الحفظ.', 'CREATIVE_ARTWORK_PREVIEW_REQUIRED');
            }
            if ($fields) {
                $background = $this->artwork->prepareUpload($bytes, $fields);
                $path = 'creative-templates/prepared/'.Str::uuid().'.png';
                if (! $disk->put($path, $this->encode($background))) {
                    throw new InvitationException('تعذّر حفظ خلفية القالب.', 'CREATIVE_RENDER_FAILED');
                }
            }
        }

        $template = null;
        try {
            if ($overlays) {
                $layers = CreativeImageOverlay::storeLayers($file->get(), $overlays, $regions);
            }
            $upload = fn (?Person $member) => $this->creatives->upload(
                $member, $file, $name, $description, invitationType: $type, publicationConsent: true,
                designMode: $member || $fields ? CreativeTemplate::MODE_WEB_ARTWORK : CreativeTemplate::MODE_READY,
                editableImage: $path, editableText: $fields ?: null, composedImage: $composed, imageLayers: $layers,
            );
            if ($actor instanceof Person) {
                return $upload($actor);
            }

            return DB::transaction(function () use ($actor, $upload, &$template) {
                $template = $upload(null);

                return $this->creatives->approve($template, $actor);
            });
        } catch (\Throwable $error) {
            $disk->delete(array_values(array_filter([$template?->image_path, $path, ...CreativeImageOverlay::paths($layers)])));
            throw $error;
        }
    }

    private function uploadProof(Person|User $actor, string $bytes, array $fields, array $samples): string
    {
        $owner = $actor instanceof User ? ['dashboard', $actor->id] : $actor->id;

        return hash_hmac('sha256', serialize([$owner, hash('sha256', $bytes), $fields, $samples]), (string) config('app.key'));
    }

    public function renderPersonal(CreativeTemplate $template, string $input, string $revision, array $overlays): string
    {
        if ($template->designMode() === CreativeTemplate::MODE_SVG || ! hash_equals($template->editRevision(), $revision)) {
            throw new InvitationException('تغيّر القالب. افتحه مجددًا قبل تعديل الدعوة.', 'CREATIVE_EDIT_CHANGED', 409);
        }
        [$fields] = $this->fields($input, freeform: true, allowEmpty: true);
        $base = $this->readImage($template->editorImagePath());
        $bytes = CreativeImageOverlay::compose($base, CreativeImageOverlay::resolve($overlays, $template->image_layers));
        if (! $fields) {
            return 'data:image/png;base64,'.base64_encode($bytes);
        }

        $draft = clone $template;
        $draft->design_mode = CreativeTemplate::MODE_WEB_ARTWORK;
        $draft->editable_text = $fields;

        return $this->renderer->renderEditableArtwork($draft, inlinePreview: true, cleaned: $this->artwork->prepareUpload($bytes, $fields))
            ?? throw new InvitationException('تعذّر تجهيز صورة الدعوة.', 'CREATIVE_RENDER_FAILED');
    }

    public function updateDesign(CreativeTemplate $template, array $metadata, ?UploadedFile $file, ?string $input, string $revision, ?array $overlays = null): CreativeTemplate
    {
        [$fields] = $input === null ? [null] : $this->fields($input, freeform: true, allowEmpty: true);
        $disk = Storage::disk('public');
        $imagePath = $preparedPath = $layers = null;
        $previous = [];

        try {
            $saved = DB::transaction(function () use ($template, $metadata, $file, $fields, $revision, $overlays, $disk, &$imagePath, &$preparedPath, &$layers, &$previous) {
                $template = CreativeTemplate::lockForUpdate()->findOrFail($template->id);
                if (! hash_equals($template->editRevision(), $revision)) {
                    throw new InvitationException('تغيّر التصميم. افتحه مجددًا قبل الحفظ.', 'CREATIVE_EDIT_CHANGED', 409);
                }

                if ($template->invitation_type !== $metadata['invitation_type']) {
                    $metadata['text_layout'] = CreativeTextLayout::reclassify($template, $metadata['invitation_type']);
                }
                if ($file === null && $fields === null && $overlays === null) {
                    $template->update($metadata);

                    return $template;
                }

                if ($file === null && $template->designMode() === CreativeTemplate::MODE_SVG) {
                    throw new InvitationException('استخدم محرّر SVG لتعديل حقول الملف.', 'CREATIVE_IMAGE_INVALID');
                }
                $composed = null;
                if ($overlays !== null) {
                    $base = $file?->get() ?? $this->readImage($template->editorImagePath());
                    $regions = [];
                    $overlays = CreativeImageOverlay::resolve($overlays, $file ? null : $template->image_layers);
                    $composed = CreativeImageOverlay::compose($base, $overlays, $regions);
                    $layers = $overlays ? CreativeImageOverlay::storeLayers($base, $overlays, $regions) : null;
                }
                if ($file !== null || $composed !== null) {
                    $imagePath = $this->creatives->storeImage($file, $composed);
                    $previous['image'] = $template->image_path;
                    $previous['svg'] = $template->svg_path;
                    $previous['layers'] = CreativeImageOverlay::paths($template->image_layers);
                    $metadata['image_layers'] = $layers;
                }
                if ($file === null && $fields === null) {
                    $fields = $template->editable_text;
                    if (! $fields) {
                        $template->update($metadata + ['image_path' => $imagePath]);

                        return $template;
                    }
                    if ($template->designMode() === CreativeTemplate::MODE_ARTWORK) {
                        $fields = array_map(fn (array $field) => $field + ['replacePrinted' => true], $fields);
                    }
                }
                if ($fields) {
                    $bytes = $composed ?? $file?->get() ?? $this->readOriginal($template);
                    $background = $this->artwork->prepareUpload($bytes, $fields);
                    $draft = clone $template;
                    $draft->image_path = $imagePath ?? $template->image_path;
                    $draft->invitation_type = $metadata['invitation_type'];
                    $draft->design_mode = CreativeTemplate::MODE_WEB_ARTWORK;
                    $draft->editable_text = $fields;
                    if (! $this->renderer->renderEditableArtwork($draft, inlinePreview: true, cleaned: $background)) {
                        throw new InvitationException('تعذّر إنشاء معاينة التصميم.', 'CREATIVE_RENDER_FAILED');
                    }
                    $preparedPath = 'creative-templates/prepared/'.Str::uuid().'.png';
                    if (! $disk->put($preparedPath, $this->encode($background))) {
                        throw new InvitationException('تعذّر حفظ خلفية القالب.', 'CREATIVE_RENDER_FAILED');
                    }
                }

                $previous['prepared'] = $template->editable_image_path;
                $template->update(array_merge($metadata, [
                    'image_path' => $imagePath ?? $template->image_path,
                    'editable_image_path' => $preparedPath,
                    'editable_text' => $fields ?: null,
                    'design_mode' => $fields ? CreativeTemplate::MODE_WEB_ARTWORK : CreativeTemplate::MODE_READY,
                    'text_layout' => null,
                    'svg_path' => null,
                    'svg_inspection' => null,
                ]));

                return $template;
            });
        } catch (\Throwable $error) {
            $disk->delete(array_values(array_filter([$imagePath, $preparedPath, ...CreativeImageOverlay::paths($layers)])));
            throw $error;
        }

        $disk->delete(array_values(array_filter([
            $previous['image'] ?? null, $previous['prepared'] ?? null, ...($previous['layers'] ?? []),
        ], fn ($path) => $path && str_starts_with($path, 'creative-templates/'))));
        if (! empty($previous['svg'])) {
            Storage::disk('local')->delete($previous['svg']);
        }

        return $saved;
    }

    public function preview(CreativeTemplate $template, string $input, ?string $background, bool $reuseBackground): array
    {
        $fieldEditor = $template->usesArtworkFieldEditor();
        [$fields, $samples] = $this->fields($input, freeform: $fieldEditor, allowEmpty: $fieldEditor);
        if ($fieldEditor && ! $fields) {
            return ['proof' => $this->proof($template, $fields, $samples, null)];
        }

        $background = $this->background($template, $background, $reuseBackground);
        $cleaned = $this->prepareBackground($template, $fields, $background);
        $draft = clone $template;
        $draft->design_mode = $fieldEditor ? CreativeTemplate::MODE_WEB_ARTWORK : CreativeTemplate::MODE_ARTWORK;
        $draft->editable_text = $fields;
        $image = $this->renderer->renderEditableArtwork($draft, $samples, inlinePreview: true, cleaned: $cleaned);
        if (! $image) {
            throw new InvitationException('تعذّر إنشاء معاينة التصميم.', 'CREATIVE_RENDER_FAILED');
        }

        return ['image' => $image, 'proof' => $this->proof($template, $fields, $samples, $background)];
    }

    public function save(CreativeTemplate $template, User $reviewer, string $input, ?string $background, bool $reuseBackground, string $proof): CreativeTemplate
    {
        $fieldEditor = $template->usesArtworkFieldEditor();
        [$fields, $samples] = $this->fields($input, freeform: $fieldEditor, allowEmpty: $fieldEditor);
        $disk = Storage::disk('public');
        $path = 'creative-templates/prepared/'.Str::uuid().'.png';
        $previous = null;

        try {
            $result = DB::transaction(function () use ($template, $reviewer, $fields, $samples, $background, $reuseBackground, $proof, $disk, $path, &$previous) {
                $template = CreativeTemplate::lockForUpdate()->findOrFail($template->id);
                $background = $fields ? $this->background($template, $background, $reuseBackground) : null;
                if (! $template->canEditArtwork()
                    || ! hash_equals($this->proof($template, $fields, $samples, $background), $proof)) {
                    throw new InvitationException('تغيّر القالب أو الحقول. أعد فتح القالب ثم حاول الحفظ.', 'CREATIVE_ARTWORK_PREVIEW_REQUIRED');
                }

                if ($fields) {
                    $cleaned = $this->prepareBackground($template, $fields, $background);
                    if (! $disk->put($path, $this->encode($cleaned))) {
                        throw new InvitationException('تعذّر حفظ خلفية القالب.', 'CREATIVE_RENDER_FAILED');
                    }
                }

                $fieldEditor = $template->usesArtworkFieldEditor();
                $previous = $template->editable_image_path;
                $template->update([
                    'editable_image_path' => $fields ? $path : null,
                    'editable_text' => $fields ?: null,
                    'design_mode' => match (true) {
                        ! $fields => $template->design_mode,
                        $fieldEditor => CreativeTemplate::MODE_WEB_ARTWORK,
                        default => CreativeTemplate::MODE_ARTWORK,
                    },
                    'text_layout' => $fields ? null : $template->text_layout,
                ]);

                return $template->status === CreativeTemplate::STATUS_PENDING
                    ? $this->creatives->approve($template, $reviewer) : $template;
            });
        } catch (\Throwable $error) {
            $disk->delete($path);
            throw $error;
        }

        if ($previous && str_starts_with($previous, 'creative-templates/prepared/')) {
            $disk->delete($previous);
        }

        return $result;
    }

    private function background(CreativeTemplate $template, ?string $background, bool $reuse): ?string
    {
        if ($background !== null || ! $reuse) {
            return $background;
        }

        $stored = $template->editable_image_path ? Storage::disk('public')->get($template->editable_image_path) : null;
        if ($stored === null) {
            throw new InvitationException('الخلفية المنظّفة المحفوظة غير متاحة. أعد تجهيز الخلفية أو ارفع نسخة منها.', 'CREATIVE_BACKGROUND_UNAVAILABLE');
        }

        return $stored;
    }

    private function prepareBackground(CreativeTemplate $template, array $fields, ?string $background): GdImage
    {
        if ($template->usesArtworkFieldEditor() && $background === null) {
            return $this->artwork->prepareUpload($this->readOriginal($template), $fields);
        }

        return $this->artwork->prepareTemplateBackground($template, $fields, $background);
    }

    private function readOriginal(CreativeTemplate $template): string
    {
        return $this->readImage($template->image_path);
    }

    private function readImage(?string $path): string
    {
        $bytes = $path && ! filter_var($path, FILTER_VALIDATE_URL) ? Storage::disk('public')->get($path) : null;
        if ($bytes === null) {
            throw new InvitationException('الصورة الأصلية غير متاحة للتعديل.', 'CREATIVE_IMAGE_UNAVAILABLE');
        }

        return $bytes;
    }

    private function fields(string $input, bool $freeform = false, bool $allowEmpty = false): array
    {
        $extra = $freeform ? ',replacePrinted' : '';
        $validated = Validator::make(['fields' => json_decode($input, true)], [
            'fields' => $allowEmpty ? 'present|array|max:12' : 'required|array|min:1|max:12',
            'fields.*' => 'required|array:id,label,text,sample,x,y,width,height,fontFamily,fontSize,bold,alignment,color,sourceColor'.$extra,
            'fields.*.id' => 'required|integer|between:1,999999|distinct',
            'fields.*.label' => 'required|string|max:60',
            'fields.*.text' => 'required|string|max:255',
            'fields.*.sample' => $freeform ? 'nullable|string|max:255' : 'required|string|max:255',
            'fields.*.x' => 'required|numeric|between:0,99',
            'fields.*.y' => 'required|numeric|between:0,99',
            'fields.*.width' => 'required|numeric|between:1,100',
            'fields.*.height' => 'required|numeric|between:1,100',
            'fields.*.fontFamily' => 'required|in:amiri,tajawal',
            'fields.*.fontSize' => 'required|numeric|between:0.01,100',
            'fields.*.bold' => 'required|boolean',
            'fields.*.alignment' => 'required|in:left,center,right',
            'fields.*.color' => 'required|regex:/^#[a-f0-9]{6}$/i',
            'fields.*.sourceColor' => 'nullable|regex:/^#[a-f0-9]{6}$/i',
            'fields.*.replacePrinted' => 'sometimes|boolean',
        ], ['fields.*' => 'أكمل بيانات كل حقل وحدد موضعه وتنسيقه داخل الصورة.'])->validate();

        $fields = $samples = [];
        foreach ($validated['fields'] as $field) {
            $key = 'creative_text_'.(int) $field['id'];
            $sample = trim($field['sample'] ?? '');
            unset($field['id'], $field['sample']);
            foreach (['x', 'y', 'width', 'height', 'fontSize'] as $coordinate) {
                $field[$coordinate] = round((float) $field[$coordinate], 4);
            }
            $field['label'] = trim($field['label']);
            $field['text'] = trim($field['text']);
            $field['bold'] = (bool) $field['bold'];
            $field['wrap'] = true;
            $field['sourceColor'] = ($field['sourceColor'] ?? '') ?: null;
            if ($freeform) {
                $field['replacePrinted'] = (bool) ($field['replacePrinted'] ?? false);
            }
            if ($field['label'] === '' || $field['text'] === '') {
                throw ValidationException::withMessages(['fields' => 'اكتب اسم الحقل والنص الذي سيظهر فيه.']);
            }
            if ((! $freeform && $sample === '') || $sample === $field['text']) {
                throw ValidationException::withMessages(['fields' => 'اكتب نصًا مختلفًا لتجربة التنسيق.']);
            }
            if ($field['x'] + $field['width'] > 100.00001 || $field['y'] + $field['height'] > 100.00001) {
                throw ValidationException::withMessages(['fields' => 'أبقِ حدود كل حقل داخل الصورة.']);
            }
            $fields[$key] = $field;
            if ($sample !== '') {
                $samples[$key] = $sample;
            }
        }

        return [$fields, $samples];
    }

    private function proof(CreativeTemplate $template, array $fields, array $samples, ?string $background): string
    {
        return hash_hmac('sha256', serialize([
            $template->id, $template->image_path, $template->editable_image_path, $template->invitation_type,
            $template->status, $template->design_mode, $fields, $samples, $background === null ? null : hash('sha256', $background),
        ]), (string) config('app.key'));
    }

    private function encode(GdImage $image): string
    {
        ob_start();
        try {
            if (! imagepng($image)) {
                throw new InvitationException('تعذّر تجهيز خلفية القالب.', 'CREATIVE_RENDER_FAILED');
            }

            return ob_get_contents();
        } finally {
            ob_end_clean();
        }
    }
}
