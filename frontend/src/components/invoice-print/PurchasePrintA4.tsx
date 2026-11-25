/**
 * PurchasePrintA4.tsx
 *
 * Professional A4-formatted printable Purchase Bill / Purchase Order.
 * Renders company header (buyer), supplier details (vendor), line items with
 * HSN/SAC, GST breakups, payment ledger, terms, and authorized signatory blocks.
 */
import React, { useMemo } from 'react';

export interface PurchasePrintProps {
  purchase: any;
}

const MONEY_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMoney(amount: unknown): string {
  const n = typeof amount === 'number' ? amount : Number(amount) || 0;
  return MONEY_FORMATTER.format(n);
}

function formatDate(val: unknown): string {
  if (!val) return '—';
  const str = String(val).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, y, m, d] = match;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return Number.isNaN(date.getTime()) ? str : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  const date = new Date(str);
  return Number.isNaN(date.getTime()) ? str : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function numberToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n: number): string => {
    let str = '';
    if (n >= 10000000) {
      str += `${inWords(Math.floor(n / 10000000))} Crore `;
      n %= 10000000;
    }
    if (n >= 100000) {
      str += `${inWords(Math.floor(n / 100000))} Lakh `;
      n %= 100000;
    }
    if (n >= 1000) {
      str += `${inWords(Math.floor(n / 1000))} Thousand `;
      n %= 1000;
    }
    if (n >= 100) {
      str += `${inWords(Math.floor(n / 100))} Hundred `;
      n %= 100;
    }
    if (n > 0) {
      if (n < 20) {
        str += a[n];
      } else {
        str += b[Math.floor(n / 10)];
        if (n % 10 > 0) str += ` ${a[n % 10]}`;
      }
    }
    return str.trim();
  };

  const whole = Math.floor(Math.abs(num));
  const fraction = Math.round((Math.abs(num) - whole) * 100);
  let result = inWords(whole);
  if (!result) result = 'Zero';
  result = `Rupees ${result}`;
  if (fraction > 0) {
    result += ` and ${inWords(fraction)} Paise`;
  }
  result += ' Only';
  return result;
}

export const PurchasePrintA4: React.FC<PurchasePrintProps> = ({ purchase }) => {
  if (!purchase) return null;

  const company = purchase.company;
  const branch = purchase.branch;
  const supplier = purchase.supplier;
  const items = purchase.items || [];
  const payments = purchase.payments || [];

  const subtotal = Number(purchase.subtotal) || 0;
  const orderDiscount = Number(purchase.order_discount || purchase.general_discount_amount) || 0;
  const taxAmount = Number(purchase.tax_amount) || 0;
  const packingCharges = Number(purchase.packing_charges) || 0;
  const shippingCharges = Number(purchase.shipping_charges) || 0;
  const otherCharges = Number(purchase.other_charges) || 0;
  const roundOff = Number(purchase.round_off) || 0;
  const grandTotal = Number(purchase.grand_total) || 0;
  const paidAmount = Number(purchase.paid_amount) || 0;
  const remainingDue = Math.max(0, grandTotal - paidAmount);

  // Computed tax breakups
  const { cgstTotal, sgstTotal, igstTotal } = useMemo(() => {
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    items.forEach((it: any) => {
      cgst += Number(it.cgst_amount) || 0;
      sgst += Number(it.sgst_amount) || 0;
      igst += Number(it.igst_amount) || 0;
    });
    return { cgstTotal: cgst, sgstTotal: sgst, igstTotal: igst };
  }, [items]);

  const supplierAddress = [
    supplier?.billing_street,
    supplier?.billing_city,
    supplier?.billing_state,
    supplier?.billing_pincode,
  ].filter(Boolean).join(', ') || supplier?.address || '—';

  const companyAddress = [
    branch?.address || company?.address,
    company?.city,
    company?.state,
    company?.pincode,
  ].filter(Boolean).join(', ') || 'Registered Business Office';

  return (
    <>
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm 12mm;
          }
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            background: #fff !important;
          }
          .no-print, header, nav, aside, footer, #floating-voice-agent {
            display: none !important;
          }
          #print-a4-area {
            display: block !important;
          }
          .a4-print-container {
            display: block !important;
            width: 100% !important;
            max-width: none !important;
            padding: 0 !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
          }
          table {
            page-break-inside: auto;
          }
          tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
          thead {
            display: table-header-group;
          }
          tfoot {
            display: table-footer-group;
          }
        }
      `}</style>

      <div className="a4-print-container bg-white text-slate-900 font-sans p-8 max-w-[820px] mx-auto text-xs leading-normal border border-slate-200 print:border-none print:p-0 print:m-0 print:max-w-none">
        {/* Header Banner */}
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4 mb-4">
          <div className="space-y-1">
            <h1 className="text-xl font-black uppercase tracking-wider text-slate-900">
              {company?.name || 'NIXA ERP ENTERPRISES'}
            </h1>
            {branch?.name && (
              <p className="text-xs font-semibold text-slate-700">{branch.name}</p>
            )}
            <p className="text-[11px] text-slate-600 max-w-sm">{companyAddress}</p>
            {company?.phone && (
              <p className="text-[11px] text-slate-600">Phone: {company.phone}</p>
            )}
            {company?.email && (
              <p className="text-[11px] text-slate-600">Email: {company.email}</p>
            )}
            {company?.gstin && (
              <p className="text-[11px] font-mono font-semibold text-slate-800">GSTIN: {company.gstin}</p>
            )}
          </div>

          <div className="text-right space-y-1">
            <span className="inline-block px-3 py-1 bg-slate-900 text-white text-xs font-bold uppercase tracking-widest rounded">
              Purchase Bill / Inward
            </span>
            <p className="text-sm font-bold text-slate-900 mt-1 font-mono">{purchase.purchase_number}</p>
            {purchase.bill_number && (
              <p className="text-[11px] text-slate-600">
                Vendor Bill #: <span className="font-semibold text-slate-800 font-mono">{purchase.bill_number}</span>
              </p>
            )}
            {purchase.reference_number && (
              <p className="text-[11px] text-slate-600">
                Ref #: <span className="font-semibold text-slate-800 font-mono">{purchase.reference_number}</span>
              </p>
            )}
            <p className="text-[11px] text-slate-600">
              Date: <span className="font-semibold text-slate-800">{formatDate(purchase.purchase_date)}</span>
            </p>
            {purchase.due_date && (
              <p className="text-[11px] text-slate-600">
                Due Date: <span className="font-semibold text-slate-800">{formatDate(purchase.due_date)}</span>
              </p>
            )}
          </div>
        </div>

        {/* Parties Block (Vendor & Destination) */}
        <div className="grid grid-cols-2 gap-4 mb-4 border border-slate-300 rounded p-3 bg-slate-50/50">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
              Supplier / Vendor (Billed By):
            </span>
            <p className="text-sm font-bold text-slate-900">{supplier?.name || 'Walk-in Vendor'}</p>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{supplierAddress}</p>
            {(supplier?.phone || supplier?.mobile) && (
              <p className="text-[11px] text-slate-600 mt-0.5">Phone: {supplier.phone || supplier.mobile}</p>
            )}
            {supplier?.email && (
              <p className="text-[11px] text-slate-600">Email: {supplier.email}</p>
            )}
            {(supplier?.gstin || supplier?.gst_number) && (
              <p className="text-[11px] font-mono font-semibold text-slate-800 mt-1">
                GSTIN: {supplier.gstin || supplier.gst_number}
              </p>
            )}
            {supplier?.pan && (
              <p className="text-[11px] font-mono text-slate-700">PAN: {supplier.pan}</p>
            )}
          </div>

          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
              Delivery Godown / Receiving Point:
            </span>
            <p className="text-sm font-bold text-slate-900">
              {purchase.warehouse || purchase.warehouseRelation?.name || 'Central Godown'}
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">Company: {company?.name || 'Nixa ERP'}</p>
            {branch?.name && (
              <p className="text-[11px] text-slate-600">Branch: {branch.name}</p>
            )}
            <div className="mt-2 pt-2 border-t border-slate-200">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Status: </span>
              <span className="font-semibold uppercase text-slate-800">
                {purchase.status || 'Received'}
              </span>
              {' · '}
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Payment: </span>
              <span className="font-semibold uppercase text-slate-800">
                {purchase.payment_status || 'Unpaid'}
              </span>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <table className="w-full border-collapse mb-4 text-[11px]">
          <thead>
            <tr className="bg-slate-900 text-white font-bold uppercase text-[10px] tracking-wider">
              <th className="py-2 px-2 text-center w-8">#</th>
              <th className="py-2 px-3 text-left">Item Description</th>
              <th className="py-2 px-2 text-center w-20">HSN/SAC</th>
              <th className="py-2 px-2 text-right w-16">Qty</th>
              <th className="py-2 px-2 text-left w-12">Unit</th>
              <th className="py-2 px-2 text-right w-20">Rate (₹)</th>
              <th className="py-2 px-2 text-right w-16">Disc</th>
              <th className="py-2 px-2 text-right w-16">Tax %</th>
              <th className="py-2 px-3 text-right w-24">Total (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 border border-slate-200">
            {items.map((it: any, index: number) => {
              const qty = Number(it.quantity) || 0;
              const rate = Number(it.purchase_price) || 0;
              const disc = Number(it.discount_amount) || 0;
              const gst = Number(it.gst_slab) || 0;
              const total = Number(it.total) || 0;

              return (
                <tr key={it.id || index} className="hover:bg-slate-50">
                  <td className="py-2 px-2 text-center text-slate-500 font-mono">{index + 1}</td>
                  <td className="py-2 px-3 text-slate-800 font-medium">
                    <div>{it.product_name || it.product?.name || `Product #${it.product_id}`}</div>
                    {it.sku && <span className="text-[10px] text-slate-400 font-mono">SKU: {it.sku}</span>}
                  </td>
                  <td className="py-2 px-2 text-center text-slate-600 font-mono">{it.hsn_sac_code || '—'}</td>
                  <td className="py-2 px-2 text-right font-semibold text-slate-800">{qty}</td>
                  <td className="py-2 px-2 text-left text-slate-600 uppercase">{it.unit || 'PCS'}</td>
                  <td className="py-2 px-2 text-right font-mono">{formatMoney(rate)}</td>
                  <td className="py-2 px-2 text-right font-mono text-slate-600">
                    {disc > 0 ? `-${formatMoney(disc)}` : '—'}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-slate-600">{gst > 0 ? `${gst}%` : '0%'}</td>
                  <td className="py-2 px-3 text-right font-bold text-slate-900 font-mono">{formatMoney(total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Summary and Tax Breakup */}
        <div className="grid grid-cols-2 gap-4 mb-4">
          {/* Left Side: Amount in Words & Notes */}
          <div className="space-y-3">
            <div className="p-3 border border-slate-200 rounded bg-slate-50/50">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                Amount In Words:
              </span>
              <p className="text-xs font-semibold text-slate-800 italic">
                {numberToIndianWords(grandTotal)}
              </p>
            </div>

            {(purchase.notes || purchase.internal_remarks) && (
              <div className="p-3 border border-slate-200 rounded text-[11px]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                  Notes & Terms:
                </span>
                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {purchase.notes || purchase.internal_remarks}
                </p>
              </div>
            )}

            {/* Payment Status Summary */}
            <div className="p-3 border border-slate-200 rounded bg-slate-50/50 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                Payment Summary:
              </span>
              <div className="flex justify-between text-slate-700">
                <span>Paid To Date:</span>
                <span className="font-semibold text-emerald-700 font-mono">₹{formatMoney(paidAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Balance Due:</span>
                <span className={`font-semibold font-mono ${remainingDue > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  ₹{formatMoney(remainingDue)}
                </span>
              </div>
            </div>
          </div>

          {/* Right Side: Totals Calculation */}
          <div className="border border-slate-200 rounded overflow-hidden">
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-1.5 px-3 text-slate-600">Subtotal</td>
                  <td className="py-1.5 px-3 text-right font-mono font-medium">₹{formatMoney(subtotal)}</td>
                </tr>
                {orderDiscount > 0 && (
                  <tr className="text-rose-600">
                    <td className="py-1.5 px-3">Order / General Discount</td>
                    <td className="py-1.5 px-3 text-right font-mono">-₹{formatMoney(orderDiscount)}</td>
                  </tr>
                )}
                {packingCharges > 0 && (
                  <tr>
                    <td className="py-1.5 px-3 text-slate-600">Packing Charges</td>
                    <td className="py-1.5 px-3 text-right font-mono">₹{formatMoney(packingCharges)}</td>
                  </tr>
                )}
                {shippingCharges > 0 && (
                  <tr>
                    <td className="py-1.5 px-3 text-slate-600">Shipping / Freight</td>
                    <td className="py-1.5 px-3 text-right font-mono">₹{formatMoney(shippingCharges)}</td>
                  </tr>
                )}
                {otherCharges > 0 && (
                  <tr>
                    <td className="py-1.5 px-3 text-slate-600">Other Charges</td>
                    <td className="py-1.5 px-3 text-right font-mono">₹{formatMoney(otherCharges)}</td>
                  </tr>
                )}
                {cgstTotal > 0 && (
                  <tr>
                    <td className="py-1.5 px-3 text-slate-600">CGST Total</td>
                    <td className="py-1.5 px-3 text-right font-mono">₹{formatMoney(cgstTotal)}</td>
                  </tr>
                )}
                {sgstTotal > 0 && (
                  <tr>
                    <td className="py-1.5 px-3 text-slate-600">SGST Total</td>
                    <td className="py-1.5 px-3 text-right font-mono">₹{formatMoney(sgstTotal)}</td>
                  </tr>
                )}
                {igstTotal > 0 && (
                  <tr>
                    <td className="py-1.5 px-3 text-slate-600">IGST Total</td>
                    <td className="py-1.5 px-3 text-right font-mono">₹{formatMoney(igstTotal)}</td>
                  </tr>
                )}
                {roundOff !== 0 && (
                  <tr>
                    <td className="py-1.5 px-3 text-slate-600">Round Off</td>
                    <td className="py-1.5 px-3 text-right font-mono">
                      {roundOff > 0 ? `+₹${formatMoney(roundOff)}` : `-₹${formatMoney(Math.abs(roundOff))}`}
                    </td>
                  </tr>
                )}
                <tr className="bg-slate-900 text-white font-bold text-sm">
                  <td className="py-2.5 px-3">Grand Total</td>
                  <td className="py-2.5 px-3 text-right font-mono text-base">₹{formatMoney(grandTotal)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Payment Ledger (if any) */}
        {payments.length > 0 && (
          <div className="mb-4 border border-slate-200 rounded p-3 text-[10px]">
            <span className="font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
              Payment Records:
            </span>
            <div className="grid grid-cols-4 font-semibold text-slate-600 border-b border-slate-200 pb-1 mb-1">
              <span>Date</span>
              <span>Method</span>
              <span>Ref #</span>
              <span className="text-right">Amount</span>
            </div>
            {payments.map((p: any, i: number) => (
              <div key={p.id || i} className="grid grid-cols-4 text-slate-700 py-0.5">
                <span>{formatDate(p.transaction_date || p.payment_date || p.created_at)}</span>
                <span className="capitalize">{p.payment_method || 'Cash'}</span>
                <span className="font-mono text-slate-500">{p.reference_no || '—'}</span>
                <span className="text-right font-mono font-semibold text-emerald-700">₹{formatMoney(p.amount)}</span>
              </div>
            ))}
          </div>
        )}

        {/* Signature Section */}
        <div className="mt-8 pt-8 border-t border-slate-300 grid grid-cols-2 text-center text-xs">
          <div className="space-y-12">
            <p className="text-slate-500">Supplier Acknowledgment</p>
            <div className="w-48 mx-auto border-t border-slate-400 pt-1 text-slate-600 font-medium">
              Supplier Signature & Stamp
            </div>
          </div>

          <div className="space-y-12">
            <p className="text-slate-500">For {company?.name || 'NIXA ERP ENTERPRISES'}</p>
            <div className="w-48 mx-auto border-t border-slate-400 pt-1 text-slate-600 font-medium">
              Authorized Godown Signatory
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default PurchasePrintA4;
