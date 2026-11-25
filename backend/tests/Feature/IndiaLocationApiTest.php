<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\IndiaLocationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class IndiaLocationApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_service_provides_all_38_bihar_districts_with_nalanda_and_bihar_default(): void
    {
        $this->assertEquals('Bihar', IndiaLocationService::DEFAULT_STATE);
        $this->assertEquals('Nalanda', IndiaLocationService::DEFAULT_DISTRICT);

        $districts = IndiaLocationService::getDistricts('Bihar');
        $this->assertCount(38, $districts);
        $this->assertContains('Nalanda', $districts);
        $this->assertContains('Patna', $districts);
        $this->assertContains('Gaya', $districts);
        $this->assertContains('Muzaffarpur', $districts);
        $this->assertContains('Bhagalpur', $districts);
        $this->assertContains('Darbhanga', $districts);

        $states = IndiaLocationService::getStates();
        $this->assertContains('Bihar', $states);
        $this->assertContains('Jharkhand', $states);
        $this->assertContains('Uttar Pradesh', $states);
        $this->assertContains('Delhi', $states);
        $this->assertGreaterThanOrEqual(36, count($states));
    }

    public function test_api_endpoints_return_states_and_districts(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user, 'sanctum')->getJson('/api/locations/states');
        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('default', 'Bihar');

        $this->assertContains('Bihar', $response->json('data'));

        $distResponse = $this->actingAs($user, 'sanctum')->getJson('/api/locations/districts?state=Bihar');
        $distResponse->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('default_state', 'Bihar')
            ->assertJsonPath('default_district', 'Nalanda')
            ->assertJsonPath('count', 38);

        $this->assertContains('Nalanda', $distResponse->json('data'));
    }
}
