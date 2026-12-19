<?php

declare(strict_types=1);

namespace App;

final class Storage
{
    private string $filePath;

    public function __construct(?string $filePath = null)
    {
        $this->filePath = $filePath ?? dirname(__DIR__) . '/storage/data.json';
        $dir = dirname($this->filePath);
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        if (!file_exists($this->filePath)) {
            $this->write([
                'users' => [],
                'tokens' => [],
                'valuations' => $this->seedValuations(),
            ]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function read(): array
    {
        $raw = file_get_contents($this->filePath);
        if ($raw === false || $raw === '') {
            return ['users' => [], 'tokens' => [], 'valuations' => []];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : ['users' => [], 'tokens' => [], 'valuations' => []];
    }

    /**
     * @param array<string, mixed> $data
     */
    public function write(array $data): void
    {
        file_put_contents($this->filePath, json_encode($data, JSON_PRETTY_PRINT), LOCK_EX);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function seedValuations(): array
    {
        return [
            [
                'id' => 'val-1001',
                'year' => 2019,
                'manufacturer' => 'toyota',
                'model' => 'camry',
                'odometer' => 65000,
                'condition' => 'good',
                'predicted_price' => 16933.08,
                'price_low' => 12838.2,
                'price_high' => 20652.32,
                'asking_price' => 15000.0,
                'deal_label' => 'Fair Price',
                'created_by' => 'system',
                'created_at' => '2026-12-10T16:30:00Z',
            ],
            [
                'id' => 'val-1002',
                'year' => 2021,
                'manufacturer' => 'ford',
                'model' => 'f-150',
                'odometer' => 42000,
                'condition' => 'excellent',
                'predicted_price' => 35800.0,
                'price_low' => 31200.0,
                'price_high' => 40100.0,
                'asking_price' => 29500.0,
                'deal_label' => 'Good Deal',
                'created_by' => 'system',
                'created_at' => '2026-12-10T16:45:00Z',
            ],
        ];
    }
}
