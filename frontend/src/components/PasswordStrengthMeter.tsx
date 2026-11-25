// src/components/PasswordStrengthMeter.tsx
import React, { useMemo } from 'react';
import { Check, X, ShieldAlert, ShieldCheck } from 'lucide-react';

export interface PasswordCriteria {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  notSameAsCurrent?: boolean;
  matchesConfirm?: boolean;
}

interface PasswordStrengthMeterProps {
  password: string;
  currentPassword?: string;
  confirmPassword?: string;
  showConfirmCheck?: boolean;
  className?: string;
}

export function computePasswordCriteria(
  password: string,
  currentPassword?: string,
  confirmPassword?: string
): { criteria: PasswordCriteria; score: number; label: string; isValid: boolean } {
  const minLength = password.length >= 12;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password);

  const notSameAsCurrent = currentPassword ? password !== currentPassword : true;
  const matchesConfirm = confirmPassword ? password === confirmPassword : true;

  let passed = 0;
  if (minLength) passed++;
  if (hasUpper && hasLower) passed++;
  if (hasNumber) passed++;
  if (hasSpecial) passed++;

  const isValid = minLength && hasUpper && hasLower && hasNumber && hasSpecial && notSameAsCurrent && matchesConfirm;

  let score = passed;
  if (!minLength) score = Math.min(score, 1);
  if (!isValid && score === 4) score = 3;

  const labels = ['Very Weak', 'Weak', 'Fair', 'Good', 'Strong'];
  const label = labels[score] ?? 'Weak';

  return {
    criteria: {
      minLength,
      hasUpper,
      hasLower,
      hasNumber,
      hasSpecial,
      notSameAsCurrent,
      matchesConfirm,
    },
    score,
    label,
    isValid,
  };
}

export function PasswordStrengthMeter({
  password,
  currentPassword,
  confirmPassword,
  showConfirmCheck = false,
  className = '',
}: PasswordStrengthMeterProps) {
  const { criteria, score, label, isValid } = useMemo(() => {
    return computePasswordCriteria(password, currentPassword, confirmPassword);
  }, [password, currentPassword, confirmPassword]);

  if (!password) {
    return (
      <div className={`space-y-2 text-xs text-slate-500 ${className}`}>
        <p className="font-medium text-slate-600">Password requirements:</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> At least 12 characters
          </span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> Uppercase & lowercase letters
          </span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> At least 1 number (0-9)
          </span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> At least 1 special symbol (!@#$)
          </span>
        </div>
      </div>
    );
  }

  const getMeterColor = (s: number) => {
    switch (s) {
      case 0:
      case 1:
        return 'bg-rose-500';
      case 2:
        return 'bg-amber-500';
      case 3:
        return 'bg-blue-500';
      case 4:
        return 'bg-emerald-500';
      default:
        return 'bg-slate-200';
    }
  };

  const getTextColor = (s: number) => {
    switch (s) {
      case 0:
      case 1:
        return 'text-rose-600';
      case 2:
        return 'text-amber-600';
      case 3:
        return 'text-blue-600';
      case 4:
        return 'text-emerald-600';
      default:
        return 'text-slate-500';
    }
  };

  return (
    <div className={`space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 ${className}`}>
      {/* Strength bar */}
      <div>
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
            {isValid ? (
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 text-slate-400" />
            )}
            Password Strength:
          </span>
          <span className={`font-bold uppercase tracking-wider text-[11px] ${getTextColor(score)}`}>
            {label}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 h-1.5 w-full">
          {[1, 2, 3, 4].map((step) => (
            <div
              key={step}
              className={`h-full rounded-full transition-all duration-300 ${
                score >= step ? getMeterColor(score) : 'bg-slate-200'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Checklist */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px]">
        <div className="flex items-center gap-1.5">
          {criteria.minLength ? (
            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          ) : (
            <X className="h-3.5 w-3.5 text-slate-300 shrink-0" />
          )}
          <span className={criteria.minLength ? 'text-slate-700 font-medium' : 'text-slate-400'}>
            At least 12 characters
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {criteria.hasUpper && criteria.hasLower ? (
            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          ) : (
            <X className="h-3.5 w-3.5 text-slate-300 shrink-0" />
          )}
          <span
            className={
              criteria.hasUpper && criteria.hasLower ? 'text-slate-700 font-medium' : 'text-slate-400'
            }
          >
            Uppercase & lowercase
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {criteria.hasNumber ? (
            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          ) : (
            <X className="h-3.5 w-3.5 text-slate-300 shrink-0" />
          )}
          <span className={criteria.hasNumber ? 'text-slate-700 font-medium' : 'text-slate-400'}>
            At least 1 number (0-9)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {criteria.hasSpecial ? (
            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          ) : (
            <X className="h-3.5 w-3.5 text-slate-300 shrink-0" />
          )}
          <span className={criteria.hasSpecial ? 'text-slate-700 font-medium' : 'text-slate-400'}>
            At least 1 symbol (!@#$)
          </span>
        </div>

        {currentPassword !== undefined && (
          <div className="flex items-center gap-1.5 sm:col-span-2">
            {criteria.notSameAsCurrent ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            ) : (
              <X className="h-3.5 w-3.5 text-rose-500 shrink-0" />
            )}
            <span
              className={
                criteria.notSameAsCurrent ? 'text-slate-700 font-medium' : 'text-rose-600 font-medium'
              }
            >
              Different from current password
            </span>
          </div>
        )}

        {showConfirmCheck && confirmPassword !== undefined && confirmPassword.length > 0 && (
          <div className="flex items-center gap-1.5 sm:col-span-2">
            {criteria.matchesConfirm ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            ) : (
              <X className="h-3.5 w-3.5 text-rose-500 shrink-0" />
            )}
            <span
              className={
                criteria.matchesConfirm ? 'text-slate-700 font-medium' : 'text-rose-600 font-medium'
              }
            >
              Passwords match
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
