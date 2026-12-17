import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { Department, StaffMember } from '../types/audit';
import { DEFAULT_SEED_PASSWORD } from '../data/roster';
import { generateSalt, hashPassword, verifyPassword } from '../utils/authCrypto';
import { getIdentityRoleSummary } from '../utils/permissions';
import { getDepartmentLabel } from '../utils/rpg7';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SIGN_UP_DEPARTMENTS: Array<{ key: Department; label: string }> = [
  { key: 'AUDIT', label: 'Audit' },
  { key: 'ACCOUNTS', label: 'Accounts' },
  { key: 'FINANCE', label: 'Finance' },
];

interface AuthLandingViewProps {
  roster: StaffMember[];
  initialEmail?: string;
  signedOutNotice?: string;
  onLoginSuccess: (staff: StaffMember) => void;
  onUpdateRosterMember: (updated: StaffMember) => void;
  onRegisterMember: (created: StaffMember) => void;
  onSend2FACodeNotification: (email: string, name: string, code: string, purpose: string) => void;
  onAuditSecurityEvent: (
    action: 'USER_REGISTERED' | 'USER_PASSWORD_RESET' | 'USER_LOCKED_OUT',
    staff: StaffMember,
    summary: string
  ) => void;
}

type AuthTab = 'SIGN_IN' | 'SIGN_UP' | 'FORGOT_PASSWORD';

function validatePasswordLength(pw: string): string | null {
  if (!pw || pw.length < 6) {
    return 'Password must be at least 6 characters long.';
  }
  return null;
}

function generateSixDigitCode(): string {
  const arr = new Uint32Array(1);
  window.crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

export const AuthLandingView: React.FC<AuthLandingViewProps> = ({
  roster,
  initialEmail = '',
  signedOutNotice = '',
  onLoginSuccess,
  onUpdateRosterMember,
  onRegisterMember,
  onSend2FACodeNotification,
  onAuditSecurityEvent,
}) => {
  const [tab, setTab] = useState<AuthTab>('SIGN_IN');
  const [email, setEmail] = useState(initialEmail);
  const [fullName, setFullName] = useState('');
  const [selectedDepartments, setSelectedDepartments] = useState<Department[]>([]);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showQuickFill, setShowQuickFill] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState(signedOutNotice);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pending 2FA verification challenge (used for Reset Password recovery)
  const [pending2FA, setPending2FA] = useState<{
    purpose: 'RESET_PASSWORD';
    expectedCode: string;
    targetStaff: StaffMember;
  } | null>(null);
  const [otpInput, setOtpInput] = useState('');

  const findStaffByEmail = (rawEmail: string) =>
    roster.find((s) => s.email.trim().toLowerCase() === rawEmail.trim().toLowerCase());

  const handleQuickFillAccount = (staff: StaffMember) => {
    setTab('SIGN_IN');
    setPending2FA(null);
    setEmail(staff.email);
    setPassword(DEFAULT_SEED_PASSWORD);
    setErrorMsg('');
    setInfoMsg(
      `Filled ${staff.name} (${staff.email}). Default seed password is "${DEFAULT_SEED_PASSWORD}" unless changed in My Profile & Security.`
    );
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      setErrorMsg('Please enter a valid Work Email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your Password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const staff = findStaffByEmail(normalizedEmail);
      if (!staff) {
        setErrorMsg('No staff account found with that Work Email address.');
        return;
      }

      if (!staff.is_active || staff.account_status === 'INACTIVE') {
        setErrorMsg('Account is currently Non-Active. Contact System Admin to reactivate.');
        return;
      }

      if (
        staff.is_locked ||
        staff.account_status === 'LOCKED' ||
        (staff.failed_login_attempts || 0) >= 5
      ) {
        setErrorMsg(
          'Account Locked after 5 consecutive failed attempts. Only a System Admin can unlock your ID.'
        );
        return;
      }

      let isMatch = false;
      let resolvedStaff = staff;

      if (staff.password_hash && staff.password_salt) {
        isMatch = await verifyPassword(password, staff.password_salt, staff.password_hash);
      } else {
        // Fallback if a freshly seeded record has not finished async hash bootstrap yet
        if (password === DEFAULT_SEED_PASSWORD) {
          const salt = generateSalt();
          const hash = await hashPassword(DEFAULT_SEED_PASSWORD, salt);
          resolvedStaff = {
            ...staff,
            password_salt: salt,
            password_hash: hash,
            failed_login_attempts: 0,
          };
          isMatch = true;
        }
      }

      if (!isMatch) {
        const nextAttempts = (staff.failed_login_attempts || 0) + 1;
        const shouldLock = nextAttempts >= 5;
        const updated: StaffMember = {
          ...staff,
          failed_login_attempts: nextAttempts,
          is_locked: shouldLock,
          account_status: shouldLock ? 'LOCKED' : staff.account_status,
        };
        onUpdateRosterMember(updated);

        if (shouldLock) {
          onAuditSecurityEvent(
            'USER_LOCKED_OUT',
            updated,
            `Account ${updated.email} auto-locked after 5 failed password attempts.`
          );
          setErrorMsg(
            'Account Locked (5/5 failed attempts). Contact System Admin to unlock your ID.'
          );
        } else {
          setErrorMsg(
            `Incorrect password. Attempt ${nextAttempts} of 5 before automatic ID lockout.`
          );
        }
        return;
      }

      const cleanStaff: StaffMember = {
        ...resolvedStaff,
        failed_login_attempts: 0,
      };
      onUpdateRosterMember(cleanStaff);
      onLoginSuccess(cleanStaff);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const trimmedName = fullName.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your Full Name.');
      return;
    }
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      setErrorMsg('Please enter a valid Work Email address.');
      return;
    }
    if (findStaffByEmail(normalizedEmail)) {
      setErrorMsg('An account with this Work Email already exists. Please Sign In.');
      return;
    }

    const orderedDepartments = SIGN_UP_DEPARTMENTS.map((d) => d.key).filter((d) =>
      selectedDepartments.includes(d)
    );
    if (orderedDepartments.length === 0) {
      setErrorMsg('Please select at least one Department (Audit, Accounts, or Finance).');
      return;
    }

    const pwErr = validatePasswordLength(password);
    if (pwErr) {
      setErrorMsg(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const salt = generateSalt();
      const hash = await hashPassword(password, salt);
      const deptLabels = orderedDepartments.map((d) => getDepartmentLabel(d)).join(' & ');

      // Default Sign-Up Role: Executor engagement role (L1, RM 50/hr) with NO System Roles until granted by System Admin
      const newStaff: StaffMember = {
        id: `staff-${Date.now().toString(36)}`,
        name: trimmedName,
        title: `${deptLabels} Associate (Executor L1)`,
        engagement_roles: ['EXECUTOR'],
        system_roles: [],
        roles: ['EXECUTOR'],
        role: 'EXECUTOR',
        departments: orderedDepartments,
        executor_tier: 'L1',
        email: normalizedEmail,
        password_salt: salt,
        password_hash: hash,
        is_active: true,
        is_locked: false,
        failed_login_attempts: 0,
        account_status: 'ACTIVE',
      };

      onRegisterMember(newStaff);
      onAuditSecurityEvent(
        'USER_REGISTERED',
        newStaff,
        `New user ${newStaff.name} (${newStaff.email}) registered via Work Email sign-up (Departments: ${deptLabels}; Engagement Role: Executor L1 — RM 50/hr; System Roles: None).`
      );
      onLoginSuccess(newStaff);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const normalizedEmail = email.trim().toLowerCase();
    const staff = findStaffByEmail(normalizedEmail);
    if (!staff) {
      setErrorMsg('No registered staff member found for that Work Email.');
      return;
    }
    if (staff.is_locked || staff.account_status === 'LOCKED') {
      setErrorMsg('Locked accounts must first be unlocked by a System Admin.');
      return;
    }
    const pwErr = validatePasswordLength(password);
    if (pwErr) {
      setErrorMsg(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('New passwords do not match.');
      return;
    }

    const salt = generateSalt();
    const hash = await hashPassword(password, salt);
    const updated: StaffMember = {
      ...staff,
      password_salt: salt,
      password_hash: hash,
      failed_login_attempts: 0,
      must_change_password: false,
    };

    const code = generateSixDigitCode();
    onSend2FACodeNotification(updated.email, updated.name, code, 'RESET_PASSWORD');
    setPending2FA({ purpose: 'RESET_PASSWORD', expectedCode: code, targetStaff: updated });
    setOtpInput('');
    setInfoMsg(`6-digit verification code dispatched to ${updated.email}.`);
  };

  const handleVerify2FA = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending2FA) return;
    if (otpInput.trim() !== pending2FA.expectedCode) {
      setErrorMsg('Invalid 6-digit verification code. Please check carefully.');
      return;
    }

    const staff = pending2FA.targetStaff;
    onUpdateRosterMember(staff);
    onAuditSecurityEvent(
      'USER_PASSWORD_RESET',
      staff,
      `${staff.name} completed 6-digit 2FA password reset.`
    );
    setPending2FA(null);
    setTab('SIGN_IN');
    setEmail(staff.email);
    setPassword('');
    setConfirmPassword('');
    setInfoMsg('Password reset verified. You may now Sign In with your new password.');
  };

  return (
    <div className="min-h-screen bg-[#EFE8DD] flex flex-col justify-center py-10 px-4">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="overflow-hidden rounded-lg border border-[#303841]/20 bg-white shadow-md">
          {/* Brand Header Banner */}
          <div className="bg-[#303841] px-6 py-5 text-white">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 h-10 w-1.5 shrink-0 rounded-full bg-[#FF5722]" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#76ABAE]">
                  Ing Wang &amp; Co. (AF-1499) | TJW Group
                </p>
                <h1 className="mt-0.5 text-lg font-bold tracking-tight text-white">
                  Time Cost &amp; Engagement System
                </h1>
                <p className="mt-1 text-xs text-[#EFE8DD]/75">
                  Sign in with your firm Work Email &amp; Password
                </p>
              </div>
            </div>
          </div>

          {/* Auth Tabs */}
          {!pending2FA && (
            <div className="grid grid-cols-3 border-b border-[#E2DDD5] bg-[#F8F6F2] text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setTab('SIGN_IN');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className={`py-2.5 transition-colors ${
                  tab === 'SIGN_IN'
                    ? 'border-b-2 border-[#FF5722] bg-white text-[#303841]'
                    : 'text-[#303841]/65 hover:text-[#303841]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('SIGN_UP');
                  setErrorMsg('');
                  setInfoMsg('');
                  setEmail('');
                  setSelectedDepartments([]);
                  setPassword('');
                  setConfirmPassword('');
                }}
                className={`py-2.5 transition-colors ${
                  tab === 'SIGN_UP'
                    ? 'border-b-2 border-[#FF5722] bg-white text-[#303841]'
                    : 'text-[#303841]/65 hover:text-[#303841]'
                }`}
              >
                Sign Up
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('FORGOT_PASSWORD');
                  setErrorMsg('');
                  setInfoMsg('');
                  setPassword('');
                  setConfirmPassword('');
                }}
                className={`py-2.5 transition-colors ${
                  tab === 'FORGOT_PASSWORD'
                    ? 'border-b-2 border-[#FF5722] bg-white text-[#303841]'
                    : 'text-[#303841]/65 hover:text-[#303841]'
                }`}
              >
                Reset Password
              </button>
            </div>
          )}

          <div className="p-6 space-y-4">
            {errorMsg && (
              <div className="flex items-start gap-2 rounded-md border border-[#FF5722]/40 bg-[#FF5722]/10 p-3 text-xs text-[#303841]">
                <ShieldAlert className="h-4 w-4 text-[#FF5722] shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="flex items-start gap-2 rounded-md border border-[#76ABAE]/45 bg-[#76ABAE]/10 p-3 text-xs text-[#303841]">
                <CheckCircle2 className="h-4 w-4 text-[#76ABAE] shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {/* 2FA OTP Challenge View (Password Reset) */}
            {pending2FA ? (
              <form onSubmit={handleVerify2FA} className="space-y-4">
                <div className="rounded-md border border-[#76ABAE]/50 bg-[#EFE8DD]/40 p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#303841]">
                    <MailCheck className="h-4 w-4 text-[#76ABAE]" />
                    6-Digit Verification Required
                  </div>
                  <p className="text-[#303841]/80">
                    A 6-digit security verification code has been logged in the Firm Email Outbox for{' '}
                    <strong>{pending2FA.targetStaff.email}</strong>.
                  </p>
                  <p className="rounded bg-[#303841] px-3 py-1.5 font-mono text-xs text-white tabular-nums inline-block">
                    Preview Verification Code: <strong>{pending2FA.expectedCode}</strong>
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Enter 6-Digit Code *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    required
                    className="mt-1 w-full rounded-md border border-[#303841]/30 px-3 py-2.5 text-center font-mono text-lg font-bold tracking-[0.35em] text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPending2FA(null);
                      setErrorMsg('');
                    }}
                    className="rounded-md border border-[#303841]/25 px-3 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD]/50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verify &amp; Reset Password
                  </button>
                </div>
              </form>
            ) : tab === 'SIGN_IN' ? (
              <div className="space-y-4">
                <form onSubmit={handleSignInSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-work-email"
                      className="block text-xs font-semibold text-[#303841]"
                    >
                      Work Email *
                    </label>
                    <input
                      id="login-work-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="weijie.lim@ingwang.my"
                      autoComplete="username"
                      required
                      className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-[#303841]"
                    >
                      Password *
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        required
                        className="w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 pr-9 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#303841]/55 hover:text-[#303841]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#FF5722] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-50 transition-colors"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {isSubmitting ? 'Signing In...' : 'Sign In'}
                  </button>
                </form>

                {/* Collapsible Quick-Fill Test Account Helper */}
                <div className="border-t border-[#E2DDD5] pt-3.5">
                  <button
                    type="button"
                    onClick={() => setShowQuickFill((v) => !v)}
                    aria-expanded={showQuickFill}
                    className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E2DDD5] bg-[#F8F6F2] px-3 py-2 text-xs font-semibold text-[#303841] hover:border-[#76ABAE] transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5 text-[#76ABAE]" />
                      Quick-Fill Test Account
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-[#303841]/65">
                      Default: {DEFAULT_SEED_PASSWORD}
                      {showQuickFill ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </span>
                  </button>

                  {showQuickFill && (
                    <div className="mt-2 max-h-60 overflow-y-auto rounded-md border border-[#E2DDD5] divide-y divide-[#EFE8DD] bg-white">
                      {roster.map((staff) => (
                        <button
                          key={staff.id}
                          type="button"
                          onClick={() => handleQuickFillAccount(staff)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#F8F6F2] transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#303841] truncate">
                              {staff.name}
                              {staff.is_locked ? ' [LOCKED]' : !staff.is_active ? ' [INACTIVE]' : ''}
                            </p>
                            <p className="font-mono text-[10px] text-[#303841]/70 truncate">
                              {staff.email}
                            </p>
                            <p className="text-[10px] text-[#76ABAE] font-medium truncate">
                              {getIdentityRoleSummary(staff)}
                            </p>
                          </div>
                          <span className="shrink-0 rounded border border-[#303841]/20 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#303841]">
                            Fill
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : tab === 'SIGN_UP' ? (
              <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
                <div className="rounded border border-[#76ABAE]/40 bg-[#F8F6F2] px-3 py-2 text-[11px] text-[#303841]">
                  New registrations receive the default <strong>Executor</strong> engagement role (Level 1 · RM 50/hr) with{' '}
                  <strong>no System Roles</strong> until granted by a System Admin.
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">Full Name *</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Marcus Tan Wei Ming"
                    required
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">Work Email *</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@ingwang.my"
                    required
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-semibold text-[#303841]">
                      Department *
                    </span>
                    <span className="text-[10px] text-[#303841]/60">
                      Select 1 or more
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {SIGN_UP_DEPARTMENTS.map((dept) => {
                      const isChecked = selectedDepartments.includes(dept.key);
                      return (
                        <label
                          key={dept.key}
                          className={`flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-2 text-xs cursor-pointer select-none transition-colors ${
                            isChecked
                              ? 'border-[#76ABAE] bg-[#76ABAE]/15 font-semibold text-[#303841]'
                              : 'border-[#303841]/20 bg-white text-[#303841]/80 hover:border-[#76ABAE]/60 hover:bg-[#F8F6F2]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setErrorMsg('');
                              setSelectedDepartments((prev) =>
                                prev.includes(dept.key)
                                  ? prev.filter((d) => d !== dept.key)
                                  : [...prev, dept.key]
                              );
                            }}
                            className="h-3.5 w-3.5 rounded accent-[#303841]"
                          />
                          <span>{dept.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">Password *</label>
                    <div className="relative mt-1">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 chars"
                        required
                        className="w-full rounded-md border border-[#303841]/25 px-3 py-2 pr-8 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#303841]/55 hover:text-[#303841]"
                      >
                        {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">
                      Confirm Password *
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter"
                      required
                      className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#FF5722] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {isSubmitting ? 'Creating Account...' : 'Create Executor Account & Sign In'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Registered Work Email *
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@ingwang.my"
                    required
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">
                      New Password *
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 chars"
                      required
                      className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">
                      Confirm New *
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter"
                      required
                      className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#303841] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#232a31]"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#76ABAE]" />
                  Reset Password via 2FA Verification
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
