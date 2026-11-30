<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use App\Models\FestivalSeasonalEvent;
use Carbon\Carbon;

class FestivalSeasonalEventsSeeder extends Seeder
{
    public function run(): void
    {
        $currentYear = Carbon::now()->year;

        $events = [
            [
                'name'         => 'Holi Festival',
                'season_type'  => 'festival',
                'start_date'   => "{$currentYear}-03-10",
                'end_date'     => "{$currentYear}-03-26",
                'lead_up_days' => 14,
                'description'  => 'Spring festival of colors in India with major retail, FMCG, and apparel surges.',
            ],
            [
                'name'         => 'Summer Season Demand',
                'season_type'  => 'season',
                'start_date'   => "{$currentYear}-04-01",
                'end_date'     => "{$currentYear}-06-30",
                'lead_up_days' => 10,
                'description'  => 'Peak summer season across northern and eastern India.',
            ],
            [
                'name'         => 'Monsoon Season Demand',
                'season_type'  => 'season',
                'start_date'   => "{$currentYear}-07-01",
                'end_date'     => "{$currentYear}-09-30",
                'lead_up_days' => 10,
                'description'  => 'Monsoon season agriculture and logistical seasonal patterns.',
            ],
            [
                'name'         => 'Dhanteras & Diwali',
                'season_type'  => 'festival',
                'start_date'   => "{$currentYear}-10-25",
                'end_date'     => "{$currentYear}-11-05",
                'lead_up_days' => 21,
                'description'  => 'Major national festive shopping season; high peak in retail, electronics, gifts, and durables.',
            ],
            [
                'name'         => 'Chhath Puja',
                'season_type'  => 'festival',
                'start_date'   => "{$currentYear}-11-06",
                'end_date'     => "{$currentYear}-11-12",
                'lead_up_days' => 15,
                'description'  => 'Largest cultural festival in Bihar, Jharkhand, and eastern UP with massive local trade surges.',
            ],
            [
                'name'         => 'Wedding Season (Lagan)',
                'season_type'  => 'cultural',
                'start_date'   => "{$currentYear}-11-15",
                'end_date'     => ($currentYear + 1) . "-02-28",
                'lead_up_days' => 20,
                'description'  => 'Major wedding and celebratory season driving wholesale, catering, attire, and gift demands.',
            ],
            [
                'name'         => 'Winter Season',
                'season_type'  => 'season',
                'start_date'   => "{$currentYear}-12-01",
                'end_date'     => ($currentYear + 1) . "-02-15",
                'lead_up_days' => 10,
                'description'  => 'Winter season consumption, heating, apparel, and seasonal items.',
            ],
        ];

        foreach ($events as $ev) {
            FestivalSeasonalEvent::firstOrCreate(
                ['name' => $ev['name'], 'season_type' => $ev['season_type']],
                [
                    'company_id'   => null, // System-wide default
                    'start_date'   => $ev['start_date'],
                    'end_date'     => $ev['end_date'],
                    'lead_up_days' => $ev['lead_up_days'],
                    'description'  => $ev['description'],
                    'is_active'    => true,
                ]
            );
        }
    }
}
