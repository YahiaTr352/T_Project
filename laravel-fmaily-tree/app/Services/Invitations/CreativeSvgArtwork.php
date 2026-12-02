<?php

namespace App\Services\Invitations;

use App\Exceptions\InvitationException;
use App\Models\CreativeTemplate;
use App\Models\Person;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CreativeSvgArtwork
{
    public const UPLOAD_RULES = 'required|file|mimes:svg|max:16384';
    public const PNG_RULES = 'file|mimetypes:image/png|max:16384';

    public function __construct(private CreativeSvgDocument $documents, private CreativeTemplateService $creatives) {}

    public function upload(?Person $owner, UploadedFile $file, string $type, ?string $name, ?string $description = null): CreativeTemplate
    {
        [$path, $inspection] = $this->storeSource($file);
        $storage = Storage::disk('local');
        try {
            $template = CreativeTemplate::create([
                'invitation_type' => $type,
                'name' => $name ?: $file->getClientOriginalName(),
                'description' => $description,
                'image_path' => '',
                'svg_path' => $path,
                'svg_inspection' => $inspection,
                'design_mode' => CreativeTemplate::MODE_SVG,
                'uploaded_by' => $owner?->id,
                'publication_consented_at' => $owner ? now() : null,
                'status' => CreativeTemplate::STATUS_PENDING,
            ]);
        } catch (\Throwable $error) {
            $storage->delete($path);
            throw $error;
        }
        $this->creatives->notifyPending($template);

        return $template;
    }

    public function replaceSource(CreativeTemplate $template, UploadedFile $file, array $metadata, string $revision): CreativeTemplate
    {
        [$path, $inspection] = $this->storeSource($file);
        $previous = [];
        try {
            $saved = DB::transaction(function () use ($template, $metadata, $revision, $path, $inspection, &$previous) {
                $template = CreativeTemplate::lockForUpdate()->findOrFail($template->id);
                if (! hash_equals($template->editRevision(), $revision)) {
                    throw new InvitationException('تغيّر التصميم. افتحه مجددًا قبل الحفظ.', 'CREATIVE_EDIT_CHANGED', 409);
                }
                if ($template->status === CreativeTemplate::STATUS_APPROVED) {
                    throw new InvitationException('يتطلب اعتماد ملف SVG الجديد مراجعة حقوله. اختر صورة بديلة أو عدّل حقول SVG الحالي.', 'CREATIVE_SVG_REVIEW_REQUIRED');
                }

                $previous = [$template->svg_path, $template->image_path, $template->editable_image_path, ...CreativeImageOverlay::paths($template->image_layers)];
                $template->update($metadata + [
                    'image_path' => '',
                    'image_layers' => null,
                    'editable_image_path' => null,
                    'editable_text' => null,
                    'design_mode' => CreativeTemplate::MODE_SVG,
                    'text_layout' => null,
                    'svg_path' => $path,
                    'svg_inspection' => $inspection,
                ]);

                return $template;
            });
        } catch (\Throwable $error) {
            Storage::disk('local')->delete($path);
            throw $error;
        }
        $oldSvg = array_shift($previous);
        if ($oldSvg) {
            Storage::disk('local')->delete($oldSvg);
        }
        Storage::disk('public')->delete(array_values(array_filter(
            $previous, fn ($path) => $path && str_starts_with($path, 'creative-templates/'),
        )));

        return $saved;
    }

    private function storeSource(UploadedFile $file): array
    {
        [$svg, $inspection] = $this->documents->inspect($file->get());
        $path = 'creative-svg/'.Str::uuid().'.svg';
        if (! Storage::disk('local')->put($path, $svg)) {
            throw new InvitationException('تعذّر حفظ ملف SVG.', 'CREATIVE_SVG_STORAGE');
        }

        return [$path, $inspection];
    }

    public function source(CreativeTemplate $template): array
    {
        abort_unless($template->designMode() === CreativeTemplate::MODE_SVG && $template->svg_path, 404);
        $source = Storage::disk('local')->get($template->svg_path);
        abort_if($source === null, 404);

        return ['svg' => $source, 'revision' => $template->artworkRevision()] + $template->svg_inspection;
    }

    public function save(CreativeTemplate $template, User $reviewer, array $selection, UploadedFile $original, UploadedFile $preview, ?string $revision, bool $editing = false): CreativeTemplate
    {
        $fields = $this->fields($template, $selection);
        $originalBytes = $this->png($template, $original);
        $previewBytes = $this->png($template, $preview);
        if ($originalBytes === $previewBytes) {
            throw new InvitationException('جرّب نصًا بديلًا يظهر في المعاينة قبل اعتماد القالب.', 'CREATIVE_SVG_PREVIEW_REQUIRED');
        }

        $disk = Storage::disk('public');
        $path = 'creative-templates/svg/'.Str::uuid().'.png';
        $previous = null;
        try {
            $saved = DB::transaction(function () use ($template, $reviewer, $revision, $fields, $originalBytes, $disk, $path, $editing, &$previous) {
                $template = CreativeTemplate::lockForUpdate()->findOrFail($template->id);
                if (! $template->svgReadyForReview() || ! $template->invitation_type || (! $editing && $template->status === CreativeTemplate::STATUS_REJECTED)
                    || ($editing ? $template->editRevision() : $template->artworkRevision()) !== $revision) {
                    throw new InvitationException('تغيّر القالب. أعد فتح المراجعة قبل الحفظ.', 'CREATIVE_SVG_REVIEW_CHANGED');
                }
                if (! $disk->put($path, $originalBytes)) {
                    throw new InvitationException('تعذّر حفظ معاينة القالب.', 'CREATIVE_SVG_STORAGE');
                }
                $previous = $template->image_path;
                $template->update(['image_path' => $path, 'editable_text' => $fields]);

                return ! $editing && $template->status === CreativeTemplate::STATUS_PENDING
                    ? $this->creatives->approve($template, $reviewer) : $template;
            });
        } catch (\Throwable $error) {
            $disk->delete($path);
            throw $error;
        }
        if ($previous && str_starts_with($previous, 'creative-templates/svg/')) {
            $disk->delete($previous);
        }

        return $saved;
    }

    public function card(CreativeTemplate $template, array $values, ?UploadedFile $image): string
    {
        $disk = Storage::disk('public');
        $edited = false;
        foreach ($template->editable_text as $key => $field) {
            if (array_key_exists($key, $values) && trim((string) $values[$key]) !== $field['text']) {
                $edited = true;
                break;
            }
        }
        if ($edited && ! $image) {
            throw new InvitationException('افتح محرّر كتابة القالب وطبّق المعاينة لحفظ التعديلات قبل الإرسال.', 'CREATIVE_SVG_PREVIEW_REQUIRED');
        }
        $bytes = $edited ? $this->png($template, $image) : $disk->get($template->image_path);
        if ($bytes === null) {
            throw new InvitationException('تعذّر تحميل صورة القالب.', 'CREATIVE_SVG_STORAGE');
        }
        $path = 'notifications/cards/svg_'.hash('sha256', $bytes).'.png';
        if (! $disk->exists($path) && ! $disk->put($path, $bytes)) {
            throw new InvitationException('تعذّر حفظ صورة الدعوة.', 'CREATIVE_SVG_STORAGE');
        }

        return $path;
    }

    private function fields(CreativeTemplate $template, array $selection): array
    {
        $available = $template->svg_inspection['fields'] ?? [];
        $fields = [];
        foreach ($selection as $key => $field) {
            if (! isset($available[$key])) {
                throw ValidationException::withMessages(['fields' => 'اختر الحقول الموجودة في ملف SVG.']);
            }
            $field = Validator::make($field, [
                'label' => 'required|string|max:60',
                'sample' => 'required|string|max:255',
                'x' => 'required|numeric|between:0,100', 'y' => 'required|numeric|between:0,100',
                'width' => 'required|numeric|between:.000001,100', 'height' => 'required|numeric|between:.000001,100',
            ])->validate();
            $field['label'] = trim($field['label']);
            $field['text'] = $available[$key];
            if ($field['label'] === '' || trim($field['sample']) === '' || trim($field['sample']) === $field['text']
                || $field['x'] + $field['width'] > 100.001 || $field['y'] + $field['height'] > 100.001) {
                throw ValidationException::withMessages(['fields' => 'حدّد اسم الحقل وجرّب نصًا بديلًا داخل مساحة التصميم.']);
            }
            unset($field['sample']);
            $fields[$key] = $field;
        }

        return $fields;
    }

    private function png(CreativeTemplate $template, UploadedFile $file): string
    {
        $bytes = $file->get();
        $info = @getimagesizefromstring($bytes);
        if (! $info || $info['mime'] !== 'image/png'
            || $info[0] !== $template->svg_inspection['width'] || $info[1] !== $template->svg_inspection['height']
            || ! @imagecreatefromstring($bytes)) {
            throw new InvitationException('تعذّر تجهيز PNG بنفس أبعاد التصميم الأصلي.', 'CREATIVE_SVG_DIMENSIONS');
        }

        return $bytes;
    }
}
