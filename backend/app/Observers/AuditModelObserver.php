<?php

namespace App\Observers;

use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class AuditModelObserver
{
    /**
     * Ensure audit logging only occurs after transactions commit successfully.
     */
    public bool $afterCommit = true;

    private const MODULE_MAP = [
        'Invoice'         => 'sales',
        'PurchaseInvoice' => 'purchases',
        'GoodsReceipt'    => 'purchases',
        'Product'         => 'inventory',
        'Customer'        => 'crm',
        'Supplier'        => 'purchases',
        'User'            => 'users',
        'Role'            => 'roles',
        'Payment'         => 'finance',
        'Quotation'       => 'crm',
        'StockMovement'   => 'inventory',
        'CashDrawer'      => 'finance',
    ];

    public function created(Model $model): void
    {
        $this->recordEvent($model, 'created', null, $this->sanitizeAttributes($model->getAttributes()));
    }

    public function updated(Model $model): void
    {
        $dirty = $model->getDirty();
        if (empty($dirty)) {
            return;
        }

        $previous = [];
        $changed = [];

        foreach ($dirty as $key => $newValue) {
            // Skip automated timestamp noise unless relevant
            if (in_array($key, ['updated_at'])) {
                continue;
            }
            $previous[$key] = $model->getOriginal($key);
            $changed[$key] = $newValue;
        }

        if (empty($changed)) {
            return;
        }

        $this->recordEvent(
            $model,
            'updated',
            $this->sanitizeAttributes($previous),
            $this->sanitizeAttributes($changed)
        );
    }

    public function deleted(Model $model): void
    {
        $this->recordEvent(
            $model,
            'deleted',
            $this->sanitizeAttributes($model->getOriginal()),
            null
        );
    }

    private function recordEvent(
        Model $model,
        string $event,
        ?array $previousValues,
        ?array $changedValues
    ): void {
        $className = class_basename($model);
        $module = self::MODULE_MAP[$className] ?? strtolower($className);
        $resourceId = $model->getKey();
        $action = strtolower($className) . '.' . $event;

        $displayName = $model->getAttribute('name')
            ?? $model->getAttribute('invoice_number')
            ?? $model->getAttribute('purchase_number')
            ?? $model->getAttribute('email')
            ?? "#{$resourceId}";

        $message = ucfirst($event) . " {$className} '{$displayName}'";

        AuditLogger::log(
            module: $module,
            action: $action,
            status: 'success',
            message: $message,
            resourceType: $className,
            resourceId: $resourceId,
            previousValues: $previousValues,
            changedValues: $changedValues,
            reason: null,
            actor: auth()->user(),
            request: request()
        );
    }

    private function sanitizeAttributes(array $attributes): array
    {
        $safe = [];
        foreach ($attributes as $key => $val) {
            if (in_array(strtolower($key), ['password', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes', 'api_key'])) {
                $safe[$key] = '********';
            } else {
                $safe[$key] = $val;
            }
        }
        return $safe;
    }
}
