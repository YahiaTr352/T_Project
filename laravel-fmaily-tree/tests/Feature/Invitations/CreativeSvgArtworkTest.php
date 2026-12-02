<?php

namespace Tests\Feature\Invitations;

use App\Models\CreativeTemplate;
use App\Models\Notification;
use App\Models\Person;
use App\Models\User;
use App\Services\SiteMobileAccessToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class CreativeSvgArtworkTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['invitations.delivery_enabled' => false, 'site.password_protection_enabled' => false]);
        Queue::fake();
        Http::preventStrayRequests();
        Storage::fake('local');
        Storage::fake('public');
    }

    public function test_editable_svg_can_be_reviewed_and_sent_from_the_website(): void
    {
        $member = $this->identity();
        $this->get('/invitations/creatives')->assertOk()->assertSee('accept=".jpg,.jpeg,.png,.webp,.svg,image/svg+xml"', false);
        $this->upload('ملف الدعوة', '<style>.name{font-family:Tajawal;fill:#990033}</style>
            <rect width="800" height="420" fill="#ffe5c8"/><text class="name" x="380" y="250" text-anchor="middle"><tspan>أحمد محمد</tspan></text>');
        $template = CreativeTemplate::sole();
        $this->assertSame('pending', $template->status);
        $this->assertSame(800, $template->svg_inspection['width']);
        $this->assertSame(['Tajawal'], $template->svg_inspection['fonts']);
        Storage::disk('local')->assertExists($template->svg_path);
        Storage::disk('public')->assertMissing($template->svg_path);
        $this->getJson("/invitations/creatives/{$template->id}/svg-source")->assertNotFound();

        $this->editor();
        $review = "/dashboard/creative-templates/{$template->id}/svg";
        $this->get($review)->assertOk()->assertSee('معاينة النص البديل');
        $this->getJson($review.'/source')->assertOk()->assertJsonPath('fields.creative_text_1', 'أحمد محمد');
        $this->postJson("/dashboard/creative-templates/{$template->id}/approve")
            ->assertUnprocessable()->assertJsonPath('code', 'CREATIVE_SVG_REVIEW_REQUIRED');
        $fields = ['creative_text_1' => ['label' => 'اسم المدعو', 'sample' => 'سارة', 'x' => 20, 'y' => 40, 'width' => 50, 'height' => 8]];
        $this->postJson($review, [
            'fields' => $fields, 'original' => $this->png(), 'preview' => $this->png(0xe8d5bf, 20),
        ])->assertUnprocessable();
        $this->postJson($review, [
            'fields' => $fields, 'original' => $this->png(), 'preview' => $this->png(0xe8d5bf),
        ])->assertOk();
        $template->refresh();
        $this->assertSame('approved', $template->status);
        Storage::disk('public')->assertExists($template->image_path);
        $this->get('/dashboard/creative-templates?status=approved')->assertOk()
            ->assertSee('href="/dashboard/creative-templates/'.$template->id.'/edit" class="btn btn-primary btn-sm"', false);
        $this->get("/dashboard/creative-templates/{$template->id}/edit")->assertOk()
            ->assertSee('href="'.$review.'?editing=1"', false);

        $recipient = $this->identity();
        $this->identity($member);
        $this->get('/invitations/send')->assertOk()->assertSee('data-svg-source=', false)->assertSee('اسم المدعو');
        $this->getJson("/invitations/creatives/{$template->id}/svg-source")->assertOk()
            ->assertJsonPath('revision', $template->artworkRevision());
        $this->getJson('/api/v1/invitations/creatives')->assertJsonCount(0, 'data.templates');
        $this->getJson('/api/v1/invitations/creatives/mine')->assertJsonCount(0, 'data.templates');

        $params = [
            'creative_id' => $template->id, 'template_key' => 'greeting',
            'creative_edit_source' => $template->artworkRevision(),
            'template_vars' => ['creative_text_1' => 'سارة'],
        ];
        $this->postJson('/invitations/preview-message', $params)->assertUnprocessable();
        $this->postJson('/invitations/preview-message', $params + ['svg_card' => $this->png(0xe8d5bf, 20)])->assertUnprocessable();
        $cardBytes = $this->png(0xe8d5bf)->get();
        $preview = $this->postJson('/invitations/preview-message', $params + ['svg_card' => $this->png(0xe8d5bf)])
            ->assertOk()->json('web_card_image_url');
        $this->post('/invitations/send', $params + [
            'svg_card' => $this->png(0xe8d5bf), 'channels' => ['push'], 'recipient_type' => 'persons', 'person_ids' => [$recipient->id],
        ])->assertRedirect(route('invitations.logs'));
        $path = Notification::where('person_id', $member->id)->sole()->media_path;
        $this->assertStringEndsWith($path, $preview);
        $this->assertSame($cardBytes, Storage::disk('public')->get($path));
    }

    public function test_converted_svg_and_missing_fonts_show_review_warnings(): void
    {
        $this->identity();
        $png = base64_encode($this->png()->get());
        $this->upload('صورة محولة', '<image x="0" y="0" width="800" height="420" href="data:image/png;base64,'.$png.'"/>');
        $this->upload('خط مفقود', '<text font-family="Missing Family, serif">النص</text>');
        $this->upload('وزن خط مفقود', '<g style="font-family:Tajawal;font-weight:600"><text y="20">النص</text></g>');
        $this->get('/invitations/creatives')->assertOk()->assertSee('ما في نص قابل للتعديل')->assertSee('الخط الأصلي غير متاح');

        $this->editor();
        $this->get('/dashboard/creative-templates')->assertOk()->assertSee('ما في نص قابل للتعديل')
            ->assertSee('Missing Family')->assertSee('وزن الخط أو نمطه غير متاح');
        foreach (CreativeTemplate::all() as $template) {
            $this->postJson("/dashboard/creative-templates/{$template->id}/approve")->assertUnprocessable();
        }
        $this->postJson('/dashboard/creative-templates', [
            'image' => $this->svg('<image href="https://example.test/image.png"/>'), 'invitation_type' => 'greeting', 'design_mode' => 'svg',
        ])->assertUnprocessable()->assertJsonPath('message', 'ضمّن صور الخلفية داخل ملف SVG وأزل الروابط الخارجية قبل الرفع.');
        $this->assertDatabaseCount('creative_templates', 3);
    }

    public function test_member_prepares_fields_on_the_original_image_in_the_web_editor(): void
    {
        $member = $this->identity();
        $page = $this->get('/invitations/creatives')->assertOk()->assertSee('فتح محرّر المتغيّرات')
            ->assertSee('تغيير حجم الخط')->assertDontSee('قالب قابل للتخصيص')
            ->assertDontSee('نص بديل للمعاينة')->assertDontSee('استبدال الكتابة المطبوعة');
        $page->assertDontSee('name="design_mode"', false);
        $source = fn () => $this->rasterDesign();
        $layout = [
            ['id' => 1, 'label' => 'اسم المدعو', 'text' => 'أحمد', 'sample' => 'سارة', 'x' => 10, 'y' => 40,
                'width' => 42, 'height' => 19, 'fontFamily' => 'amiri', 'fontSize' => 5, 'bold' => false,
                'alignment' => 'center', 'color' => '#213529', 'replacePrinted' => true],
            ['id' => 2, 'label' => 'المكان', 'text' => 'القاعة', 'sample' => 'الورد', 'x' => 52, 'y' => 67,
                'width' => 39, 'height' => 25, 'fontFamily' => 'tajawal', 'fontSize' => 5, 'bold' => true,
                'alignment' => 'center', 'color' => '#16463b', 'replacePrinted' => false],
        ];
        $fields = json_encode($layout);
        $preview = $this->postJson('/invitations/creatives/field-preview', ['image' => $source(), 'fields' => $fields])->assertOk()->json();
        $this->assertStringStartsWith('data:image/png;base64,', $preview['design']);
        $this->assertStringStartsWith('data:image/png;base64,', $preview['image']);
        $this->assertNotSame($preview['design'], $preview['image']);
        $original = imagecreatefromstring($source()->get());
        $mockup = imagecreatefromstring(base64_decode(explode(',', $preview['image'], 2)[1]));
        $this->assertSame([1300, 840], [imagesx($mockup), imagesy($mockup)]);
        $this->assertSame(imagecolorat($original, 45, 112), imagecolorat($mockup, 45, 112));
        $this->assertSame(imagecolorat($original, 925, 765), imagecolorat($mockup, 925, 765));
        $this->assertNotSame(imagecolorat($original, 162, 425), imagecolorat($mockup, 162, 425));
        $this->assertDatabaseCount('creative_templates', 0);

        $form = ['image' => $source(), 'fields' => $fields, 'invitation_type' => 'greeting', 'publication_consent' => 1];
        $this->postJson('/invitations/creatives', $form)->assertUnprocessable()->assertJsonPath('code', 'CREATIVE_ARTWORK_PREVIEW_REQUIRED');
        $tampered = $layout;
        $tampered[0]['color'] = '#ffffff';
        $this->postJson('/invitations/creatives', array_replace($form, ['fields' => json_encode($tampered), 'proof' => $preview['proof']]))
            ->assertUnprocessable()->assertJsonPath('code', 'CREATIVE_ARTWORK_PREVIEW_REQUIRED');
        $this->identity();
        $this->postJson('/invitations/creatives', $form + ['proof' => $preview['proof']])->assertUnprocessable();
        $this->identity($member);
        $this->postJson('/invitations/creatives', $form + ['proof' => $preview['proof']])->assertCreated();
        $template = CreativeTemplate::sole();
        $this->assertSame('pending', $template->status);
        $this->assertSame(CreativeTemplate::MODE_WEB_ARTWORK, $template->designMode());
        $this->assertSame($source()->get(), Storage::disk('public')->get($template->image_path));
        $this->assertSame('المكان', $template->editable_text['creative_text_2']['label']);

        $this->editor();
        $this->get('/dashboard/creative-templates')->assertOk()
            ->assertSee('data-visual-preview-fields=', false)->assertSee('data-visual-preview-regions', false)->assertSee('اسم المدعو');
        $this->postJson("/dashboard/creative-templates/{$template->id}/approve")->assertOk();
        $this->identity($member);
        $this->get('/invitations/send')->assertOk()->assertSee('اسم المدعو')->assertSee('data-prepared-artwork="true"', false);
        $this->getJson('/api/v1/invitations/creatives')->assertJsonCount(0, 'data.templates');
        $request = [
            'creative_id' => $template->id, 'template_key' => 'greeting',
            'creative_edit_source' => $template->artworkRevision(),
            'template_vars' => ['creative_text_1' => 'سارة', 'creative_text_2' => 'الورد'],
        ];
        $this->postJson('/invitations/preview-artwork', $request)->assertOk()->assertJsonPath('artwork_image', $preview['image']);
        $recipient = $this->identity();
        $this->identity($member);
        $this->post('/invitations/send', $request + [
            'channels' => ['push'], 'recipient_type' => 'persons', 'person_ids' => [$recipient->id],
        ])->assertRedirect(route('invitations.logs'));
        $sent = Notification::where('person_id', $member->id)->sole()->media_path;
        $this->assertSame('data:image/png;base64,'.base64_encode(Storage::disk('public')->get($sent)), $preview['image']);
    }

    public function test_web_member_can_preview_and_submit_a_field_with_one_text_value(): void
    {
        $this->identity();
        $fields = json_encode([[
            'id' => 1, 'label' => 'اسم المدعو', 'text' => 'أحمد', 'x' => 22.15, 'y' => 30.32,
            'width' => 35.21, 'height' => 16.16, 'fontFamily' => 'amiri', 'fontSize' => 4, 'bold' => false,
            'alignment' => 'center', 'color' => '#123456',
        ]]);
        $preview = $this->postJson('/invitations/creatives/field-preview', [
            'image' => $this->png(), 'fields' => $fields,
        ])->assertOk()->assertJsonMissingPath('image')->json();
        $this->assertStringStartsWith('data:image/png;base64,', $preview['design']);
        $this->postJson('/invitations/creatives', [
            'image' => $this->png(), 'fields' => $fields, 'proof' => $preview['proof'],
            'invitation_type' => 'greeting', 'publication_consent' => 1,
        ])->assertCreated();

        $template = CreativeTemplate::sole();
        $field = $template->editable_text['creative_text_1'];
        $this->assertSame('أحمد', $field['text']);
        $this->assertFalse($field['replacePrinted']);
        $this->assertSame(url('storage/'.$template->image_path), $template->image_url);
        $this->assertSame(
            Storage::disk('public')->get($template->image_path),
            Storage::disk('public')->get($template->editable_image_path),
        );
    }

    public function test_member_can_submit_an_image_without_adding_fields(): void
    {
        $this->identity();
        $this->postJson('/invitations/creatives', [
            'image' => $this->png(), 'invitation_type' => 'greeting', 'publication_consent' => 1,
        ])->assertCreated();
        $template = CreativeTemplate::sole();
        $this->assertNull($template->editable_text);
        $this->editor();
        $this->postJson("/dashboard/creative-templates/{$template->id}/approve")->assertOk();
        $this->get('/invitations/send')->assertOk()->assertSee('data-prepared-artwork="false"', false);
    }

    public function test_admin_can_preview_fields_before_uploading_and_approving_an_image(): void
    {
        $member = $this->identity();
        $fields = json_encode([[
            'id' => 1, 'label' => 'اسم المدعو', 'text' => 'أحمد', 'x' => 51.44, 'y' => 30.32,
            'width' => 35.21, 'height' => 16.16, 'fontFamily' => 'amiri', 'fontSize' => 4, 'bold' => false,
            'alignment' => 'center', 'color' => '#123456',
        ]]);
        $memberProof = $this->postJson('/invitations/creatives/field-preview', [
            'image' => $this->png(), 'fields' => $fields,
        ])->assertOk()->json('proof');

        $this->editor();
        $this->get('/dashboard/creative-templates')->assertOk()
            ->assertSee('data-admin-upload', false)
            ->assertSee('data-preview-url="/dashboard/creative-templates/field-preview"', false)
            ->assertSee('id="creativeFieldEditor"', false)
            ->assertSee('فتح محرّر المتغيّرات')
            ->assertDontSee('data-creative-design-mode', false);
        $preview = $this->postJson('/dashboard/creative-templates/field-preview', [
            'image' => $this->png(), 'fields' => $fields,
        ])->assertOk()->assertJsonMissingPath('image')->json();
        $this->assertStringStartsWith('data:image/png;base64,', $preview['design']);
        $this->assertDatabaseCount('creative_templates', 0);

        $payload = ['fields' => $fields, 'invitation_type' => 'greeting', 'name' => 'قالب من الإدارة'];
        $this->postJson('/dashboard/creative-templates', $payload + ['image' => $this->png(), 'proof' => $memberProof])
            ->assertUnprocessable()->assertJsonPath('code', 'CREATIVE_ARTWORK_PREVIEW_REQUIRED');
        $this->postJson('/dashboard/creative-templates', $payload + ['image' => $this->png(0xffffff), 'proof' => $preview['proof']])
            ->assertUnprocessable()->assertJsonPath('code', 'CREATIVE_ARTWORK_PREVIEW_REQUIRED');
        $id = $this->postJson('/dashboard/creative-templates', $payload + ['image' => $this->png(), 'proof' => $preview['proof']])
            ->assertCreated()->assertJsonPath('data.template.editable_text_fields.0.x', 51.44)->json('data.template.id');

        $template = CreativeTemplate::findOrFail($id);
        $this->assertSame(CreativeTemplate::STATUS_APPROVED, $template->status);
        $this->assertNull($template->uploaded_by);
        Storage::disk('public')->assertExists($template->editable_image_path);
        $edit = "/dashboard/creative-templates/{$id}/edit";
        $this->get('/dashboard/creative-templates?status=approved&source=admin')
            ->assertOk()->assertSee('data-visual-preview-fields=', false)->assertSee('اسم المدعو')
            ->assertSee('href="'.$edit.'" class="btn btn-primary btn-sm"', false);
        $this->get($edit)->assertOk()->assertSee('data-saved-source="'.$edit.'/image"', false)
            ->assertSee('id="visualUploadModal"', false)
            ->assertSee('id="submissionImage"', false)
            ->assertSee('value="قالب من الإدارة"', false)
            ->assertSee('id="creativeSavedFields"', false)
            ->assertViewHas('fields', $template->editable_text);
        $this->get($edit.'/image')->assertOk();

        $updatedFields = json_decode($fields, true);
        $overflowingText = str_repeat('سارة ', 12).'سارة';
        $updatedFields[0]['text'] = $overflowingText;
        $updatedFields[0]['x'] = 40;
        $updatedFields[0]['height'] = 2;
        $updatedFields[0]['fontSize'] = 21.3;
        $metadata = ['name' => 'قالب معدّل', 'invitation_type' => 'greeting'];
        $updated = $metadata + ['fields' => json_encode($updatedFields), 'revision' => $template->editRevision()];
        $this->postJson($edit, $updated)->assertOk()
            ->assertJsonPath('redirect_url', '/dashboard/creative-templates?status=approved');
        $saved = $template->fresh();
        $this->assertSame(CreativeTemplate::MODE_WEB_ARTWORK, $saved->designMode());
        $this->assertSame(CreativeTemplate::STATUS_APPROVED, $saved->status);
        $this->assertSame($overflowingText, $saved->editable_text['creative_text_1']['text']);
        $this->assertEquals(21.3, $saved->editable_text['creative_text_1']['fontSize']);
        $this->assertEquals(40, $saved->editable_text['creative_text_1']['x']);
        $this->get($edit)->assertOk()->assertViewHas('fields', $saved->editable_text);
        $this->assertSame($template->image_path, $saved->image_path);
        $this->assertDatabaseCount('creative_templates', 1);
        Storage::disk('public')->assertMissing($template->editable_image_path)->assertExists($saved->editable_image_path);
        $this->postJson($edit, $updated)->assertConflict();

        $this->identity($member);
        $this->getJson('/api/v1/invitations/creatives?editable_only=1&member_fields=1')
            ->assertOk()->assertJsonPath('data.templates.0.id', $id)
            ->assertJsonPath('data.templates.0.editable_text_fields.0.default_text', $overflowingText);

        $this->editor();
        $renamed = ['name' => 'تصميم الزفاف', 'invitation_type' => 'wedding'];
        $this->postJson($edit, $renamed + ['revision' => $saved->editRevision()])->assertOk();
        $reclassified = $saved->fresh();
        $this->assertSame($renamed['name'], $reclassified->name);
        $this->assertSame($renamed['invitation_type'], $reclassified->invitation_type);
        $this->assertSame($saved->editable_text, $reclassified->editable_text);
        $clear = $renamed + ['fields' => '[]', 'revision' => $reclassified->editRevision()];
        $this->postJson($edit, $clear)->assertOk();
        $this->assertNull($template->fresh()->editable_text);
        Storage::disk('public')->assertMissing($saved->editable_image_path);
    }

    public function test_admin_upload_detects_svg_without_choosing_a_mode(): void
    {
        $this->editor();
        $redirect = $this->postJson('/dashboard/creative-templates', [
            'image' => $this->svg('<text x="100" y="80" font-family="Tajawal" font-size="28">النص</text>'),
            'invitation_type' => 'greeting',
        ])->assertCreated()->json('data.redirect_url');

        $template = CreativeTemplate::sole();
        $this->assertSame(CreativeTemplate::MODE_SVG, $template->designMode());
        $this->assertSame(CreativeTemplate::STATUS_PENDING, $template->status);
        $this->assertSame(route('dashboard.creatives.svg.edit', $template, absolute: false), $redirect);
    }

    public function test_multiple_images_are_composed_on_dashboard_upload_edit_and_member_submissions(): void
    {
        $this->identity();
        $overlay = fn (int $color, int $x) => ['image' => $this->png($color), 'x' => $x, 'y' => 50, 'size' => 50];
        $payload = fn () => [
            'image' => $this->png(), 'image_overlays' => [$overlay(0x12882e, 0), $overlay(0x982a20, 100)],
            'invitation_type' => 'greeting', 'publication_consent' => 1,
        ];
        $this->postJson('/api/v1/invitations/creatives/field-preview', [
            'image' => $this->png(), 'image_overlay' => $overlay(0x12882e, 50), 'fields' => '[]',
        ])->assertOk();
        $preview = $this->postJson('/api/v1/invitations/creatives/field-preview', $payload() + ['fields' => '[]'])
            ->assertOk()->json('data');
        $this->postJson('/api/v1/invitations/creatives', array_replace($payload(), [
            'image_overlays' => [$overlay(0x12882e, 0), $overlay(0x982a20, 70)],
        ]) + [
            'fields' => '[]', 'proof' => $preview['proof'],
        ])->assertUnprocessable();
        $mobileId = $this->postJson('/api/v1/invitations/creatives', $payload() + [
            'fields' => '[]', 'proof' => $preview['proof'],
        ])->assertCreated()->json('data.template.id');
        $this->get('/invitations/creatives')->assertOk()->assertSee('إضافة صورة')->assertSee('data-overlay-resize', false);
        $this->postJson('/invitations/creatives', $payload() + ['name' => 'صورة الموقع'])->assertCreated();

        $this->editor();
        $this->get('/dashboard/creative-templates')->assertOk()->assertSee('إضافة صورة')->assertSee('data-overlay-resize', false);
        $adminId = $this->postJson('/dashboard/creative-templates', $payload())
            ->assertCreated()->json('data.template.id');
        foreach ([$mobileId, $adminId, CreativeTemplate::where('name', 'صورة الموقع')->sole()->id] as $id) {
            $template = CreativeTemplate::findOrFail($id);
            $image = imagecreatefromstring(Storage::disk('public')->get($template->image_path));
            $this->assertSame(0x12882e, imagecolorat($image, 100, 210));
            $this->assertSame(0x982a20, imagecolorat($image, 700, 210));
            $this->assertSame(0xffe5c8, imagecolorat($image, 0, 0));
        }

        $original = CreativeTemplate::findOrFail($adminId);
        $edit = "/dashboard/creative-templates/{$adminId}/edit";
        $this->get($edit)->assertOk()->assertSee('إضافة صورة')->assertSee('استبدال الصورة')
            ->assertSee('id="creativeOverlaySettings" class="creative-editor-overlay-settings" hidden', false)
            ->assertSee('المتغيّرات والصور المضافة')
            ->assertSeeInOrder([
                '<div class="creative-editor-toolbar"', 'id="creativeZoom"', 'class="creative-editor-actions"',
                'id="creativeAddToggle"', 'id="creativeElementToggle"', 'class="creative-editor-legend"',
                'id="creativeCanvasScroll"', '<aside class="creative-editor-inspector"',
            ], false)
            ->assertSee('aria-controls="creativeAddPanel" aria-expanded="false"', false)
            ->assertSee('id="creativeAddPanel" class="creative-editor-popup" hidden', false)
            ->assertSee('aria-controls="creativeElementPanel" aria-expanded="false" disabled', false)
            ->assertSee('id="creativeElementPanel" class="creative-editor-popup creative-editor-elements" hidden', false)
            ->assertDontSee('id="creativeImageList"', false)->assertDontSee('id="creativeFieldList"', false);
        $this->postJson($edit, [
            'name' => 'تصميم محدث', 'invitation_type' => 'greeting', 'revision' => $original->editRevision(),
            'image_overlays' => [$overlay(0x982a20, 50), $overlay(0x12882e, 55)],
        ])->assertOk();
        $saved = $original->fresh();
        $this->assertSame(CreativeTemplate::STATUS_APPROVED, $saved->status);
        Storage::disk('public')->assertMissing($original->image_path);
        $image = imagecreatefromstring(Storage::disk('public')->get($saved->image_path));
        $this->assertSame(0x982a20, imagecolorat($image, 300, 210));
        $this->assertSame(0x12882e, imagecolorat($image, 400, 210));
    }

    public function test_shared_edit_form_can_replace_designs_without_changing_their_review_status(): void
    {
        $this->editor();
        foreach ([CreativeTemplate::STATUS_PENDING, CreativeTemplate::STATUS_REJECTED] as $status) {
            $path = $this->png()->store('creative-templates', 'public');
            $template = CreativeTemplate::create([
                'name' => 'التصميم الأصلي', 'image_path' => $path, 'invitation_type' => 'greeting',
                'status' => $status, 'design_mode' => CreativeTemplate::MODE_READY,
            ])->refresh();
            $edit = "/dashboard/creative-templates/{$template->id}/edit";
            $this->get('/dashboard/creative-templates?status='.$status)->assertOk()->assertSee('href="'.$edit.'"', false);
            $this->get($edit)->assertOk()->assertSee('value="التصميم الأصلي"', false)
                ->assertSee('value="greeting" selected', false)
                ->assertSee('name="revision" value="'.$template->editRevision().'"', false)
                ->assertSee('حفظ التعديلات');

            $replacement = $this->png(0xfefef0);
            $this->postJson($edit, [
                'name' => 'التصميم المعدّل', 'invitation_type' => 'wedding',
                'revision' => $template->editRevision(), 'image' => $replacement,
            ])->assertOk()->assertJsonPath('redirect_url', '/dashboard/creative-templates?status='.$status);
            $template->refresh();
            $this->assertSame($status, $template->status);
            $this->assertSame('التصميم المعدّل', $template->name);
            $this->assertSame('wedding', $template->invitation_type);
            Storage::disk('public')->assertMissing($path)->assertExists($template->image_path);
        }
    }

    public function test_saved_layers_can_be_reopened_and_personal_edits_only_change_the_sent_invitation(): void
    {
        $sender = $this->identity();
        $recipient = $this->identity();
        $this->editor();
        $image = ['image' => $this->png(0x12882e), 'x' => 0, 'y' => 50, 'size' => 50];
        $id = $this->postJson('/dashboard/creative-templates', [
            'image' => $this->png(), 'image_overlays' => [$image], 'invitation_type' => 'greeting',
        ])->assertCreated()->json('data.template.id');
        $template = CreativeTemplate::findOrFail($id);
        Storage::disk('public')->assertExists($template->image_layers['base']);
        Storage::disk('public')->assertExists($template->image_layers['items'][0]['path']);
        $this->get('/dashboard/creative-templates?status=approved')->assertOk()->assertSee('صورة مضافة')
            ->assertSee('data-image-layer', false);
        $adminEdit = "/dashboard/creative-templates/{$id}/edit";
        $this->get($adminEdit)->assertOk()->assertSee('id="creativeSavedImages"', false);
        $this->assertSame(Storage::disk('public')->get($template->image_layers['base']), $this->get($adminEdit.'/image')->streamedContent());

        $field = [
            'id' => 1, 'label' => 'حقل 1', 'text' => 'دعوة خاصة', 'x' => 35, 'y' => 35, 'width' => 25, 'height' => 15,
            'fontFamily' => 'tajawal', 'fontSize' => 4, 'bold' => false, 'alignment' => 'center', 'color' => '#122234',
        ];
        $second = array_replace($field, ['id' => 2, 'label' => 'حقل 2', 'text' => 'أهلاً بكم', 'y' => 43]);
        $fields = json_encode([$field, $second]);
        $this->postJson($adminEdit, [
            'name' => 'قالب بطبقات', 'invitation_type' => 'greeting', 'revision' => $template->editRevision(), 'fields' => $fields,
            'image_overlays' => [['source' => 0, 'x' => 10, 'y' => 50, 'size' => 50]],
        ])->assertOk();
        $published = $template->fresh();
        $this->assertCount(2, $published->editable_text);
        $this->assertEquals(10, $published->image_layers['items'][0]['x']);

        $this->identity($sender);
        $editor = "/invitations/creatives/{$id}/editor";
        $this->get('/invitations/send')->assertOk()->assertSee('data-personal-editor="'.$editor.'"', false)
            ->assertSeeInOrder(['id="personalCreativeDialog"', 'class="creative-editor-legend"', 'id="creativeCanvasScroll"'], false);
        $this->getJson($editor)->assertOk()->assertJsonPath('revision', $published->editRevision())
            ->assertJsonPath('images.0.position.x', 10)->assertJsonPath('fields.creative_text_1.text', 'دعوة خاصة');
        $personalFields = json_encode([array_replace($field, ['text' => 'دعوتي الشخصية']), $second]);
        $personalLayers = fn () => [
            ['source' => 0, 'x' => 0, 'y' => 50, 'size' => 50],
            ['image' => $this->png(0x982a20), 'x' => 100, 'y' => 50, 'size' => 50],
        ];
        $preview = $this->postJson($editor, [
            'revision' => $published->editRevision(), 'fields' => $personalFields, 'image_overlays' => $personalLayers(),
        ])->assertOk()->json('image');
        $params = [
            'creative_id' => $id, 'template_key' => 'greeting', 'personal_fields' => $personalFields,
            'personal_revision' => $published->editRevision(),
        ];
        $this->postJson('/invitations/preview-message', $params + ['image_overlays' => $personalLayers()])
            ->assertOk()->assertJsonPath('web_card_image_url', $preview);
        $this->post('/invitations/send', $params + [
            'image_overlays' => $personalLayers(), 'channels' => ['push'],
            'recipient_type' => 'persons', 'person_ids' => [$recipient->id],
        ])->assertRedirect(route('invitations.logs'));
        $card = Notification::where('person_id', $sender->id)->sole()->media_path;
        $this->assertSame($preview, 'data:image/png;base64,'.base64_encode(Storage::disk('public')->get($card)));
        $this->assertSame($published->getRawOriginal(), $template->fresh()->getRawOriginal());

        $this->identity($recipient);
        $this->getJson($editor)->assertOk()->assertJsonCount(1, 'images')
            ->assertJsonPath('fields.creative_text_1.text', 'دعوة خاصة');

        $this->editor();
        $this->postJson($adminEdit, [
            'name' => 'قالب بطبقات', 'invitation_type' => 'greeting', 'revision' => $published->editRevision(),
            'clear_image_overlays' => 1,
        ])->assertOk();
        $this->assertNull($template->fresh()->image_layers);
        Storage::disk('public')->assertMissing($published->image_layers['base']);
        Storage::disk('public')->assertMissing($published->image_layers['items'][0]['path']);
    }

    public function test_mobile_can_edit_saved_image_layers_of_a_template_without_changing_it(): void
    {
        $sender = $this->identity();
        $recipient = $this->identity();
        $this->identity($sender);
        $id = $this->postJson('/api/v1/invitations/creatives', [
            'image' => $this->png(), 'invitation_type' => 'greeting', 'publication_consent' => 1,
            'image_overlays' => [['image' => $this->png(0x167890), 'x' => 0, 'y' => 50, 'size' => 50]],
        ])->assertCreated()->json('data.template.id');
        $template = CreativeTemplate::findOrFail($id);
        $template->update(['status' => CreativeTemplate::STATUS_APPROVED]);
        $initial = $template->fresh();
        $editor = "/api/v1/invitations/creatives/{$id}/editor";
        $this->getJson('/api/v1/invitations/creatives?member_fields=1')->assertOk()->assertJsonCount(0, 'data.templates');
        $this->getJson('/api/v1/invitations/creatives?member_fields=1&layer_editor=1')
            ->assertOk()->assertJsonPath('data.templates.0.layer_editor_available', true);
        $seed = $this->getJson($editor)->assertOk()->assertJsonPath('data.images.0.source', 0)
            ->assertJsonPath('data.images.0.position.x', 0)->json('data');
        $this->assertSame('/storage/'.$initial->image_layers['base'], $seed['source']);
        $layers = [['source' => 0, 'x' => 100, 'y' => 50, 'size' => 40]];
        $preview = $this->postJson($editor, ['fields' => '[]', 'revision' => $seed['revision'], 'image_overlays' => $layers])
            ->assertOk()->json('data.design');
        $payload = [
            'creative_id' => $id, 'template_key' => 'greeting', 'personal_fields' => '[]',
            'personal_revision' => $seed['revision'], 'image_overlays' => $layers,
        ];
        $this->postJson('/api/v1/invitations/preview', $payload)->assertOk()
            ->assertJsonPath('data.card_image_url', $preview);
        $this->postJson('/api/v1/invitations/send', $payload + [
            'channels' => ['push'], 'recipient_type' => 'persons', 'person_ids' => [$recipient->id],
        ])->assertCreated();
        $path = Notification::where('person_id', $sender->id)->sole()->media_path;
        $this->assertSame($preview, 'data:image/png;base64,'.base64_encode(Storage::disk('public')->get($path)));
        $this->assertSame($initial->getRawOriginal(), $template->fresh()->getRawOriginal());
    }

    public function test_draft_svg_can_be_replaced_and_edited_without_being_approved(): void
    {
        $this->editor();
        $this->postJson('/dashboard/creative-templates', [
            'image' => $this->svg('<text x="100" y="80" font-family="Tajawal">قبل التعديل</text>'),
            'invitation_type' => 'greeting',
        ])->assertCreated();
        $template = CreativeTemplate::sole();
        $edit = "/dashboard/creative-templates/{$template->id}/edit";
        $review = "/dashboard/creative-templates/{$template->id}/svg";
        $svgPath = $template->svg_path;

        $this->postJson($edit, [
            'revision' => $template->editRevision(), 'name' => 'تصميم بديل', 'invitation_type' => 'greeting',
            'image' => $this->svg('<text x="100" y="80" font-family="Tajawal">بعد التعديل</text>'),
        ])->assertOk()->assertJsonPath('redirect_url', $review.'?editing=1');
        $template->refresh();
        Storage::disk('local')->assertMissing($svgPath)->assertExists($template->svg_path);
        $this->get($review.'?editing=1')->assertOk()->assertSee('حفظ القالب');

        $this->postJson($review.'?editing=1', [
            'revision' => $template->editRevision(),
            'fields' => ['creative_text_1' => ['label' => 'اسم المدعو', 'sample' => 'سارة', 'x' => 20, 'y' => 40, 'width' => 50, 'height' => 8]],
            'original' => $this->png(), 'preview' => $this->png(0xe8d5bf),
        ])->assertOk()->assertJsonPath('redirect_url', '/dashboard/creative-templates?status=pending');
        $this->assertSame(CreativeTemplate::STATUS_PENDING, $template->fresh()->status);
    }

    public function test_mobile_member_fields_are_reviewed_in_dashboard_and_can_be_used_in_the_app(): void
    {
        $member = $this->identity();
        $fields = [[
            'id' => 1, 'label' => 'اسم المدعو', 'text' => 'أحمد', 'x' => 51.44, 'y' => 30.32,
            'width' => 35.21, 'height' => 16.16, 'fontFamily' => 'amiri', 'fontSize' => 4, 'bold' => false,
            'alignment' => 'center', 'color' => '#123456',
        ]];
        $form = [
            'fields' => json_encode($fields), 'invitation_type' => 'greeting',
            'publication_consent' => 1,
        ];
        $preview = $this->postJson('/api/v1/invitations/creatives/field-preview', [
            'image' => $this->png(), 'fields' => $form['fields'],
        ])->assertOk()->assertJsonMissingPath('data.image')->json('data');
        $this->assertStringStartsWith('data:image/png;base64,', $preview['design']);
        $this->postJson('/api/v1/invitations/creatives', $form + ['image' => $this->png()])
            ->assertUnprocessable()->assertJsonPath('code', 'CREATIVE_ARTWORK_PREVIEW_REQUIRED');
        $this->postJson('/api/v1/invitations/creatives', $form + ['image' => $this->png(0xffffff), 'proof' => $preview['proof']])
            ->assertUnprocessable()->assertJsonPath('code', 'CREATIVE_ARTWORK_PREVIEW_REQUIRED');

        $id = $this->postJson('/api/v1/invitations/creatives', $form + ['image' => $this->png(), 'proof' => $preview['proof']])
            ->assertCreated()->assertJsonPath('data.template.status', 'pending')->json('data.template.id');
        $this->getJson('/api/v1/invitations/creatives/mine?member_fields=1')->assertOk()
            ->assertJsonPath('data.templates.0.editable_text_fields.0.x', 51.44);
        $this->getJson('/api/v1/invitations/creatives?member_fields=1')->assertOk()->assertJsonCount(0, 'data.templates');

        $this->editor();
        $this->get('/dashboard/creative-templates')->assertOk()
            ->assertSee('data-visual-preview-fields=', false)->assertSee('51.44')->assertSee('اسم المدعو');
        $this->postJson("/dashboard/creative-templates/{$id}/approve")->assertOk();
        $recipient = $this->identity();
        $this->identity($member);
        $this->getJson('/api/v1/invitations/creatives?editable_only=1&member_fields=1')->assertOk()
            ->assertJsonPath('data.templates.0.id', $id)
            ->assertJsonPath('data.templates.0.editable_text_fields.0.fontSize', 4)
            ->assertJsonPath('data.templates.0.editable_text_fields.0.default_text', 'أحمد');
        $this->getJson('/api/v1/invitations/creatives')->assertOk()->assertJsonCount(0, 'data.templates');

        $payload = [
            'creative_id' => $id, 'template_key' => 'greeting',
            'template_vars' => ['creative_text_1' => 'سارة'],
            'channels' => ['push'], 'recipient_type' => 'persons', 'person_ids' => [$recipient->id],
        ];
        $unstyled = $this->postJson('/api/v1/invitations/preview-artwork', $payload)->assertOk()->json('data.artwork_image');
        $payload['creative_text_styles'] = ['creative_text_1' => [
            'fontSize' => 7, 'color' => '#923acc', 'fontFamily' => 'tajawal', 'bold' => true, 'alignment' => 'left',
        ]];
        $rendered = $this->postJson('/api/v1/invitations/preview-artwork', $payload)->assertOk()->json('data.artwork_image');
        $this->assertStringStartsWith('data:image/png;base64,', $rendered);
        $this->assertNotSame($preview['design'], $rendered);
        $this->assertNotSame($unstyled, $rendered);
        $this->postJson('/api/v1/invitations/send', $payload)->assertCreated();
        $sent = Notification::where('person_id', $member->id)->sole()->media_path;
        $this->assertSame($rendered, 'data:image/png;base64,'.base64_encode(Storage::disk('public')->get($sent)));
    }

    private function identity(?Person $person = null): Person
    {
        $person ??= Person::factory()->createQuietly(['birth_date' => '1990-01-01', 'death_date' => null]);
        $token = SiteMobileAccessToken::issueIdentityToken($person->id, 'whatsapp')['token'];
        $this->withToken($token)->withSession([
            'site_person_id' => $person->id, 'site_auth_method' => 'whatsapp', 'site_password_verified' => true,
        ]);

        return $person;
    }

    private function editor(): void
    {
        $admin = User::factory()->createQuietly();
        $admin->assignRole(Role::findOrCreate('super_admin', 'web'));
        $this->actingAs($admin);
    }

    private function upload(string $name, string $contents): void
    {
        $this->post('/invitations/creatives', [
            'image' => $this->svg($contents), 'name' => $name, 'invitation_type' => 'greeting', 'publication_consent' => 1,
        ])->assertRedirect('/invitations/creatives')->assertSessionHasNoErrors();
    }

    private function svg(string $contents): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('design.svg',
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 420">'.$contents.'</svg>');
    }

    private function png(int $color = 0xffe5c8, int $width = 800): UploadedFile
    {
        $image = imagecreatetruecolor($width, 420);
        imagefill($image, 0, 0, $color);
        ob_start();
        imagepng($image);

        return UploadedFile::fake()->createWithContent('design.png', ob_get_clean());
    }

    private function rasterDesign(): UploadedFile
    {
        $image = imagecreatetruecolor(1300, 840);
        imagefill($image, 0, 0, 0xffe5c8);
        imagefilledrectangle($image, 25, 100, 60, 122, 0x993355);
        imagefilledrectangle($image, 150, 419, 180, 435, 0x443455);
        imagefilledrectangle($image, 900, 754, 984, 767, 0x12624c);
        ob_start();
        imagepng($image);

        return UploadedFile::fake()->createWithContent('design.png', ob_get_clean());
    }
}
