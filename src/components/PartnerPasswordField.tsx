import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { StaffMember } from '../types/audit';

interface PartnerPasswordFieldProps {
  currentUser: StaffMember;
  partnerPasswordConfigured: boolean;
  password: string;
  onPasswordChange: (value: string) => void;
  errorMessage?: string;
  onClaimPartnerPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
}

export const PartnerPasswordField: React.FC<PartnerPasswordFieldProps> = ({
  currentUser,
  partnerPasswordConfigured,
  password,
  onPasswordChange,
  errorMessage,
  onClaimPartnerPassword,
  disabled = false,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [setupError, setSetupError] = useState('');
  const [setupSuccess, setSetupSuccess] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);

  const isLocked = Boolean(currentUser.is_locked);
  const failedAttempts = currentUser.failed_login_attempts || 0;

  const handleClaimSubmit = async () => {
    setSetupError('');
    if (setupPassword.length < 8) {
      setSetupError('Password must be at least 8 characters long.');
      return;
    }
    if (!/[A-Z]/.test(setupPassword) || !/[a-z]/.test(setupPassword) || !/[0-9]/.test(setupPassword)) {
      setSetupError('Password must include uppercase, lowercase, and a number.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setSetupError('Passwords do not match.');
      return;
    }

    setIsClaiming(true);
    try {
      const res = await onClaimPartnerPassword(setupPassword);
      if (!res.ok) {
        setSetupError(res.error || 'Could not configure Partner password.');
        return;
      }
      setSetupPassword('');
      setSetupConfirm('');
      setSetupSuccess(true);
    } finally {
      setIsClaiming(false);
    }
  };

  if (isLocked) {
    return (
      <div className="rounded-md border border-[#FF5722]/60 bg-[#FF5722]/10 p-3 space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-bold text-[#FF5722]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>Partner Account Locked (5/5 Failed Attempts)</span>
        </div>
        <p className="text-[11px] text-[#303841]/85 leading-relaxed">
          High-impact Danger Zone actions are blocked until a <strong>System Admin</strong> unlocks{' '}
          <strong>{currentUser.name}</strong> in <strong>Staff &amp; Admin</strong>.
        </p>
      </div>
    );
  }

  if (!partnerPasswordConfigured) {
    return (
      <div className="rounded-md border border-[#76ABAE]/60 bg-[#76ABAE]/10 p-3.5 space-y-2.5">
        <div className="flex items-start gap-2">
          <KeyRound className="h-4 w-4 text-[#303841] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-[#303841]">
              First-Run Partner Password Setup Required
            </p>
            <p className="text-[11px] text-[#303841]/80 mt-0.5 leading-relaxed">
              This demo Partner profile (<strong>{currentUser.name}</strong>) has not set an account password yet. Choose a strong Partner password below (min 8 chars, uppercase, lowercase, number), then re-enter it to authorize this action.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-[#303841]">
              New Partner Password *
            </label>
            <input
              type="password"
              value={setupPassword}
              onChange={(e) => {
                setSetupPassword(e.target.value);
                setSetupError('');
              }}
              placeholder="e.g. StrongPass8"
              autoComplete="new-password"
              disabled={isClaiming || disabled}
              className="mt-1 w-full rounded border border-[#303841]/30 bg-white px-2.5 py-1.5 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#303841]">
              Confirm Password *
            </label>
            <input
              type="password"
              value={setupConfirm}
              onChange={(e) => {
                setSetupConfirm(e.target.value);
                setSetupError('');
              }}
              placeholder="Re-enter password"
              autoComplete="new-password"
              disabled={isClaiming || disabled}
              className="mt-1 w-full rounded border border-[#303841]/30 bg-white px-2.5 py-1.5 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
            />
          </div>
        </div>

        {setupError && (
          <p className="text-[11px] font-semibold text-[#FF5722] flex items-center gap-1">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            {setupError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={isClaiming || !setupPassword || !setupConfirm}
            onClick={handleClaimSubmit}
            className="inline-flex items-center gap-1.5 rounded bg-[#303841] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#232a31] disabled:opacity-40"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#76ABAE]" />
            {isClaiming ? 'Saving Password...' : 'Save Partner Password'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-bold text-[#303841]">
          Partner Password Verification <span className="text-[#FF5722]">*</span>
        </label>
        {failedAttempts > 0 && (
          <span className="font-mono text-[10px] font-bold text-[#FF5722]">
            Failed Attempts: {failedAttempts}/5
          </span>
        )}
      </div>

      {setupSuccess && (
        <div className="rounded border border-[#76ABAE]/50 bg-[#76ABAE]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#303841] flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-[#76ABAE] shrink-0" />
          Partner password configured. Enter it below to authorize this action.
        </div>
      )}

      <div className="relative">
        <input
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(e) => onPasswordChange(e.target.value)}
          disabled={disabled}
          autoComplete="current-password"
          placeholder={`Enter Partner password for ${currentUser.name}`}
          className="w-full rounded-md border border-[#303841]/30 bg-white pl-3 pr-9 py-2 text-xs text-[#303841] focus:border-[#FF5722] focus:outline-none disabled:bg-[#EFE8DD]/50"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShowPassword((prev) => !prev)}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#303841]/60 hover:text-[#303841]"
          aria-label={showPassword ? 'Hide password' : 'Show password'}
        >
          {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-[#FF5722]/55 bg-[#FF5722]/10 px-3 py-2 text-[11px] font-bold text-[#FF5722] flex items-start gap-1.5"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      ) : (
        <p className="text-[11px] text-[#303841]/65">
          Re-enter your Partner account password to authorize this action. Verified authentication is recorded in the immutable Activity Audit Trail (auto-locks after 5 failed attempts).
        </p>
      )}
    </div>
  );
};
