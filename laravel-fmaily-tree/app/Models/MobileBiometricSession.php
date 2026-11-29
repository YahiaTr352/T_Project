<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MobileBiometricSession extends Model
{
    protected $guarded = [];

    protected $hidden = ['token_hash', 'account_fingerprint'];

    protected $casts = ['expires_at' => 'datetime'];

    public function person(): BelongsTo
    {
        return $this->belongsTo(Person::class);
    }
}
