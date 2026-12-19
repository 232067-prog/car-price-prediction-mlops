<?php

declare(strict_types=1);

namespace App;

final class AppKernel
{
    private Storage $storage;
    private MlClient $mlClient;

    /** @var array<int, string> */
    private const REQUIRED_PREDICT_FIELDS = [
        'year',
        'manufacturer',
        'model',
        'condition',
        'cylinders',
        'fuel',
        'odometer',
        'title_status',
        'transmission',
        'drive',
        'size',
        'type',
        'paint_color',
        'state',
    ];

    public function __construct(?Storage $storage = null, ?MlClient $mlClient = null)
    {
        $this->storage = $storage ?? new Storage();
        $this->mlClient = $mlClient ?? new MlClient();
    }

    /**
     * @param array<string, mixed>|null $body
     * @param array<string, string> $headers
     * @return array{status: int, body: array<string, mixed>}
     */
    public function handle(string $method, string $path, ?array $body = null, array $headers = []): array
    {
        $normalizedPath = '/' . trim((string) parse_url($path, PHP_URL_PATH), '/');
        if ($normalizedPath === '/') {
            return [
                'status' => 200,
                'body' => [
                    'service' => 'AutoValuate PHP Backend API',
                    'status' => 'ok',
                    'endpoints' => [
                        'health' => '/health',
                        'meta' => '/api/meta',
                        'predict' => '/api/predict (POST)',
                        'valuations' => '/api/valuations (GET, POST)',
                        'register' => '/api/auth/register (POST)',
                        'login' => '/api/auth/login (POST)',
                    ],
                ],
            ];
        }

        if ($method === 'GET' && $normalizedPath === '/health') {
            $mlHealth = $this->mlClient->getHealth();
            $mlOk = ($mlHealth['status'] === 200) && !empty($mlHealth['body']['artifacts_loaded']);
            return [
                'status' => 200,
                'body' => [
                    'status' => 'ok',
                    'php_version' => PHP_VERSION,
                    'ml_service_connected' => $mlOk,
                    'best_model' => $mlHealth['body']['best_model'] ?? null,
                ],
            ];
        }

        if ($method === 'GET' && $normalizedPath === '/api/meta') {
            return $this->mlClient->getMeta();
        }

        if ($method === 'POST' && $normalizedPath === '/api/auth/register') {
            return $this->register($body ?? []);
        }

        if ($method === 'POST' && $normalizedPath === '/api/auth/login') {
            return $this->login($body ?? []);
        }

        if ($method === 'GET' && $normalizedPath === '/api/valuations') {
            $data = $this->storage->read();
            return [
                'status' => 200,
                'body' => ['items' => array_values($data['valuations'])],
            ];
        }

        if ($method === 'GET' && str_starts_with($normalizedPath, '/api/valuations/')) {
            $id = substr($normalizedPath, strlen('/api/valuations/'));
            $data = $this->storage->read();
            foreach ($data['valuations'] as $item) {
                if (($item['id'] ?? '') === $id) {
                    return ['status' => 200, 'body' => $item];
                }
            }
            return ['status' => 404, 'body' => ['error' => 'Valuation record not found']];
        }

        if ($method === 'POST' && $normalizedPath === '/api/valuations') {
            return $this->saveValuation($body ?? [], $headers);
        }

        if ($method === 'POST' && $normalizedPath === '/api/predict') {
            return $this->predict($body ?? [], $headers);
        }

        return ['status' => 404, 'body' => ['error' => 'Endpoint not found']];
    }

    /**
     * @param array<string, mixed> $body
     * @return array{status: int, body: array<string, mixed>}
     */
    private function register(array $body): array
    {
        $name = trim((string) ($body['name'] ?? ''));
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        if ($name === '' || $email === '' || strlen($password) < 4) {
            return ['status' => 400, 'body' => ['error' => 'Name, valid email, and password (min 4 chars) are required.']];
        }

        $data = $this->storage->read();
        foreach ($data['users'] as $user) {
            if (($user['email'] ?? '') === $email) {
                return ['status' => 409, 'body' => ['error' => 'Email already registered.']];
            }
        }

        $user = [
            'id' => 'usr-' . bin2hex(random_bytes(4)),
            'name' => $name,
            'email' => $email,
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
            'created_at' => gmdate('c'),
        ];

        $token = bin2hex(random_bytes(16));
        $data['users'][] = $user;
        $data['tokens'][$token] = $email;
        $this->storage->write($data);

        return [
            'status' => 201,
            'body' => [
                'token' => $token,
                'user' => ['id' => $user['id'], 'name' => $user['name'], 'email' => $user['email']],
            ],
        ];
    }

    /**
     * @param array<string, mixed> $body
     * @return array{status: int, body: array<string, mixed>}
     */
    private function login(array $body): array
    {
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        if ($email === '' || $password === '') {
            return ['status' => 400, 'body' => ['error' => 'Email and password are required.']];
        }

        $data = $this->storage->read();
        foreach ($data['users'] as $user) {
            if (($user['email'] ?? '') === $email && password_verify($password, (string) ($user['password_hash'] ?? ''))) {
                $token = bin2hex(random_bytes(16));
                $data['tokens'][$token] = $email;
                $this->storage->write($data);
                return [
                    'status' => 200,
                    'body' => [
                        'token' => $token,
                        'user' => ['id' => $user['id'], 'name' => $user['name'], 'email' => $user['email']],
                    ],
                ];
            }
        }

        return ['status' => 401, 'body' => ['error' => 'Invalid email or password.']];
    }

    /**
     * @param array<string, mixed> $body
     * @param array<string, string> $headers
     * @return array{status: int, body: array<string, mixed>}
     */
    private function predict(array $body, array $headers): array
    {
        $missing = [];
        foreach (self::REQUIRED_PREDICT_FIELDS as $field) {
            if (!array_key_exists($field, $body) || $body[$field] === '' || $body[$field] === null) {
                $missing[] = $field;
            }
        }
        if ($missing !== []) {
            return [
                'status' => 400,
                'body' => ['error' => 'Missing required fields: ' . implode(', ', $missing)],
            ];
        }

        $result = $this->mlClient->predict($body);
        if ($result['status'] !== 200) {
            return $result;
        }

        $responseBody = $result['body'];
        $responseBody['orchestrated_by'] = 'php-backend';

        if (!empty($body['save_record'])) {
            $saved = $this->persistValuationRecord($body, $responseBody, $headers);
            $responseBody['saved_record_id'] = $saved['id'];
        }

        return ['status' => 200, 'body' => $responseBody];
    }

    /**
     * @param array<string, mixed> $body
     * @param array<string, string> $headers
     * @return array{status: int, body: array<string, mixed>}
     */
    private function saveValuation(array $body, array $headers): array
    {
        if (empty($body['manufacturer']) || empty($body['model']) || empty($body['predicted_price'])) {
            return ['status' => 400, 'body' => ['error' => 'manufacturer, model, and predicted_price are required.']];
        }
        $record = $this->persistValuationRecord($body, $body, $headers);
        return ['status' => 201, 'body' => $record];
    }

    /**
     * @param array<string, mixed> $input
     * @param array<string, mixed> $prediction
     * @param array<string, string> $headers
     * @return array<string, mixed>
     */
    private function persistValuationRecord(array $input, array $prediction, array $headers): array
    {
        $data = $this->storage->read();
        $userEmail = 'guest';
        $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        if (str_starts_with($authHeader, 'Bearer ')) {
            $token = substr($authHeader, 7);
            if (isset($data['tokens'][$token])) {
                $userEmail = (string) $data['tokens'][$token];
            }
        }

        $record = [
            'id' => 'val-' . bin2hex(random_bytes(3)),
            'year' => (int) ($input['year'] ?? 0),
            'manufacturer' => (string) ($input['manufacturer'] ?? ''),
            'model' => (string) ($input['model'] ?? ''),
            'odometer' => (int) ($input['odometer'] ?? 0),
            'condition' => (string) ($input['condition'] ?? 'good'),
            'predicted_price' => (float) ($prediction['predicted_price'] ?? 0),
            'price_low' => (float) ($prediction['price_low'] ?? 0),
            'price_high' => (float) ($prediction['price_high'] ?? 0),
            'asking_price' => isset($input['asking_price']) ? (float) $input['asking_price'] : null,
            'deal_label' => $prediction['deal_rating']['label'] ?? ($input['deal_label'] ?? null),
            'created_by' => $userEmail,
            'created_at' => gmdate('c'),
        ];

        array_unshift($data['valuations'], $record);
        $data['valuations'] = array_slice($data['valuations'], 0, 50);
        $this->storage->write($data);
        return $record;
    }
}
