<?php

declare(strict_types=1);

namespace Tests;

use App\AppKernel;
use App\MlClient;
use App\Storage;
use PHPUnit\Framework\TestCase;

final class ValuationTest extends TestCase
{
    private string $tempFile;
    private AppKernel $kernel;

    protected function setUp(): void
    {
        $this->tempFile = sys_get_temp_dir() . '/autovaluate_test_' . uniqid() . '.json';
        $storage = new Storage($this->tempFile);

        $mockMl = new class extends MlClient {
            public function __construct()
            {
                parent::__construct('http://mock-ml:5000');
            }

            public function getHealth(): array
            {
                return [
                    'status' => 200,
                    'body' => ['status' => 'ok', 'artifacts_loaded' => true, 'best_model' => 'Random Forest'],
                ];
            }

            public function predict(array $payload): array
            {
                return [
                    'status' => 200,
                    'body' => [
                        'predicted_price' => 17000.0,
                        'price_low' => 13500.0,
                        'price_high' => 20500.0,
                        'car_age' => 7,
                        'mileage_per_year' => 8125.0,
                        'model_name' => 'Random Forest',
                        'deal_rating' => [
                            'label' => 'Good Deal',
                            'asking_price' => 13000.0,
                            'difference' => -4000.0,
                            'difference_pct' => -23.5,
                        ],
                    ],
                ];
            }
        };

        $this->kernel = new AppKernel($storage, $mockMl);
    }

    protected function tearDown(): void
    {
        if (file_exists($this->tempFile)) {
            unlink($this->tempFile);
        }
    }

    public function testHealthEndpoint(): void
    {
        $res = $this->kernel->handle('GET', '/health');
        $this->assertSame(200, $res['status']);
        $this->assertTrue($res['body']['ml_service_connected']);
        $this->assertSame('Random Forest', $res['body']['best_model']);
    }

    public function testRegisterAndLoginFlow(): void
    {
        $reg = $this->kernel->handle('POST', '/api/auth/register', [
            'name' => 'Muhammad Haris Shahzad',
            'email' => 'haris@example.com',
            'password' => 'secret123',
        ]);
        $this->assertSame(201, $reg['status']);
        $this->assertNotEmpty($reg['body']['token']);

        $login = $this->kernel->handle('POST', '/api/auth/login', [
            'email' => 'haris@example.com',
            'password' => 'secret123',
        ]);
        $this->assertSame(200, $login['status']);
        $this->assertSame('haris@example.com', $login['body']['user']['email']);
    }

    public function testPredictValidationRejectsIncompletePayload(): void
    {
        $res = $this->kernel->handle('POST', '/api/predict', ['year' => 2019]);
        $this->assertSame(400, $res['status']);
        $this->assertStringContainsString('Missing required fields', $res['body']['error']);
    }

    public function testPredictAndPersistValuation(): void
    {
        $payload = [
            'year' => 2019,
            'manufacturer' => 'toyota',
            'model' => 'camry',
            'condition' => 'good',
            'cylinders' => '4 cylinders',
            'fuel' => 'gas',
            'odometer' => 65000,
            'title_status' => 'clean',
            'transmission' => 'automatic',
            'drive' => 'fwd',
            'size' => 'mid-size',
            'type' => 'sedan',
            'paint_color' => 'silver',
            'state' => 'ca',
            'asking_price' => 13000,
            'save_record' => true,
        ];

        $res = $this->kernel->handle('POST', '/api/predict', $payload);
        $this->assertSame(200, $res['status']);
        $this->assertSame('php-backend', $res['body']['orchestrated_by']);
        $this->assertNotEmpty($res['body']['saved_record_id']);

        $list = $this->kernel->handle('GET', '/api/valuations');
        $this->assertSame(200, $list['status']);
        $this->assertGreaterThanOrEqual(3, count($list['body']['items']));
    }
}
