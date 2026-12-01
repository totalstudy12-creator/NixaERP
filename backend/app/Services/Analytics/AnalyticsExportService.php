<?php

namespace App\Services\Analytics;

use App\Models\User;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AnalyticsExportService
{
    public const SUPPORTED_REPORTS = [
        'customer_analytics',
        'invoice_analytics',
        'returning_customers',
        'new_customers',
        'inactive_customers',
        'repeat_purchase',
        'product_repeat_purchase',
        'customer_cohorts',
        'customer_segments',
    ];

    public function __construct(
        protected AnalyticsBaseService $base,
        protected ReturningCustomerAnalyticsService $returningService,
        protected CustomerRetentionService $retentionService,
        protected CustomerSegmentationService $segmentationService,
        protected InvoiceAnalyticsService $invoiceService,
        protected RepeatPurchaseAnalyticsService $repeatProductService
    ) {
    }

    /**
     * Stream an authenticated CSV or Excel (.xls SpreadsheetML) export for the authorized scope.
     */
    public function streamExport(string $reportType, string $format, array $filters, ?User $user = null): StreamedResponse
    {
        if (!in_array($reportType, self::SUPPORTED_REPORTS, true)) {
            abort(422, 'Unsupported analytics export report type.');
        }

        $format = strtolower($format) === 'excel' ? 'excel' : 'csv';
        $access = $this->base->resolveAccessFlags($user);

        // Increase per_page bounded for export streaming without loading entire ERP in React
        $exportFilters = array_merge($filters, ['page' => 1, 'per_page' => 5000]);

        [$headers, $rows] = $this->buildDataset($reportType, $exportFilters, $user, $access);

        $timestamp = now($this->base->timezone())->format('Ymd_His');
        $ext = $format === 'excel' ? 'xls' : 'csv';
        $filename = "nixaerp_{$reportType}_{$timestamp}.{$ext}";

        if ($format === 'excel') {
            return response()->streamDownload(function () use ($headers, $rows, $reportType) {
                echo "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";
                echo "<?mso-application progid=\"Excel.Sheet\"?>\n";
                echo "<Workbook xmlns=\"urn:schemas-microsoft-com:office:spreadsheet\" xmlns:ss=\"urn:schemas-microsoft-com:office:spreadsheet\">\n";
                echo "<Worksheet ss:Name=\"" . htmlspecialchars(substr($reportType, 0, 31), ENT_XML1) . "\">\n<Table>\n";

                echo "<Row>";
                foreach ($headers as $h) {
                    echo "<Cell><Data ss:Type=\"String\">" . htmlspecialchars($this->sanitizeCell((string) $h), ENT_XML1) . "</Data></Cell>";
                }
                echo "</Row>\n";

                foreach ($rows as $row) {
                    echo "<Row>";
                    foreach ($row as $cell) {
                        if (is_int($cell) || is_float($cell)) {
                            echo "<Cell><Data ss:Type=\"Number\">{$cell}</Data></Cell>";
                        } else {
                            echo "<Cell><Data ss:Type=\"String\">" . htmlspecialchars($this->sanitizeCell((string) ($cell ?? '')), ENT_XML1) . "</Data></Cell>";
                        }
                    }
                    echo "</Row>\n";
                }

                echo "</Table>\n</Worksheet>\n</Workbook>";
            }, $filename, [
                'Content-Type'        => 'application/vnd.ms-excel; charset=UTF-8',
                'Cache-Control'       => 'no-store, no-cache',
                'X-Content-Type-Options' => 'nosniff',
            ]);
        }

        return response()->streamDownload(function () use ($headers, $rows) {
            $out = fopen('php://output', 'w');
            if ($out === false) return;
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, array_map(fn ($h) => $this->sanitizeCell((string) $h), $headers));
            foreach ($rows as $row) {
                fputcsv($out, array_map(fn ($v) => is_numeric($v) ? $v : $this->sanitizeCell((string) ($v ?? '')), $row));
            }
            fclose($out);
        }, $filename, [
            'Content-Type'        => 'text/csv; charset=UTF-8',
            'Cache-Control'       => 'no-store, no-cache',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /**
     * Build headers & rows respecting RBAC financial gating.
     *
     * @return array{0: array<int, string>, 1: array<int, array<int, mixed>>}
     */
    protected function buildDataset(string $reportType, array $filters, ?User $user, array $access): array
    {
        $canFin = (bool) ($access['can_view_financials'] ?? false);

        if (in_array($reportType, ['customer_analytics', 'returning_customers', 'new_customers', 'inactive_customers'], true)) {
            if ($reportType === 'returning_customers') {
                $filters['customer_cohort_type'] = 'returning';
            } elseif ($reportType === 'new_customers') {
                $filters['customer_cohort_type'] = 'new';
            } elseif ($reportType === 'inactive_customers') {
                $filters['customer_classification'] = 'Inactive';
            }

            $res = $this->returningService->getCustomerPurchaseHistoryList($filters, $user);
            $headers = [
                'Customer Name', 'Mobile Number', 'Customer Type', 'First Invoice Date', 'Latest Invoice Date',
                'Total Invoices', 'Avg Days Between Purchases', 'Days Since Last Purchase',
                'Classification', 'Assigned Salesperson',
            ];
            if ($canFin) {
                array_splice($headers, 6, 0, ['Net Purchase Amount (Excl. GST)', 'Total Payments', 'Outstanding Balance', 'Average Invoice Value']);
            }

            $rows = [];
            foreach ($res['data'] as $r) {
                $row = [
                    $r['customer_name'],
                    $r['mobile_number'] ?? '',
                    $r['customer_type'] ?? '',
                    $r['first_invoice_date'],
                    $r['latest_invoice_date'],
                    $r['total_invoices'],
                ];
                if ($canFin) {
                    array_push(
                        $row,
                        $r['total_purchase_amount'] ?? 0,
                        $r['total_payments'] ?? 0,
                        $r['outstanding_balance'] ?? 0,
                        $r['average_invoice_value'] ?? 0
                    );
                }
                array_push(
                    $row,
                    $r['avg_days_between_purchases'] ?? '',
                    $r['days_since_last_purchase'],
                    $r['customer_classification'],
                    $r['assigned_salesperson']
                );
                $rows[] = $row;
            }
            return [$headers, $rows];
        }

        if ($reportType === 'invoice_analytics') {
            $res = $this->invoiceService->getPaymentAnalysis($filters, $user);
            $headers = ['Invoice No', 'Invoice Date', 'Due Date', 'Customer', 'Cohort', 'Branch', 'Salesperson', 'Status', 'Payment Bucket'];
            if ($canFin) {
                array_push($headers, 'Net Sales (Excl. GST)', 'Discount', 'Tax (GST)', 'Invoice Total', 'Paid Amount', 'Due Amount');
            }
            $rows = [];
            foreach ($res['invoices'] as $r) {
                $row = [
                    $r['invoice_no'],
                    $r['invoice_date'],
                    $r['due_date'] ?? '',
                    $r['customer_name'],
                    $r['customer_cohort'],
                    $r['branch_name'],
                    $r['salesperson_name'],
                    $r['status'],
                    $r['payment_bucket'],
                ];
                if ($canFin) {
                    array_push(
                        $row,
                        $r['net_sales'] ?? 0,
                        $r['discount_amount'] ?? 0,
                        $r['tax_amount'] ?? 0,
                        $r['total_amount'] ?? 0,
                        $r['paid_amount'] ?? 0,
                        $r['due_amount'] ?? 0
                    );
                }
                $rows[] = $row;
            }
            return [$headers, $rows];
        }

        if (in_array($reportType, ['repeat_purchase', 'product_repeat_purchase'], true)) {
            $res = $this->repeatProductService->getRepeatPurchaseAnalytics($filters, $user);
            $headers = [
                'Product Name', 'SKU', 'Brand', 'Category', 'Unit', 'Invoices',
                'Unique Customers', 'Repeat Customers', 'Returning Buyers', 'Repeat Rate (%)',
                'Total Qty', 'Avg Qty / Purchase', 'Avg Days Between Purchases',
            ];
            if ($canFin) {
                array_push($headers, 'Net Revenue (Excl. GST)', 'Returning Customer Revenue');
            }
            $rows = [];
            foreach ($res['products'] as $p) {
                $row = [
                    $p['product_name'],
                    $p['sku'] ?? '',
                    $p['brand'] ?? '',
                    $p['category'] ?? '',
                    $p['unit'] ?? '',
                    $p['invoice_count'],
                    $p['unique_customers'],
                    $p['repeat_customers'],
                    $p['returning_customers_buying'],
                    $p['repeat_purchase_rate_pct'],
                    $p['total_qty'],
                    $p['avg_qty_per_purchase'],
                    $p['avg_days_between_purchases'] ?? '',
                ];
                if ($canFin) {
                    array_push($row, $p['net_revenue'] ?? 0, $p['returning_customer_revenue'] ?? 0);
                }
                $rows[] = $row;
            }
            return [$headers, $rows];
        }

        if ($reportType === 'customer_cohorts') {
            $res = $this->retentionService->getCohorts($filters, $user);
            $maxOffset = (int) ($res['max_offset'] ?? 0);
            $headers = ['Cohort Month', 'Initial Customers'];
            for ($i = 0; $i <= $maxOffset; $i++) {
                $headers[] = "M+{$i} (%)";
            }
            $rows = [];
            foreach ($res['cohorts'] as $c) {
                $row = [$c['cohort_month'], $c['initial_count']];
                $byOffset = [];
                foreach ($c['periods'] as $p) {
                    $byOffset[$p['offset']] = $p['retention_pct'] . '% (' . $p['customers_count'] . ')';
                }
                for ($i = 0; $i <= $maxOffset; $i++) {
                    $row[] = $byOffset[$i] ?? '';
                }
                $rows[] = $row;
            }
            return [$headers, $rows];
        }

        // customer_segments
        $res = $this->segmentationService->getSegments($filters, $user);
        $headers = [
            'Customer Name', 'Phone', 'Type', 'First Purchase', 'Latest Purchase',
            'Invoices', 'Days Since Last Purchase', 'Avg Gap (Days)', 'Segment', 'RFM Score', 'Reason',
        ];
        if ($canFin) {
            array_splice($headers, 8, 0, ['Net Revenue (Excl. GST)', 'Avg Invoice Value']);
        }
        $rows = [];
        foreach ($res['data'] as $r) {
            $row = [
                $r['customer_name'],
                $r['phone'] ?? '',
                $r['customer_type'] ?? '',
                $r['first_invoice_date'],
                $r['latest_invoice_date'],
                $r['total_invoices'],
                $r['days_since_last_purchase'],
                $r['avg_days_between_purchases'] ?? '',
            ];
            if ($canFin) {
                array_push($row, $r['net_revenue'] ?? 0, $r['avg_invoice_value'] ?? 0);
            }
            array_push($row, $r['segment'], $r['rfm']['label'] ?? '', $r['segment_reason']);
            $rows[] = $row;
        }
        return [$headers, $rows];
    }

    /**
     * CSV / Spreadsheet formula-injection defense (AGENTS.md).
     */
    protected function sanitizeCell(string $value): string
    {
        if ($value !== '' && in_array($value[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
            return "'" . $value;
        }
        return $value;
    }
}
