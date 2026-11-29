<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Person;
use App\Services\Auth\BiometricSessionService;
use App\Services\Auth\SingleSessionDisplacementService;
use App\Services\SiteIdentityResolver;
use App\Services\SiteMobileAccessToken;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

class BiometricAuthController extends Controller
{
    public function enroll(Request $request, SiteIdentityResolver $identityResolver, BiometricSessionService $sessions): JsonResponse
    {
        $identity = $identityResolver->resolve($request);
        $person = $identity ? Person::find($identity['person_id']) : null;
        if (!$person) {
            return response()->json(['success' => false, 'message' => 'سجّل الدخول بالواتساب أو ببصمة الوجه أولاً.'], 401)
                ->header('Cache-Control', 'no-store');
        }

        return response()->json(['success' => true, 'data' => $sessions->issue($person, $identity['auth_method'])])
            ->header('Cache-Control', 'no-store');
    }

    public function login(Request $request, BiometricSessionService $sessions, SingleSessionDisplacementService $displacement): JsonResponse
    {
        $input = $request->validate([
            'biometric_token' => ['required', 'string', 'size:64'],
            'device_uuid' => ['nullable', 'string', 'max:128'],
            'device_name' => ['nullable', 'string', 'max:255'],
            'device_model' => ['nullable', 'string', 'max:255'],
            'expo_push_token' => ['nullable', 'string', 'max:255'],
        ]);
        $enrollment = $sessions->verify($input['biometric_token']);
        if (!$enrollment) {
            return response()->json([
                'success' => false, 'message' => 'لم يعد تفعيل البصمة صالحاً. سجّل الدخول بالطريقة المعتادة لتفعيله مجدداً.',
            ], 401)->header('Cache-Control', 'no-store');
        }

        $person = $enrollment->person;
        $deviceUuid = $input['device_uuid'] ?? null;
        $displacement->displace((int) $person->id, $deviceUuid,
            $input['device_model'] ?? $input['device_name'] ?? null, $input['expo_push_token'] ?? null);
        $refreshToken = Str::random(80);
        $issued = SiteMobileAccessToken::issueIdentityToken((int) $person->id, $enrollment->auth_method, $refreshToken, $deviceUuid);
        Cache::put('refresh_token:' . hash('sha256', $refreshToken), [
            'token' => $issued['token'], 'person_id' => $person->id, 'auth_method' => $enrollment->auth_method,
        ], now()->addDays(SiteMobileAccessToken::REFRESH_SESSION_DAYS));

        return response()->json([
            'success' => true,
            'message' => 'تم تسجيل الدخول بالوجه أو البصمة بنجاح.',
            'data' => [
                'access_token' => $issued['token'], 'refresh_token' => $refreshToken,
                'expires_in' => $issued['expires_in'], 'token_type' => 'Bearer',
                'auth_method' => $enrollment->auth_method,
                'person' => array_merge([
                    'id' => $person->id, 'first_name' => $person->first_name, 'last_name' => $person->last_name,
                    'full_name' => $person->full_name, 'avatar' => $person->avatar,
                    'gender' => $person->gender, 'birth_date' => $person->birth_date?->format('Y-m-d'),
                ], $person->whatsAppStatusPayload()),
            ],
        ])->header('Cache-Control', 'no-store');
    }
}
