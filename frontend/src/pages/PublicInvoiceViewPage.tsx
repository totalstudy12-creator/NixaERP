import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  FiShield,
  FiPrinter,
  FiCheckCircle,
  FiAlertTriangle,
  FiPhone,
  FiArrowLeft,
  FiLock,
  FiRefreshCw,
  FiCopy,
  FiMessageCircle,
} from 'react-icons/fi';
import { apiClient } from '../api';
import InvoicePrintA4 from '../components/invoice-print/InvoicePrintA4';

/* ============================================================================
 * TYPES & CONSTANTS
 * ========================================================================== */

interface PublicInvoiceMetadata {
  success?: boolean;
  invoice_no: string;
  company_name: string;
  company_logo?: string | null;
  masked_mobile?: string;
  invoice_date?: string;
  payment_status?: string;
}

const MOBILE_REGEX = /^\d{10}$/;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;

const ATTM_KEY = (tok: string) => `pub_inv_att_${tok}`;
const LOCK_KEY = (tok: string) => `pub_inv_lock_${tok}`;

/** Safely validate a logo URL against common XSS/redirect tricks. */
function safeLogoUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const url = raw.trim();
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(url)) return url;
  // Same-origin relative path only — reject protocol-relative //evil.com
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  return null;
}

/* ============================================================================
 * COMPONENT
 * ========================================================================== */

export function PublicInvoiceViewPage() {
  const { token } = useParams<{ token: string }>();

  const [loading, setLoading] = useState(true);
  const [metadata, setMetadata] = useState<PublicInvoiceMetadata | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Verification
  const [mobileInput, setMobileInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [isVerified, setIsVerified] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [invoiceData, setInvoiceData] = useState<any | null>(null);
  const [copied, setCopied] = useState(false);

  // Rate-limit UI
  const [lockoutUntil, setLockoutUntil] = useState(0);
  const [lockoutRemaining, setLockoutRemaining] = useState(0);

  // Refs (stale-response guards + timers)
  const loadIdRef = useRef(0);
  const verifyIdRef = useRef(0);
  const attemptRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isLockedOut = lockoutUntil > Date.now();
  const isMobileValid = MOBILE_REGEX.test(mobileInput);
  const attemptsRemaining = Math.max(0, MAX_ATTEMPTS - attemptRef.current);

  /* ----- Load metadata (with stale-response guard) ----- */

  const loadMeta = useCallback(async () => {
    if (!token) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const loadId = ++loadIdRef.current;
    setLoading(true);
    setLoadError(null);
    setNotFound(false);

    try {
      const res: any = await apiClient.getPublicInvoiceMetadata(token);
      if (loadId !== loadIdRef.current || !mountedRef.current) return;

      if (res?.success) {
        setMetadata({
          success: true,
          invoice_no: String(res.invoice_no ?? ''),
          company_name: String(res.company_name ?? 'Business'),
          company_logo: res.company_logo ?? null,
          masked_mobile: res.masked_mobile ?? undefined,
          invoice_date: res.invoice_date ?? undefined,
          payment_status: res.payment_status ?? undefined,
        });
      } else {
        setNotFound(true);
      }
    } catch (err: any) {
      if (loadId !== loadIdRef.current || !mountedRef.current) return;
      const status = err?.response?.status;
      if (status === 404 || status === 410) {
        setNotFound(true);
      } else {
        setLoadError(
          err?.response?.data?.message ||
            err?.message ||
            'Unable to reach the server. Please check your connection.'
        );
      }
    } finally {
      if (loadId === loadIdRef.current && mountedRef.current) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  /* ----- Restore attempts/lockout from sessionStorage ----- */

  useEffect(() => {
    if (!token) return;
    try {
      const saved = Number(sessionStorage.getItem(ATTM_KEY(token)) || '0');
      if (Number.isFinite(saved) && saved >= 0) attemptRef.current = saved;
      const until = Number(sessionStorage.getItem(LOCK_KEY(token)) || '0');
      if (until > Date.now()) {
        setLockoutUntil(until);
        setLockoutRemaining(Math.ceil((until - Date.now()) / 1000));
      }
    } catch {
      /* ignore sessionStorage failures */
    }
  }, [token]);

  /* ----- Lockout countdown ----- */

  useEffect(() => {
    if (!lockoutUntil || lockoutUntil <= Date.now()) return;
    const id = setInterval(() => {
      const remaining = lockoutUntil - Date.now();
      if (remaining <= 0) {
        setLockoutUntil(0);
        setLockoutRemaining(0);
        attemptRef.current = 0;
        if (token) {
          try {
            sessionStorage.removeItem(ATTM_KEY(token));
            sessionStorage.removeItem(LOCK_KEY(token));
          } catch {
            /* ignore */
          }
        }
        clearInterval(id);
      } else {
        setLockoutRemaining(Math.ceil(remaining / 1000));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [lockoutUntil, token]);

  /* ----- Register a failed attempt (client-side) ----- */

  const registerFailedAttempt = useCallback(
    (fallbackMsg?: string) => {
      attemptRef.current += 1;
      if (token) {
        try {
          sessionStorage.setItem(ATTM_KEY(token), String(attemptRef.current));
        } catch {
          /* ignore */
        }
      }
      if (attemptRef.current >= MAX_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_MS;
        setLockoutUntil(until);
        setLockoutRemaining(Math.ceil(LOCKOUT_MS / 1000));
        if (token) {
          try {
            sessionStorage.setItem(LOCK_KEY(token), String(until));
          } catch {
            /* ignore */
          }
        }
        setVerifyError(
          `Too many incorrect attempts. Please wait ${Math.ceil(LOCKOUT_MS / 1000)} seconds.`
        );
      } else if (fallbackMsg) {
        setVerifyError(fallbackMsg);
      }
    },
    [token]
  );

  /* ----- Verify handler ----- */

  const handleVerify = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!token || verifying || isLockedOut || !isMobileValid) return;

      setVerifying(true);
      setVerifyError(null);
      const verifyId = ++verifyIdRef.current;

      try {
        const res: any = await apiClient.verifyPublicInvoice(token, mobileInput.trim());
        if (verifyId !== verifyIdRef.current || !mountedRef.current) return;

        if (res?.success && res?.data) {
          setInvoiceData(res.data);
          setIsVerified(true);
          // Clear counter on success
          attemptRef.current = 0;
          try {
            sessionStorage.removeItem(ATTM_KEY(token));
            sessionStorage.removeItem(LOCK_KEY(token));
          } catch {
            /* ignore */
          }
        } else {
          registerFailedAttempt(
            res?.message || 'Verification failed. Please check your mobile number.'
          );
        }
      } catch (err: any) {
        if (verifyId !== verifyIdRef.current || !mountedRef.current) return;
        const status = err?.response?.status;
        const msg =
          err?.response?.data?.message ||
          err?.message ||
          'Mobile number does not match our records for this invoice.';

        if (status === 429) {
          setVerifyError('Too many requests. Please wait a few minutes and try again.');
          setLockoutUntil(Date.now() + 5 * 60_000);
        } else if (status === 410) {
          setVerifyError('This invoice link has expired. Please contact the business for a new link.');
        } else if (status === 404) {
          setVerifyError('Invoice not found. The link may be invalid or removed.');
        } else if (status === 403) {
          setVerifyError('Access denied. Please contact the business.');
        } else {
          registerFailedAttempt(msg);
        }
      } finally {
        if (verifyId === verifyIdRef.current && mountedRef.current) setVerifying(false);
      }
    },
    [token, verifying, isLockedOut, isMobileValid, mobileInput, registerFailedAttempt]
  );

  /* ----- Copy link (with fallback) ----- */

  const handleCopyLink = useCallback(async () => {
    const url = window.location.href;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        // Legacy fallback for insecure contexts
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      if (!mountedRef.current) return;
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopied(false);
      }, 2500);
    } catch {
      if (mountedRef.current) {
        setVerifyError('Could not copy link — please copy the URL from your browser bar.');
      }
    }
  }, []);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  /* ========================================================================
   * EARLY STATES
   * ===================================================================== */

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3" role="status" aria-live="polite">
          <div
            className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-slate-700">
            Connecting to secure customer portal…
          </p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-lg border border-slate-200">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-amber-50 text-amber-600">
            <FiRefreshCw size={28} />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-1">Connection Issue</h2>
          <p className="text-xs text-slate-500 mb-6">{loadError}</p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadMeta()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
            >
              <FiRefreshCw size={14} /> Try Again
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <FiArrowLeft size={14} /> Return to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !metadata) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-lg border border-slate-200">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <FiAlertTriangle size={28} />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-1">Invoice Not Found</h2>
          <p className="text-xs text-slate-500 mb-6">
            The link you followed may be invalid, expired, or removed. Please contact the business
            for a new link.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            <FiArrowLeft size={14} /> Return to Home
          </Link>
        </div>
      </div>
    );
  }

  const logoUrl = safeLogoUrl(metadata.company_logo);
  const initial = (metadata.company_name || 'B').charAt(0).toUpperCase();

  /* ========================================================================
   * MAIN RENDER
   * ===================================================================== */

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col print:bg-white print:min-h-0">
      {/* Print-specific layout (no blank pages, clean A4) */}
      <style>{`
        @media print {
          body { background: #fff !important; }
          .no-print { display: none !important; }
          main { padding: 0 !important; }
          @page { size: A4; margin: 6mm; }
        }
      `}</style>

      {/* Top Header */}
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur px-4 py-3 sm:px-6 sticky top-0 z-40 shadow-xs no-print">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={metadata.company_name}
                className="h-8 w-8 rounded-lg object-contain border border-slate-100 shrink-0"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  // Fallback to initial if the image fails to load
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-xs font-extrabold text-white shrink-0">
                {initial}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-xs font-bold text-slate-900 uppercase tracking-tight truncate">
                {metadata.company_name}
              </h1>
              <div className="flex items-center gap-2 text-[11px]">
                <p className="text-slate-500 font-mono truncate">Invoice #{metadata.invoice_no}</p>
                {metadata.payment_status && (
                  <span
                    className={`px-1.5 py-0.5 rounded font-semibold uppercase tracking-wide ${
                      metadata.payment_status.toLowerCase() === 'paid'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {metadata.payment_status}
                  </span>
                )}
              </div>
            </div>
          </div>

          {isVerified && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyLink}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                aria-label="Copy invoice link"
              >
                {copied ? (
                  <FiCheckCircle size={13} className="text-emerald-600" />
                ) : (
                  <FiCopy size={13} />
                )}
                {copied ? 'Copied' : 'Share Link'}
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
                aria-label="Print or save invoice as PDF"
              >
                <FiPrinter size={14} /> Print / Save PDF
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 p-3 sm:p-6 flex flex-col items-center justify-start">
        {!isVerified ? (
          /* Verification Card */
          <div className="w-full max-w-md my-auto rounded-2xl bg-white p-6 sm:p-8 shadow-xl border border-slate-200">
            <div className="text-center mb-6">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 shadow-xs">
                <FiShield size={24} />
              </div>
              <h2 className="text-lg font-bold text-slate-900">Verify Your Mobile Number</h2>
              <p className="text-xs text-slate-500 mt-1">
                To view Tax Invoice{' '}
                <strong className="text-slate-800">#{metadata.invoice_no}</strong>
                {metadata.invoice_date ? ` dated ${metadata.invoice_date}` : ''}, enter your
                registered mobile number below.
              </p>
              {metadata.masked_mobile && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-mono text-slate-600">
                  <FiLock size={11} className="text-slate-400" />
                  <span>Registered: {metadata.masked_mobile}</span>
                </div>
              )}
            </div>

            {verifyError && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <FiAlertTriangle className="shrink-0 mt-0.5" size={15} />
                <span>{verifyError}</span>
              </div>
            )}

            <form onSubmit={handleVerify} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="public-invoice-mobile"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Mobile Number
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-slate-400">
                    <FiPhone size={14} />
                    <span className="text-xs font-bold text-slate-600 border-r border-slate-200 pr-1.5">
                      +91
                    </span>
                  </div>
                  <input
                    id="public-invoice-mobile"
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    maxLength={10}
                    autoComplete="tel-national"
                    value={mobileInput}
                    onChange={(e) => {
                      // Digits only, max 10
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setMobileInput(digits);
                    }}
                    placeholder="Enter 10-digit mobile number"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-16 pr-3 text-sm font-semibold text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 placeholder:text-slate-400 placeholder:font-normal disabled:bg-slate-50 disabled:cursor-not-allowed"
                    disabled={verifying || isLockedOut}
                    autoFocus
                    required
                    aria-describedby="mobile-help"
                  />
                </div>
                <p id="mobile-help" className="mt-1.5 text-[11px] text-slate-400">
                  No password required. Enter the mobile number provided at the time of purchase.
                </p>
                {attemptRef.current > 0 && !isLockedOut && (
                  <p className="mt-1 text-[11px] font-medium text-amber-700">
                    {attemptsRemaining} of {MAX_ATTEMPTS} attempts remaining.
                  </p>
                )}
                {isLockedOut && (
                  <p className="mt-1 text-[11px] font-medium text-rose-700">
                    Locked out. Try again in {lockoutRemaining}s.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={verifying || !isMobileValid || isLockedOut}
                className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {verifying ? (
                  <>
                    <FiRefreshCw className="animate-spin" size={14} />
                    Verifying…
                  </>
                ) : isLockedOut ? (
                  <>
                    <FiLock size={14} />
                    Try again in {lockoutRemaining}s
                  </>
                ) : (
                  <>
                    <FiCheckCircle size={15} />
                    View My Invoice
                  </>
                )}
              </button>
            </form>

            {attemptRef.current >= 3 && !isLockedOut && (
              <div className="mt-4 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 flex items-start gap-2">
                <FiMessageCircle size={13} className="shrink-0 mt-0.5" />
                <span>
                  Not sure which number was used? Please contact the business directly to verify.
                </span>
              </div>
            )}

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-[11px] text-slate-400">
              <FiLock size={12} />
              <span>256-bit Encrypted Customer Portal • Nixa ERP</span>
            </div>
          </div>
        ) : (
          /* Verified Invoice View */
          <div className="w-full flex flex-col items-center">
            {/* Floating mobile print button */}
            <div className="fixed bottom-4 right-4 z-40 sm:hidden no-print">
              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-xs font-bold text-white shadow-xl shadow-indigo-600/30"
                aria-label="Print or save invoice as PDF"
              >
                <FiPrinter size={16} /> Print / Save PDF
              </button>
            </div>

            <div className="w-full flex justify-center">
              {invoiceData ? (
                <InvoicePrintA4 invoice={invoiceData} />
              ) : (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-700">
                  Invoice data could not be loaded. Please refresh the page.
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default PublicInvoiceViewPage;