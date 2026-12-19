<?php

declare(strict_types=1);

namespace App;

class MlClient
{
    private string $baseUrl;

    public function __construct(?string $baseUrl = null)
    {
        $envUrl = getenv('ML_SERVICE_URL');
        $resolved = $baseUrl ?? ($envUrl !== false && $envUrl !== '' ? $envUrl : 'http://ml-service:5000');
        $this->baseUrl = rtrim($resolved, '/');
    }

    /**
     * @return array{status: int, body: array<string, mixed>}
     */
    public function getHealth(): array
    {
        return $this->request('GET', '/health');
    }

    /**
     * @return array{status: int, body: array<string, mixed>}
     */
    public function getMeta(): array
    {
        return $this->request('GET', '/meta');
    }

    /**
     * @param array<string, mixed> $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    public function predict(array $payload): array
    {
        return $this->request('POST', '/predict', $payload);
    }

    /**
     * @param array<string, mixed>|null $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    protected function request(string $method, string $path, ?array $payload = null): array
    {
        $url = $this->baseUrl . $path;
        $headers = ["Accept: application/json"];
        $content = null;

        if ($payload !== null) {
            $content = json_encode($payload);
            $headers[] = "Content-Type: application/json";
        }

        $context = stream_context_create([
            'http' => [
                'method' => $method,
                'header' => implode("\r\n", $headers),
                'content' => $content ?? '',
                'timeout' => 15,
                'ignore_errors' => true,
            ],
        ]);

        $raw = @file_get_contents($url, false, $context);
        $statusCode = 502;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $statusCode = (int) $m[1];
        }

        if ($raw === false) {
            return [
                'status' => 502,
                'body' => ['error' => 'ML inference service unavailable at ' . $this->baseUrl],
            ];
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return [
                'status' => 502,
                'body' => ['error' => 'Invalid JSON response from ML service'],
            ];
        }

        return ['status' => $statusCode, 'body' => $decoded];
    }
}
