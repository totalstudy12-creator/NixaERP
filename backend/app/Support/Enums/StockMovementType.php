<?php

namespace App\Support\Enums;

enum StockMovementType: string
{
    case IN = 'in';
    case OUT = 'out';
    case TRANSFER = 'transfer';
    case ADJUSTMENT = 'adjustment';
    case RETURN = 'return';

    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
