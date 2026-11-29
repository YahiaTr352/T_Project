<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Models\MobileBiometricSession;
use App\Models\Person;

class BiometricSessionService
{
    /** A separate credential, never an access/refresh token. Only its hash is persisted. */
    public function issue(Person $person, string $authMethod): array
    {
        if (!in_array($authMethod, ['face', 'whatsapp'], true)) {
            throw new \InvalidArgumentException('Verified identity required.');
        }

        $token = bin2hex(random_bytes(32));
        MobileBiometricSession::create([
            'person_id' => $person->id,
            'token_hash' => hash('sha256', $token),
            'auth_method' => $authMethod,
            'account_fingerprint' => $this->fingerprint($person, $authMethod),
            'expires_at' => null,
        ]);

        return ['biometric_token' => $token, 'expires_at' => null];
    }

    public function verify(string $token): ?MobileBiometricSession
    {
        if (!preg_match('/\A[a-f0-9]{64}\z/D', $token)) {
            return null;
        }

        // Existing enrollments may still carry a date from the old policy.
        $session = MobileBiometricSession::with('person')
            ->where('token_hash', hash('sha256', $token))->first();
        if (!$session || !$session->person || !in_array($session->auth_method, ['face', 'whatsapp'], true)) {
            return null;
        }

        // Like Takaful's username/password fingerprint, changing authentication
        // details invalidates previously issued biometric credentials.
        if (!hash_equals($session->account_fingerprint, $this->fingerprint($session->person, $session->auth_method))) {
            return null;
        }

        return $session;
    }

    private function fingerprint(Person $person, string $authMethod): string
    {
        $whatsapp = $person->contactAccounts()->where('type', 'whatsapp')->pluck('value')
            ->map(fn ($value) => trim((string) $value))->sort()->values()->all();

        return hash_hmac('sha256', json_encode([
            (int) $person->id, $person->getRawOriginal('created_at'), $authMethod,
            $whatsapp, $person->getRawOriginal('aws_face_id'),
        ], JSON_THROW_ON_ERROR), (string) config('app.key'));
    }
}
