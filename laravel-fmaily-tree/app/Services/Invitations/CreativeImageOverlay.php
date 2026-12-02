<?php

namespace App\Services\Invitations;

use App\Exceptions\InvitationException;
use GdImage;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class CreativeImageOverlay
{
    public const MAX_IMAGES = 6;

    private const IMAGE_RULES = 'image|mimes:jpg,jpeg,png,webp|max:4096|dimensions:max_width=4096,max_height=4096';

    public const RULES = [
        'image_overlay' => 'sometimes|array:image,x,y,size|prohibits:design_mode,text_layout,image_overlays',
        'image_overlay.image' => 'required_with:image_overlay|'.self::IMAGE_RULES,
        'image_overlay.x' => 'required_with:image_overlay|numeric|between:0,100',
        'image_overlay.y' => 'required_with:image_overlay|numeric|between:0,100',
        'image_overlay.size' => 'required_with:image_overlay|numeric|between:5,100',
        'image_overlays' => 'sometimes|array|list|min:1|max:'.self::MAX_IMAGES.'|prohibits:design_mode,text_layout',
        'image_overlays.*' => 'required|array:image,x,y,size',
        'image_overlays.*.image' => 'required|'.self::IMAGE_RULES,
        'image_overlays.*.x' => 'required|numeric|between:0,100',
        'image_overlays.*.y' => 'required|numeric|between:0,100',
        'image_overlays.*.size' => 'required|numeric|between:5,100',
    ];

    public static function editorRules(): array
    {
        return [
            'image_overlays.*' => 'required|array:image,source,x,y,size',
            'image_overlays.*.image' => 'required_without:image_overlays.*.source|prohibits:image_overlays.*.source|'.self::IMAGE_RULES,
            'image_overlays.*.source' => 'required_without:image_overlays.*.image|integer|between:0,'.(self::MAX_IMAGES - 1),
        ] + self::RULES;
    }

    public static function layers(array $validated): ?array
    {
        return $validated['image_overlays'] ?? (isset($validated['image_overlay']) ? [$validated['image_overlay']] : null);
    }

    public static function resolve(array $overlays, ?array $layers): array
    {
        foreach ($overlays as &$overlay) {
            if (isset($overlay['source'])) {
                $overlay['path'] = $layers['items'][$overlay['source']]['path']
                    ?? throw new InvitationException('إحدى الصور المضافة لم تعد متاحة. افتح التصميم مجددًا.', 'CREATIVE_IMAGE_UNAVAILABLE');
            }
        }

        return $overlays;
    }

    public static function compose(string $original, array $overlays, ?array &$regions = null): string
    {
        $base = CreativeArtworkText::decodeImage($original);
        if (! $base) {
            throw new InvitationException('تعذّر قراءة صورة التصميم.', 'CREATIVE_IMAGE_INVALID');
        }
        imagepalettetotruecolor($base);
        imagealphablending($base, true);
        imagesavealpha($base, true);
        foreach ($overlays as $overlay) {
            $region = self::placeImage($base, $overlay);
            if ($regions !== null) {
                $regions[] = $region;
            }
        }

        ob_start();
        try {
            if (! imagepng($base)) {
                throw new InvitationException('تعذّر تجهيز صورة التصميم.', 'CREATIVE_OVERLAY_FAILED');
            }

            return ob_get_contents();
        } finally {
            ob_end_clean();
        }
    }

    public static function storeLayers(string $original, array $overlays, array $regions): array
    {
        $layers = ['items' => []];
        try {
            $layers['base'] = self::storeLayer($original);
            foreach ($overlays as $index => $overlay) {
                $layers['items'][] = [
                    'path' => self::storeLayer(self::layerBytes($overlay)),
                    'x' => (float) $overlay['x'], 'y' => (float) $overlay['y'], 'size' => (float) $overlay['size'],
                    'region' => $regions[$index],
                ];
            }
        } catch (\Throwable $error) {
            Storage::disk('public')->delete(self::paths($layers));
            throw $error;
        }

        return $layers;
    }

    public static function paths(?array $layers): array
    {
        return array_values(array_filter([$layers['base'] ?? null, ...array_column($layers['items'] ?? [], 'path')]));
    }

    private static function storeLayer(string $bytes): string
    {
        $info = getimagesizefromstring($bytes);
        $path = 'creative-templates/layers/'.Str::uuid().image_type_to_extension($info[2]);
        if (! Storage::disk('public')->put($path, $bytes)) {
            throw new InvitationException('تعذّر حفظ إحدى صور التصميم.', 'CREATIVE_IMAGE_STORAGE');
        }

        return $path;
    }

    private static function layerBytes(array $overlay): string
    {
        return isset($overlay['image']) ? $overlay['image']->get() : (
            Storage::disk('public')->get($overlay['path'])
                ?? throw new InvitationException('إحدى الصور المضافة غير متاحة.', 'CREATIVE_IMAGE_UNAVAILABLE')
        );
    }

    private static function placeImage(GdImage $base, array $overlay): array
    {
        $image = CreativeArtworkText::decodeImage(self::layerBytes($overlay));
        if (! $image) {
            throw new InvitationException('تعذّر قراءة إحدى صور التصميم.', 'CREATIVE_IMAGE_INVALID');
        }

        $side = min(imagesx($base), imagesy($base)) * $overlay['size'] / 100;
        $scale = $side / max(imagesx($image), imagesy($image));
        $width = max(1, (int) round(imagesx($image) * $scale));
        $height = max(1, (int) round(imagesy($image) * $scale));
        $x = (int) round((imagesx($base) - $side) * $overlay['x'] / 100 + ($side - $width) / 2);
        $y = (int) round((imagesy($base) - $side) * $overlay['y'] / 100 + ($side - $height) / 2);

        $resized = imagecreatetruecolor($width, $height);
        if (! $resized) {
            throw new InvitationException('تعذّر تجهيز الصورة المضافة.', 'CREATIVE_OVERLAY_FAILED');
        }
        imagealphablending($resized, false);
        if (! imagecopyresampled($resized, $image, 0, 0, 0, 0, $width, $height, imagesx($image), imagesy($image))
            || ! imagecopy($base, $resized, $x, $y, 0, 0, $width, $height)) {
            throw new InvitationException('تعذّر إضافة الصورة إلى التصميم.', 'CREATIVE_OVERLAY_FAILED');
        }

        return [
            'x' => $x / imagesx($base) * 100, 'y' => $y / imagesy($base) * 100,
            'width' => $width / imagesx($base) * 100, 'height' => $height / imagesy($base) * 100,
        ];
    }
}
