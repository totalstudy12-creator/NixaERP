<?php

namespace Tests\Unit;

use App\Models\Company;
use App\Models\Employee;
use App\Models\Setting;
use App\Services\AttendancePolicyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AttendancePolicyServiceTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_normalizes_times_and_calculates_overnight_durations(): void
    {
        $this->assertSame('09:30:00', AttendancePolicyService::normalizeTime('09:30'));
        $this->assertSame('09:30:00', AttendancePolicyService::normalizeTime('9:30'));
        $this->assertSame('18:45:12', AttendancePolicyService::normalizeTime('18:45:12'));
        $this->assertNull(AttendancePolicyService::normalizeTime(''));
        $this->assertNull(AttendancePolicyService::normalizeTime('25:00'));

        $this->assertTrue(AttendancePolicyService::isOvernightShift('22:00:00', '06:00:00'));
        $this->assertFalse(AttendancePolicyService::isOvernightShift('09:00:00', '18:00:00'));

        $dayMinutes = AttendancePolicyService::calculateDurationMinutes('2026-12-03', '09:30:00', '18:15:00');
        $this->assertSame(525, $dayMinutes);
        $this->assertSame('08:45', AttendancePolicyService::formatDurationHHMM($dayMinutes));

        $overnightMinutes = AttendancePolicyService::calculateDurationMinutes('2026-12-02', '22:00:00', '06:30:00');
        $this->assertSame(510, $overnightMinutes);
        $this->assertSame('08:30', AttendancePolicyService::formatDurationHHMM($overnightMinutes));
    }

    public function test_it_resolves_employee_overrides_above_company_and_global_settings(): void
    {
        $company = Company::factory()->create();

        Setting::create([
            'key'      => 'default_shift_end',
            'value'    => '18:00:00',
            'scope'    => 'global',
            'scope_id' => null,
        ]);
        Setting::create([
            'key'   => 'default_shift_start',
            'value' => '10:00:00',
            'scope' => 'company',
            'scope_id' => $company->id,
        ]);
        Setting::create([
            'key'   => 'half_day_hours',
            'value' => '5',
            'scope' => 'company',
            'scope_id' => $company->id,
        ]);
        Setting::create([
            'key'   => 'grace_period_minutes',
            'value' => '20',
            'scope' => 'company',
            'scope_id' => $company->id,
        ]);

        $service = app(AttendancePolicyService::class);

        $defaultEmployee = new Employee(['company_id' => $company->id]);
        $resolvedCompany = $service->resolveForEmployee($defaultEmployee);
        $this->assertSame('10:00:00', $resolvedCompany['shift_start']);
        $this->assertSame('18:00:00', $resolvedCompany['shift_end']);
        $this->assertSame(20, $resolvedCompany['grace_minutes']);
        $this->assertSame(5.0, $resolvedCompany['half_day_hours']);
        $this->assertSame(300, $resolvedCompany['half_day_minutes']);

        $overrideEmployee = new Employee([
            'company_id'           => $company->id,
            'shift_start_time'     => '08:00:00',
            'shift_end_time'       => '16:00:00',
            'grace_period_minutes' => 5,
        ]);
        $resolvedOverride = $service->resolveForEmployee($overrideEmployee);
        $this->assertSame('08:00:00', $resolvedOverride['shift_start']);
        $this->assertSame('16:00:00', $resolvedOverride['shift_end']);
        $this->assertSame(5, $resolvedOverride['grace_minutes']);
        $this->assertSame(8.0, $resolvedOverride['working_hours_per_day']);
    }
}
