<?php

namespace App\Services;

use App\Models\AiProvider;
use App\Models\Setting;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GeminiProvider implements AiProviderInterface
{
    protected AiProvider $provider;

    /**
     * Active Google Gemini production models on v1beta API (verified with Google endpoint).
     */
    public const SUPPORTED_MODELS = [
        'gemini-3-flash-preview',
        'gemini-3.1-flash-lite-preview',
        'gemini-flash-lite-latest',
        'gemini-flash-latest',
    ];

    public const DEFAULT_MODEL = 'gemini-3-flash-preview';

    public function __construct(AiProvider $provider)
    {
        $this->provider = $provider;
    }

    /**
     * Map any requested or persisted model string to a validated, active Gemini model.
     * Maps legacy models (gemini-3.5, gemini-2.5, gemini-2.0, gemini-1.5) to active gemini-3-flash-preview.
     */
    public static function sanitizeModel(?string $model): string
    {
        $raw = strtolower(trim((string) $model));
        if (
            empty($raw) ||
            str_contains($raw, '3.5') ||
            str_contains($raw, '3.6') ||
            str_contains($raw, '3.7') ||
            str_contains($raw, '2.5') ||
            str_contains($raw, '2.0') ||
            str_contains($raw, '1.5')
        ) {
            return self::DEFAULT_MODEL;
        }

        return in_array($raw, self::SUPPORTED_MODELS, true) ? $raw : self::DEFAULT_MODEL;
    }

    /**
     * Resolve the active model with fallback and self-heal any corrupted or deprecated database entries.
     */
    protected function resolveModel(?string $requestedModel): string
    {
        $candidate = $requestedModel
            ?: ($this->provider->config['model'] ?? null)
            ?: Setting::where('key', 'ai_gemini_model')->value('value')
            ?: config('services.gemini.model', env('GEMINI_MODEL', self::DEFAULT_MODEL));

        $sanitized = self::sanitizeModel($candidate);

        // Self-heal corrupted or deprecated database configurations
        if ($candidate && $candidate !== $sanitized) {
            try {
                Setting::where('key', 'ai_gemini_model')->update(['value' => $sanitized]);
                if (isset($this->provider->id)) {
                    $cfg = $this->provider->config ?? [];
                    if (($cfg['model'] ?? '') !== $sanitized) {
                        $cfg['model'] = $sanitized;
                        $this->provider->config = $cfg;
                        $this->provider->save();
                    }
                }
            } catch (\Throwable $t) {
                // Ignore silent self-heal failure
            }
        }

        return $sanitized;
    }

    /**
     * Resolve active API key from provider instance, database settings, or environment.
     */
    protected function resolveApiKey(): ?string
    {
        // 1. Direct provider key
        if (!empty($this->provider->key) && !str_starts_with((string)$this->provider->key, 'eyJpdiI6Ik')) {
            return trim((string) $this->provider->key);
        }

        // 2. Encrypted setting in settings table
        try {
            $savedKey = Setting::where('key', 'ai_gemini_api_key')->value('value');
            if (!empty($savedKey)) {
                try {
                    $dec = Crypt::decryptString($savedKey);
                    if (!empty($dec)) {
                        return trim($dec);
                    }
                } catch (\Throwable $e) {
                    if (!str_starts_with($savedKey, 'eyJpdiI6')) {
                        return trim($savedKey);
                    }
                }
            }
        } catch (\Throwable $e) {
            // Ignore settings resolution failure
        }

        // 3. Fallback to services/env
        $envKey = config('services.gemini.key', env('GEMINI_API_KEY'));
        return !empty($envKey) ? trim((string) $envKey) : null;
    }

    public function chat(array $messages, array $options = []): array
    {
        $key = $this->resolveApiKey();
        if (!$key) {
            throw new \Exception('Gemini API key not configured for provider ' . $this->provider->name);
        }

        $model = $this->resolveModel($options['model'] ?? null);

        // Separate system messages from conversation turns
        $systemInstruction = null;
        $contents = [];

        foreach ($messages as $m) {
            $role = strtolower($m['role'] ?? 'user');
            $text = trim($m['content'] ?? '');

            if ($role === 'system') {
                $systemInstruction = [
                    'parts' => [['text' => $text]],
                ];
            } else {
                $contents[] = [
                    'role' => $role === 'assistant' ? 'model' : 'user',
                    'parts' => [['text' => $text]],
                ];
            }
        }

        // Ensure at least one user content part exists
        if (empty($contents)) {
            $contents[] = [
                'role' => 'user',
                'parts' => [['text' => 'Hello']],
            ];
        }

        $payload = [
            'contents' => $contents,
            'generationConfig' => [
                'temperature' => 0.4,
                'maxOutputTokens' => 1024,
            ],
        ];

        if ($systemInstruction) {
            $payload['systemInstruction'] = $systemInstruction;
        }

        // Production failover candidates (strictly verified models)
        $modelsToTry = array_values(array_unique([
            $model,
            'gemini-3-flash-preview',
            'gemini-3.1-flash-lite-preview',
            'gemini-flash-lite-latest',
        ]));

        $lastError = null;
        $verifySsl = filter_var(env('GEMINI_VERIFY_SSL', true), FILTER_VALIDATE_BOOLEAN);

        foreach ($modelsToTry as $candidateModel) {
            $startTime = microtime(true);
            try {
                $url = 'https://generativelanguage.googleapis.com/v1beta/models/'
                    . rawurlencode($candidateModel)
                    . ':generateContent?key='
                    . rawurlencode($key);

                $httpRequest = Http::timeout(6)
                    ->connectTimeout(3)
                    ->withHeaders([
                        'Content-Type' => 'application/json',
                        'x-goog-api-key' => $key,
                    ]);

                if (!$verifySsl) {
                    $httpRequest = $httpRequest->withoutVerifying();
                }

                $response = $httpRequest->post($url, $payload);
                $duration = round((microtime(true) - $startTime) * 1000, 2);

                if (!$response->successful()) {
                    $status = $response->status();
                    $body = $response->json() ?: [];
                    $errMsg = data_get($body, 'error.message', 'HTTP ' . $status);
                    Log::warning("Gemini model {$candidateModel} returned HTTP {$status} after {$duration}ms: {$errMsg}");
                    $lastError = $errMsg;
                    continue;
                }

                $data = $response->json();
                $candidates = data_get($data, 'candidates', []);
                if (empty($candidates)) {
                    continue;
                }

                $parts = data_get($candidates[0], 'content.parts', []);
                $replyText = '';
                foreach ($parts as $part) {
                    if (!is_array($part) || !empty($part['thought'])) {
                        continue;
                    }
                    if (isset($part['text']) && is_string($part['text'])) {
                        $replyText .= $part['text'];
                    }
                }

                $replyText = trim($replyText);
                if ($replyText !== '') {
                    return [
                        'reply' => $replyText,
                        'meta' => [
                            'model' => $candidateModel,
                            'duration_ms' => $duration,
                            'finishReason' => data_get($candidates[0], 'finishReason'),
                        ],
                    ];
                }
            } catch (ConnectionException $e) {
                $duration = round((microtime(true) - $startTime) * 1000, 2);
                Log::warning("Gemini connection timeout for {$candidateModel} after {$duration}ms: " . $e->getMessage());
                $lastError = "Connection timeout after {$duration}ms on {$candidateModel}";
            } catch (\Throwable $e) {
                $duration = round((microtime(true) - $startTime) * 1000, 2);
                Log::warning("Gemini request exception for {$candidateModel} after {$duration}ms: " . $e->getMessage());
                $lastError = $e->getMessage();
            }
        }

        throw new \Exception('Gemini generation failed across all candidates: ' . ($lastError ?: 'No response returned'));
    }

    /**
     * Generate conversational voice response (text + speech audio).
     */
    public function generateVoiceResponse(array $payload): array
    {
        $message = $payload['message'] ?? null;
        $voice = $payload['voice'] ?? 'Zephyr';
        $persona = $payload['persona'] ?? 'executive';
        $chatHistory = $payload['chatHistory'] ?? [];

        $messages = [];
        if (!empty($chatHistory) && is_array($chatHistory)) {
            foreach ($chatHistory as $h) {
                $messages[] = ['role' => $h['role'] ?? 'user', 'content' => $h['content'] ?? ''];
            }
        }
        if ($message) {
            $messages[] = ['role' => 'user', 'content' => $message];
        }

        $chatResult = $this->chat($messages);
        $replyText = $chatResult['reply'] ?? '';

        $speechCleanedText = preg_replace('/[*#_`>]/', '', $replyText);
        $speechCleanedText = preg_replace('/\[([^\]]+)\]\([^)]*\)/', '$1', $speechCleanedText);
        $speechCleanedText = trim($speechCleanedText);

        $validVoice = in_array($voice, ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'], true) ? $voice : 'Zephyr';
        $audioWavBase64 = null;

        // TTS generation wrapped in safe try/catch
        try {
            $key = $this->resolveApiKey();
            if ($key && !empty($speechCleanedText)) {
                $ttsPayload = [
                    'contents' => [
                        [
                            'role' => 'user',
                            'parts' => [[
                                'text' => $speechCleanedText,
                                'speechMetadata' => [
                                    'style' => $persona === 'aanya_hindi' || $validVoice === 'Kore'
                                        ? 'Lively, expressive Indian female speaker with emotional warmth, joyful laughter, and natural conversational cadence'
                                        : 'Articulate, confident, natural speaking cadence',
                                ],
                            ]],
                        ],
                    ],
                    'generationConfig' => [
                        'responseModalities' => ['AUDIO'],
                        'speechConfig' => [
                            'voiceConfig' => [
                                'prebuiltVoiceConfig' => ['voiceName' => $validVoice],
                            ],
                        ],
                    ],
                ];

                $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode('gemini-2.5-flash-preview-tts') . ':generateContent?key=' . rawurlencode($key);
                $resp = Http::timeout(10)->connectTimeout(4)->withHeaders([
                    'Content-Type' => 'application/json',
                    'x-goog-api-key' => $key,
                ])->post($url, $ttsPayload);

                if ($resp->successful()) {
                    $ttsData = $resp->json();
                    $audioWavBase64 = data_get($ttsData, 'candidates.0.content.parts.0.inlineData.data');
                }
            }
        } catch (\Throwable $t) {
            Log::warning('Gemini TTS audio synthesis bypassed: ' . $t->getMessage());
        }

        return [
            'transcript' => $message ?? $replyText,
            'replyText' => $replyText,
            'audioWavBase64' => $audioWavBase64,
            'voice' => $validVoice,
        ];
    }

    /**
     * Speech-to-text audio transcription.
     */
    public function transcribeAudio(string $base64, string $mime = 'audio/webm'): string
    {
        $key = $this->resolveApiKey();
        if (!$key) {
            return '';
        }

        $payload = [
            'contents' => [
                [
                    'parts' => [
                        [
                            'inlineData' => [
                                'mimeType' => $mime,
                                'data' => $base64,
                            ],
                        ],
                        [
                            'text' => 'Transcribe this spoken speech accurately. Do not add commentary.',
                        ],
                    ],
                ],
            ],
        ];

        $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode(self::DEFAULT_MODEL) . ':generateContent?key=' . rawurlencode($key);

        try {
            $resp = Http::timeout(10)->connectTimeout(4)->withHeaders([
                'Content-Type' => 'application/json',
                'x-goog-api-key' => $key,
            ])->post($url, $payload);

            if ($resp->successful()) {
                $data = $resp->json();
                return trim((string) data_get($data, 'candidates.0.content.parts.0.text', ''));
            }
        } catch (\Throwable $e) {
            Log::warning('Gemini audio transcription error: ' . $e->getMessage());
        }

        return '';
    }

    public function info(): array
    {
        return [
            'name' => $this->provider->name,
            'enabled' => (bool)$this->provider->enabled,
            'model' => $this->resolveModel(null),
        ];
    }
}
