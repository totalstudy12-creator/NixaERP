<?php

namespace App\Services\Wuapi;

use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Setting;

/**
 * Clean, pure-PHP PDF 1.4 generator for commercial ERP documents (Invoices, Ledgers, Receipts).
 * Generates standards-compliant, lightweight binary PDF streams with zero external dependencies.
 */
class SimplePdfBuilder
{
    protected array $objects = [];
    protected array $offsets = [];
    protected int $objectCount = 0;
    protected array $pages = [];
    protected string $pageContent = '';
    protected float $pageWidth = 595.28;  // A4 points (8.27 in)
    protected float $pageHeight = 841.89; // A4 points (11.69 in)
    protected string $currentFont = 'F1'; // F1 = Helvetica, F2 = Helvetica-Bold
    protected float $currentFontSize = 10.0;

    public function __construct()
    {
        $this->startNewPage();
    }

    public function startNewPage(): self
    {
        if (!empty($this->pageContent)) {
            $this->pages[] = $this->pageContent;
            $this->pageContent = '';
        }
        return $this;
    }

    public function setFont(string $fontName = 'Helvetica', float $size = 10.0): self
    {
        $this->currentFont = (strtolower($fontName) === 'bold' || str_contains(strtolower($fontName), 'bold')) ? 'F2' : 'F1';
        $this->currentFontSize = $size;
        $this->pageContent .= sprintf("/%s %.2f Tf\n", $this->currentFont, $size);
        return $this;
    }

    public function setTextColor(float $r, float $g, float $b): self
    {
        $this->pageContent .= sprintf("%.3f %.3f %.3f rg\n", $r / 255.0, $g / 255.0, $b / 255.0);
        return $this;
    }

    public function setFillColor(float $r, float $g, float $b): self
    {
        $this->pageContent .= sprintf("%.3f %.3f %.3f rg\n", $r / 255.0, $g / 255.0, $b / 255.0);
        return $this;
    }

    public function setStrokeColor(float $r, float $g, float $b): self
    {
        $this->pageContent .= sprintf("%.3f %.3f %.3f RG\n", $r / 255.0, $g / 255.0, $b / 255.0);
        return $this;
    }

    public function setLineWidth(float $width): self
    {
        $this->pageContent .= sprintf("%.2f w\n", $width);
        return $this;
    }

    public function addRect(float $x, float $y, float $w, float $h, bool $fill = true, bool $stroke = false): self
    {
        $pdfY = $this->pageHeight - $y - $h;
        $op = ($fill && $stroke) ? 'B' : ($fill ? 'f' : 'S');
        $this->pageContent .= sprintf("%.2f %.2f %.2f %.2f re %s\n", $x, $pdfY, $w, $h, $op);
        return $this;
    }

    public function addLine(float $x1, float $y1, float $x2, float $y2): self
    {
        $pdfY1 = $this->pageHeight - $y1;
        $pdfY2 = $this->pageHeight - $y2;
        $this->pageContent .= sprintf("%.2f %.2f m %.2f %.2f l S\n", $x1, $pdfY1, $x2, $pdfY2);
        return $this;
    }

    public function addText(float $x, float $y, string $text, string $align = 'left'): self
    {
        $cleanText = $this->sanitizeText($text);
        $pdfY = $this->pageHeight - $y;

        // Approximate text width estimation for alignment
        if ($align === 'right' || $align === 'center') {
            $approxWidth = strlen($cleanText) * ($this->currentFontSize * 0.52);
            if ($align === 'right') {
                $x -= $approxWidth;
            } elseif ($align === 'center') {
                $x -= ($approxWidth / 2);
            }
        }

        $this->pageContent .= "BT\n";
        $this->pageContent .= sprintf("/%s %.2f Tf\n", $this->currentFont, $this->currentFontSize);
        $this->pageContent .= sprintf("%.2f %.2f Td\n", $x, $pdfY);
        $this->pageContent .= sprintf("(%s) Tj\n", $cleanText);
        $this->pageContent .= "ET\n";

        return $this;
    }

    protected function sanitizeText(string $text): string
    {
        // Strip or replace non-ASCII characters for standard Type 1 Helvetica font
        $text = iconv('UTF-8', 'ISO-8859-1//TRANSLIT//IGNORE', $text) ?: $text;
        $text = str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $text);
        return preg_replace('/[\r\n\t]/', ' ', $text);
    }

    public function build(): string
    {
        if (!empty($this->pageContent)) {
            $this->pages[] = $this->pageContent;
            $this->pageContent = '';
        }

        $totalPages = count($this->pages);
        if ($totalPages === 0) {
            $this->pages[] = "BT /F1 12 Tf 50 750 Td (Document) Tj ET\n";
            $totalPages = 1;
        }

        $buffer = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
        $this->offsets = [];
        $this->objectCount = 0;

        // Object 1: Catalog
        $this->offsets[1] = strlen($buffer);
        $buffer .= "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";

        // Object 2: Pages root
        $kids = [];
        for ($i = 0; $i < $totalPages; $i++) {
            $pageObjId = 5 + ($i * 2);
            $kids[] = "{$pageObjId} 0 R";
        }
        $kidsStr = implode(' ', $kids);

        $this->offsets[2] = strlen($buffer);
        $buffer .= "2 0 obj\n<< /Type /Pages /Kids [{$kidsStr}] /Count {$totalPages} >>\nendobj\n";

        // Object 3: Font Helvetica
        $this->offsets[3] = strlen($buffer);
        $buffer .= "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n";

        // Object 4: Font Helvetica-Bold
        $this->offsets[4] = strlen($buffer);
        $buffer .= "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n";

        // For each page: Page Object + Content Stream Object
        for ($i = 0; $i < $totalPages; $i++) {
            $pageObjId = 5 + ($i * 2);
            $contentObjId = $pageObjId + 1;
            $content = $this->pages[$i];
            $contentLen = strlen($content);

            $this->offsets[$pageObjId] = strlen($buffer);
            $buffer .= "{$pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {$this->pageWidth} {$this->pageHeight}] /Contents {$contentObjId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>\nendobj\n";

            $this->offsets[$contentObjId] = strlen($buffer);
            $buffer .= "{$contentObjId} 0 obj\n<< /Length {$contentLen} >>\nstream\n{$content}\nendstream\nendobj\n";
        }

        $xrefStart = strlen($buffer);
        $totalObjCount = 4 + ($totalPages * 2);

        $buffer .= "xref\n";
        $buffer .= "0 " . ($totalObjCount + 1) . "\n";
        $buffer .= "0000000000 65535 f \n";
        for ($id = 1; $id <= $totalObjCount; $id++) {
            $buffer .= sprintf("%010d 00000 n \n", $this->offsets[$id]);
        }

        $buffer .= "trailer\n";
        $buffer .= "<< /Size " . ($totalObjCount + 1) . " /Root 1 0 R >>\n";
        $buffer .= "startxref\n";
        $buffer .= "{$xrefStart}\n";
        $buffer .= "%%EOF\n";

        return $buffer;
    }

    /**
     * Generate standard Invoice PDF
     */
    public static function generateInvoicePdf(Invoice $invoice): string
    {
        $pdf = new self();
        $companyName = $invoice->company->name ?? Setting::where('key', 'company_name')->value('value') ?? 'NixaERP';
        $companyPhone = $invoice->company->phone ?? Setting::where('key', 'company_phone')->value('value') ?? '';
        $companyGst = $invoice->company->gst_number ?? Setting::where('key', 'gst_number')->value('value') ?? '';

        // Header Background Banner
        $pdf->setFillColor(30, 41, 59)->addRect(30, 30, 535, 75, true, false);

        // Header Text
        $pdf->setTextColor(255, 255, 255)
            ->setFont('bold', 18)->addText(45, 60, strtoupper($companyName))
            ->setFont('regular', 9)->addText(45, 76, "GSTIN: " . ($companyGst ?: 'N/A') . " | Phone: " . ($companyPhone ?: 'N/A'))
            ->setFont('bold', 16)->addText(545, 60, "TAX INVOICE", 'right')
            ->setFont('regular', 10)->addText(545, 76, "# " . ($invoice->invoice_no ?? 'INV'), 'right');

        // Invoice Meta Cards
        $pdf->setFillColor(248, 250, 252)->addRect(30, 115, 260, 95, true, false);
        $pdf->setFillColor(248, 250, 252)->addRect(305, 115, 260, 95, true, false);

        // Billed To
        $customerName = $invoice->customer_name ?: ($invoice->customer->name ?? 'Valued Customer');
        $customerPhone = $invoice->phone_no ?: ($invoice->customer->phone ?? $invoice->customer->contact_no ?? '');
        $customerGst = $invoice->gstin ?: ($invoice->customer->gst_number ?? '');

        $pdf->setTextColor(100, 116, 139)->setFont('bold', 9)->addText(45, 130, "BILLED TO");
        $pdf->setTextColor(15, 23, 42)->setFont('bold', 11)->addText(45, 147, substr($customerName, 0, 35));
        $pdf->setTextColor(71, 85, 105)->setFont('regular', 9)
            ->addText(45, 162, "Contact: " . ($customerPhone ?: 'N/A'))
            ->addText(45, 176, "GSTIN: " . ($customerGst ?: 'Unregistered'))
            ->addText(45, 190, substr($invoice->customer_address ?: ($invoice->billing_city ?: 'India'), 0, 45));

        // Invoice Details
        $pdf->setTextColor(100, 116, 139)->setFont('bold', 9)->addText(320, 130, "INVOICE DETAILS");
        $pdf->setTextColor(71, 85, 105)->setFont('regular', 9)
            ->addText(320, 147, "Invoice Date: " . ($invoice->invoice_date ?? now()->format('Y-m-d')))
            ->addText(320, 162, "Due Date: " . ($invoice->due_date ?? 'Immediate'))
            ->addText(320, 176, "Status: " . strtoupper($invoice->status ?? 'UNPAID'))
            ->addText(320, 190, "Payment Mode: " . strtoupper($invoice->payment_type ?? 'Cash/Bank'));

        // Table Header
        $pdf->setFillColor(226, 232, 240)->addRect(30, 225, 535, 22, true, false);
        $pdf->setTextColor(30, 41, 59)->setFont('bold', 9)
            ->addText(40, 239, "S.N.")
            ->addText(80, 239, "ITEM DESCRIPTION")
            ->addText(320, 239, "QTY", 'center')
            ->addText(390, 239, "RATE (INR)", 'right')
            ->addText(460, 239, "TAX (INR)", 'right')
            ->addText(550, 239, "AMOUNT (INR)", 'right');

        // Table Items
        $items = $invoice->items ?? [];
        $y = 260;
        $i = 1;

        if (count($items) > 0) {
            foreach ($items as $item) {
                if ($y > 720) {
                    $pdf->startNewPage();
                    $y = 50;
                }
                $pdf->setTextColor(51, 65, 85)->setFont('regular', 9)
                    ->addText(40, $y, (string)$i++)
                    ->addText(80, $y, substr($item->product_name ?? $item->product?->name ?? 'Product item', 0, 36))
                    ->addText(320, $y, (string)($item->quantity ?? 1), 'center')
                    ->addText(390, $y, number_format((float)($item->unit_price ?? 0), 2), 'right')
                    ->addText(460, $y, number_format((float)($item->tax_amount ?? 0), 2), 'right')
                    ->addText(550, $y, number_format((float)($item->total_amount ?? 0), 2), 'right');

                $pdf->setStrokeColor(241, 245, 249)->addLine(30, $y + 6, 565, $y + 6);
                $y += 20;
            }
        } else {
            $pdf->setTextColor(51, 65, 85)->setFont('regular', 9)
                ->addText(40, $y, "1")
                ->addText(80, $y, "Total Invoice Billable Services / Goods")
                ->addText(320, $y, "1", 'center')
                ->addText(390, $y, number_format((float)$invoice->total_amount, 2), 'right')
                ->addText(460, $y, number_format((float)($invoice->tax_amount ?? 0), 2), 'right')
                ->addText(550, $y, number_format((float)$invoice->total_amount, 2), 'right');
            $y += 24;
        }

        // Summary Card at bottom right
        $totalY = max($y + 15, 480);
        $pdf->setFillColor(248, 250, 252)->addRect(325, $totalY, 240, 90, true, false);
        $pdf->setTextColor(71, 85, 105)->setFont('regular', 9)
            ->addText(340, $totalY + 20, "Subtotal:")
            ->addText(545, $totalY + 20, "INR " . number_format((float)($invoice->total_amount - ($invoice->tax_amount ?? 0)), 2), 'right')
            ->addText(340, $totalY + 38, "Taxes & Cess:")
            ->addText(545, $totalY + 38, "INR " . number_format((float)($invoice->tax_amount ?? 0), 2), 'right');

        $pdf->setStrokeColor(226, 232, 240)->addLine(335, $totalY + 48, 555, $totalY + 48);

        $pdf->setTextColor(15, 23, 42)->setFont('bold', 12)
            ->addText(340, $totalY + 70, "Grand Total:")
            ->addText(545, $totalY + 70, "INR " . number_format((float)$invoice->total_amount, 2), 'right');

        // Footer Note
        $pdf->setTextColor(148, 163, 184)->setFont('regular', 8)
            ->addText(30, 800, "This is a computer-generated tax invoice issued via NixaERP. No physical signature required.")
            ->addText(565, 800, "Page 1 of 1", 'right');

        return $pdf->build();
    }

    /**
     * Generate Customer Ledger / Statement PDF
     */
    public static function generateLedgerPdf(Customer $customer, array $ledgerEntries, string $startDate, string $endDate): string
    {
        $pdf = new self();
        $companyName = Setting::where('key', 'company_name')->value('value') ?? 'NixaERP Enterprise';

        // Header Banner
        $pdf->setFillColor(15, 23, 42)->addRect(30, 30, 535, 75, true, false);
        $pdf->setTextColor(255, 255, 255)
            ->setFont('bold', 18)->addText(45, 60, strtoupper($companyName))
            ->setFont('regular', 9)->addText(45, 76, "STATEMENT OF ACCOUNT / CUSTOMER LEDGER")
            ->setFont('bold', 14)->addText(545, 60, "LEDGER STATEMENT", 'right')
            ->setFont('regular', 9)->addText(545, 76, "Period: {$startDate} to {$endDate}", 'right');

        // Customer Info Card
        $pdf->setFillColor(248, 250, 252)->addRect(30, 115, 535, 55, true, false);
        $pdf->setTextColor(100, 116, 139)->setFont('bold', 9)->addText(45, 130, "CUSTOMER ACCOUNT:");
        $pdf->setTextColor(15, 23, 42)->setFont('bold', 11)->addText(170, 130, $customer->name);
        $pdf->setTextColor(71, 85, 105)->setFont('regular', 9)
            ->addText(45, 150, "Phone: " . ($customer->effective_whats_app_number ?? $customer->phone ?? 'N/A'))
            ->addText(220, 150, "GSTIN: " . ($customer->gst_number ?? 'Unregistered'))
            ->addText(400, 150, "Current Due: INR " . number_format((float)($customer->outstanding_amount ?? 0), 2));

        // Table Header
        $pdf->setFillColor(226, 232, 240)->addRect(30, 185, 535, 22, true, false);
        $pdf->setTextColor(30, 41, 59)->setFont('bold', 9)
            ->addText(40, 199, "DATE")
            ->addText(110, 199, "REF / TYPE")
            ->addText(240, 199, "DESCRIPTION")
            ->addText(380, 199, "DEBIT (+)", 'right')
            ->addText(460, 199, "CREDIT (-)", 'right')
            ->addText(550, 199, "BALANCE", 'right');

        $y = 220;
        foreach ($ledgerEntries as $entry) {
            if ($y > 750) {
                $pdf->startNewPage();
                $y = 50;
            }

            $date = $entry['date'] ?? now()->format('Y-m-d');
            $ref = $entry['reference_no'] ?? $entry['type'] ?? 'TXN';
            $desc = substr($entry['description'] ?? 'Transaction entry', 0, 26);
            $debit = (float)($entry['debit'] ?? 0);
            $credit = (float)($entry['credit'] ?? 0);
            $bal = (float)($entry['running_balance'] ?? 0);

            $pdf->setTextColor(51, 65, 85)->setFont('regular', 8)
                ->addText(40, $y, $date)
                ->addText(110, $y, substr($ref, 0, 18))
                ->addText(240, $y, $desc)
                ->addText(380, $y, $debit > 0 ? number_format($debit, 2) : '-', 'right')
                ->addText(460, $y, $credit > 0 ? number_format($credit, 2) : '-', 'right')
                ->addText(550, $y, number_format($bal, 2), 'right');

            $pdf->setStrokeColor(241, 245, 249)->addLine(30, $y + 5, 565, $y + 5);
            $y += 18;
        }

        // Summary Line
        $pdf->setTextColor(15, 23, 42)->setFont('bold', 10)
            ->addText(45, $y + 20, "Closing Outstanding Balance: INR " . number_format((float)($customer->outstanding_amount ?? 0), 2));

        $pdf->setTextColor(148, 163, 184)->setFont('regular', 8)
            ->addText(30, 800, "Automated customer statement generated from NixaERP ledger records.");

        return $pdf->build();
    }

    /**
     * Generate Payment Receipt PDF
     */
    public static function generatePaymentReceiptPdf(Payment $payment): string
    {
        $pdf = new self();
        $companyName = Setting::where('key', 'company_name')->value('value') ?? 'NixaERP Enterprise';

        // Header
        $pdf->setFillColor(16, 149, 106)->addRect(30, 30, 535, 75, true, false);
        $pdf->setTextColor(255, 255, 255)
            ->setFont('bold', 18)->addText(45, 60, strtoupper($companyName))
            ->setFont('regular', 9)->addText(45, 76, "OFFICIAL PAYMENT RECEIPT ACKNOWLEDGMENT")
            ->setFont('bold', 14)->addText(545, 60, "RECEIPT ACKNOWLEDGMENT", 'right')
            ->setFont('regular', 9)->addText(545, 76, "# " . ($payment->payment_number ?? $payment->reference_no ?? 'REC-' . $payment->id), 'right');

        // Receipt Card
        $pdf->setFillColor(248, 250, 252)->addRect(30, 120, 535, 140, true, false);

        $customerName = $payment->customer->name ?? $payment->customer_name ?? 'Valued Customer';
        $pdf->setTextColor(15, 23, 42)->setFont('bold', 14)->addText(50, 145, "Received with thanks from:")
            ->setTextColor(16, 149, 106)->setFont('bold', 16)->addText(50, 170, $customerName);

        $pdf->setTextColor(71, 85, 105)->setFont('regular', 10)
            ->addText(50, 195, "Date of Payment: " . ($payment->payment_date ?? now()->format('Y-m-d')))
            ->addText(50, 212, "Payment Mode: " . strtoupper($payment->payment_method ?? 'Cash/Bank Transfer'))
            ->addText(50, 230, "Transaction Ref: " . ($payment->transaction_id ?? $payment->reference_no ?? 'N/A'));

        $pdf->setTextColor(15, 23, 42)->setFont('bold', 12)->addText(350, 195, "Amount Received:")
            ->setTextColor(16, 149, 106)->setFont('bold', 20)->addText(350, 225, "INR " . number_format((float)$payment->amount, 2));

        // Footer Note
        $pdf->setTextColor(148, 163, 184)->setFont('regular', 8)
            ->addText(30, 800, "This is an official system-generated payment confirmation. Thank you for your business!");

        return $pdf->build();
    }
}
