<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\MobileBiometricSession;
use App\Models\Person;
use App\Models\PersonContactAccount;
use App\Services\Auth\BiometricSessionService;
use App\Services\Auth\SingleSessionDisplacementService;
use App\Services\SiteMobileAccessToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BiometricLoginTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['site.password_protection_enabled' => false]);
        \Illuminate\Support\Facades\Queue::fake();
        $this->mock(\App\Services\AI\EmbeddingsService::class, fn ($mock) => $mock->shouldIgnoreMissing());
        $this->mock(SingleSessionDisplacementService::class, fn ($mock) => $mock->shouldReceive('displace')->byDefault()->andReturnNull());
    }

    public function test_guest_and_pin_sessions_cannot_enroll(): void
    {
        $this->postJson('/api/v1/auth/biometric-enrollment')->assertUnauthorized();
        $pin = SiteMobileAccessToken::issue(60, ['auth_method' => 'pin']);
        $this->withHeader('Authorization', 'Bearer ' . $pin['token'])
            ->postJson('/api/v1/auth/biometric-enrollment')->assertUnauthorized();
        $this->assertDatabaseCount('mobile_biometric_sessions', 0);
    }

    public function test_verified_identity_enrolls_a_separate_hashed_credential_without_expiry(): void
    {
        $person = Person::factory()->create();
        $issued = SiteMobileAccessToken::issueIdentityToken($person->id, 'whatsapp');
        $response = $this->withHeader('Authorization', 'Bearer ' . $issued['token'])
            ->postJson('/api/v1/auth/biometric-enrollment')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $token = $response->json('data.biometric_token');
        $this->assertMatchesRegularExpression('/^[a-f0-9]{64}$/', $token);
        $this->assertNotEquals($issued['token'], $token);
        $row = MobileBiometricSession::firstOrFail();
        $this->assertSame(hash('sha256', $token), $row->token_hash);
        $this->assertNull($row->expires_at);
        $response->assertJsonPath('data.expires_at', null);
        $this->assertStringNotContainsString($token, json_encode($row->getAttributes()));
    }

    public function test_logout_does_not_revoke_biometric_login_and_login_issues_a_fresh_session(): void
    {
        $person = Person::factory()->create();
        $issued = SiteMobileAccessToken::issueIdentityToken($person->id, 'face', 'old-refresh');
        $token = app(BiometricSessionService::class)->issue($person, 'face')['biometric_token'];
        SiteMobileAccessToken::revoke($issued['token']);
        $this->assertFalse(SiteMobileAccessToken::valid($issued['token']));
        $response = $this->postJson('/api/v1/auth/biometric-login', [
            'biometric_token' => $token, 'device_uuid' => 'test-phone',
        ])->assertOk()->assertJsonPath('data.person.id', $person->id)->assertJsonPath('data.auth_method', 'face');
        $this->assertTrue(SiteMobileAccessToken::valid($response->json('data.access_token')));
        $this->assertNotEmpty($response->json('data.refresh_token'));
        $this->assertDatabaseCount('mobile_biometric_sessions', 1);
        $this->postJson('/api/v1/auth/biometric-login', ['biometric_token' => $token])->assertOk();
    }

    public function test_biometric_token_does_not_authorize_regular_api_requests(): void
    {
        $person = Person::factory()->create();
        $token = app(BiometricSessionService::class)->issue($person, 'whatsapp')['biometric_token'];
        $this->withHeader('Authorization', 'Bearer ' . $token)->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    public function test_existing_enrollment_remains_valid_past_its_previous_expiry_and_unknown_tokens_are_rejected(): void
    {
        $person = Person::factory()->create();
        $token = app(BiometricSessionService::class)->issue($person, 'whatsapp')['biometric_token'];
        MobileBiometricSession::query()->update(['expires_at' => now()->addDays(30)]);
        $this->travel(31)->days();
        app(BiometricSessionService::class)->issue($person, 'whatsapp');
        $this->postJson('/api/v1/auth/biometric-login', ['biometric_token' => $token])->assertOk();
        $this->postJson('/api/v1/auth/biometric-login', ['biometric_token' => str_repeat('f', 64)])->assertUnauthorized();
    }

    public function test_changing_authentication_details_invalidates_the_enrollment(): void
    {
        $person = Person::factory()->create();
        $contact = PersonContactAccount::create(['person_id' => $person->id, 'type' => 'whatsapp', 'value' => '+966500000001']);
        $token = app(BiometricSessionService::class)->issue($person, 'whatsapp')['biometric_token'];
        $contact->update(['value' => '+966500000002']);
        $this->postJson('/api/v1/auth/biometric-login', ['biometric_token' => $token])->assertUnauthorized();
    }

    public function test_display_profile_changes_do_not_invalidate_biometric_login(): void
    {
        $person = Person::factory()->create();
        $token = app(BiometricSessionService::class)->issue($person, 'face')['biometric_token'];
        $person->update(['biography' => 'updated profile']);
        $this->postJson('/api/v1/auth/biometric-login', ['biometric_token' => $token])->assertOk();
    }

    public function test_deleting_the_account_makes_its_credential_unusable(): void
    {
        $person = Person::factory()->create();
        $token = app(BiometricSessionService::class)->issue($person, 'face')['biometric_token'];
        $person->delete();
        $this->postJson('/api/v1/auth/biometric-login', ['biometric_token' => $token])->assertUnauthorized();
    }
}
