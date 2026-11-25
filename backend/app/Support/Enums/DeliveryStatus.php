<?php

namespace App\Support\Enums;

enum DeliveryStatus: string
{
    case PENDING = 'pending';
    case ASSIGNED = 'assigned';
    case LOADING = 'loading';
    case IN_TRANSIT = 'in_transit';
    case DELIVERED = 'delivered';
    case PARTIALLY_DELIVERED = 'partially_delivered';
    case FAILED = 'failed';
    case CANCELLED = 'cancelled';

    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
