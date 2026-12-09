import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { StaffMember } from '../types/audit';
import { generateSalt, hashPassword, verifyPassword } from '../utils/authCrypto';

interface AuthLandingViewProps {
  roster: StaffMember[];
  onLoginSuccess: (staff: StaffMember) => void;
  onUpdateRosterMember: (updated: StaffMember) => void;
  onRegisterMember: (created: StaffMember) => void;
  onSend2FACodeNotification: (email: string, name: string, code: string, purpose: string) => void;
  onAuditSecurityEvent: (
    action: 'USER_REGISTERED' | 'USER_PASSWORD_RESET' | 'USER_LOCKED_OUT',
    staff: StaffMember,
    summary: string
  ) => void;
  onCancelToDemo?: () => void;
}

type AuthTab = 'SIGN_IN' | 'SIGN_UP' | 'FORGOT_PASSWORD';

function validateStrongPassword(pw: string): string | null {
  if (pw.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(pw)) return 'Password must contain at least one uppercase letter.';
  if (!/[a-z]/.test(pw)) return 'Password must contain at least one lowercase letter.';
  if (!/[0-9]/.test(pw)) return 'Password must contain at least one number.';
  return null;
}

function generateSixDigitCode(): string {
  const arr = new Uint32Array(1);
  window.crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

export const AuthLandingView: React.FC<AuthLandingViewProps> = ({
  roster,
  onLoginSuccess,
  onUpdateRosterMember,
  onRegisterMember,
  onSend2FACodeNotification,
  onAuditSecurityEvent,
  onCancelToDemo,
}) => {
  const [tab, setTab] = useState<AuthTab>('SIGN_IN');
  const [email, setEmail] = useState('weijie.lim@ingwang.my');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Pending 2FA verification challenge
  const [pending2FA, setPending2FA] = useState<{
    purpose: 'LOGIN' | 'SIGN_UP' | 'RESET_PASSWORD' | 'FIRST_TIME_SETUP';
    expectedCode: string;
    targetStaff: StaffMember;
  } | null>(null);
  const [otpInput, setOtpInput] = useState('');

  const findStaffByEmail = (rawEmail: string) =>
    roster.find((s) => s.email.toLowerCase() === rawEmail.trim().toLowerCase());

  const dispatch2FA = (
    staff: StaffMember,
    purpose: 'LOGIN' | 'SIGN_UP' | 'RESET_PASSWORD' | 'FIRST_TIME_SETUP'
  ) => {
    const code = generateSixDigitCode();
    onSend2FACodeNotification(staff.email, staff.name, code, purpose);
    setPending2FA({ purpose, expectedCode: code, targetStaff: staff });
    setOtpInput('');
    setErrorMsg('');
    setInfoMsg(`6-digit 2FA verification code dispatched to ${staff.email}.`);
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const staff = findStaffByEmail(email);
    if (!staff) {
      setErrorMsg('No staff account found with that firm email address.');
      return;
    }

    if (!staff.is_active || staff.account_status === 'INACTIVE') {
      setErrorMsg('Account is currently Non-Active. Contact System Admin to reactivate.');
      return;
    }

    if (staff.is_locked || staff.account_status === 'LOCKED' || staff.failed_login_attempts >= 5) {
      setErrorMsg(
        'Account Locked after 5 consecutive failed attempts. Only a System Admin can unlock your ID.'
      );
      return;
    }

    // First-time password activation for pre-seeded demo profiles that do not have stored hashes yet
    if (!staff.password_hash || !staff.password_salt) {
      const pwError = validateStrongPassword(password);
      if (pwError) {
        setErrorMsg(`First-time activation: ${pwError}`);
        return;
      }
      const salt = generateSalt();
      const hash = await hashPassword(password, salt);
      const initialized: StaffMember = {
        ...staff,
        password_salt: salt,
        password_hash: hash,
        failed_login_attempts: 0,
      };
      onUpdateRosterMember(initialized);
      dispatch2FA(initialized, 'FIRST_TIME_SETUP');
      return;
    }

    const ok = await verifyPassword(password, staff.password_salt, staff.password_hash);
    if (!ok) {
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

    // Valid password -> reset attempts and proceed to mandatory 6-digit 2FA
    const cleanStaff: StaffMember = {
      ...staff,
      failed_login_attempts: 0,
    };
    onUpdateRosterMember(cleanStaff);
    dispatch2FA(cleanStaff, 'LOGIN');
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!fullName.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Please enter a valid work email address.');
      return;
    }
    if (findStaffByEmail(email)) {
      setErrorMsg('An account with this email already exists. Please Sign In.');
      return;
    }
    const pwErr = validateStrongPassword(password);
    if (pwErr) {
      setErrorMsg(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    const salt = generateSalt();
    const hash = await hashPassword(password, salt);

    // Default Sign-Up Role: Executor engagement role (L1, RM 50/hr) with NO System Roles until granted by a System Admin
    const newStaff: StaffMember = {
      id: `staff-${Date.now().toString(36)}`,
      name: fullName.trim(),
      title: 'Audit Associate (Executor L1)',
      engagement_roles: ['EXECUTOR'],
      system_roles: [],
      roles: ['EXECUTOR'],
      role: 'EXECUTOR',
      departments: ['AUDIT'],
      executor_tier: 'L1',
      email: email.trim().toLowerCase(),
      password_salt: salt,
      password_hash: hash,
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    };

    dispatch2FA(newStaff, 'SIGN_UP');
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const staff = findStaffByEmail(email);
    if (!staff) {
      setErrorMsg('No registered staff member found for that email.');
      return;
    }
    if (staff.is_locked || staff.account_status === 'LOCKED') {
      setErrorMsg('Locked accounts must first be unlocked by a System Admin.');
      return;
    }
    const pwErr = validateStrongPassword(password);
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

    dispatch2FA(updated, 'RESET_PASSWORD');
  };

  const handleVerify2FA = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending2FA) return;
    if (otpInput.trim() !== pending2FA.expectedCode) {
      setErrorMsg('Invalid 6-digit 2FA verification code. Please check carefully.');
      return;
    }

    const staff = pending2FA.targetStaff;
    if (pending2FA.purpose === 'SIGN_UP') {
      onRegisterMember(staff);
      onAuditSecurityEvent(
        'USER_REGISTERED',
        staff,
        `New user ${staff.name} (${staff.email}) signed up via 2FA (Assigned Engagement Role: Executor L1 — RM 50/hr; System Roles: None).`
      );
      setPending2FA(null);
      onLoginSuccess(staff);
    } else if (pending2FA.purpose === 'RESET_PASSWORD') {
      onUpdateRosterMember(staff);
      onAuditSecurityEvent(
        'USER_PASSWORD_RESET',
        staff,
        `${staff.name} completed 6-digit 2FA password reset.`
      );
      setPending2FA(null);
      setTab('SIGN_IN');
      setPassword('');
      setConfirmPassword('');
      setInfoMsg('Password reset verified. You may now Sign In.');
    } else {
      setPending2FA(null);
      onLoginSuccess(staff);
    }
  };

  return (
    <div className="min-h-screen bg-[#EFE8DD] flex flex-col justify-center py-10 px-4">
      <div className="mx-auto w-full max-w-md space-y-5">
        {onCancelToDemo && (
          <button
            type="button"
            onClick={onCancelToDemo}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#303841] hover:text-[#FF5722]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Active Demo Workspace
          </button>
        )}

        <div className="overflow-hidden rounded-lg border border-[#303841]/20 bg-white shadow-sm">
          {/* Header Banner */}
          <div className="bg-[#303841] px-6 py-5 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#76ABAE]">
              Ing Wang &amp; Co. (AF-1499) | TJW Group · SS V4 &amp; V5
            </p>
            <h1 className="mt-1 text-lg font-bold tracking-tight">
              Time Cost &amp; Engagement System
            </h1>
            <p className="mt-1 text-xs text-[#EFE8DD]/80">
              Mandatory 6-digit 2FA Security · 5-Attempt Lockout Policy
            </p>
          </div>

          {/* Auth Tabs */}
          {!pending2FA && (
            <div className="grid grid-cols-3 border-b border-[#EFE8DD] bg-[#EFE8DD]/35 text-xs font-semibold">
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

            {/* 2FA OTP Challenge View */}
            {pending2FA ? (
              <form onSubmit={handleVerify2FA} className="space-y-4">
                <div className="rounded-md border border-[#76ABAE]/50 bg-[#EFE8DD]/40 p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#303841]">
                    <MailCheck className="h-4 w-4 text-[#76ABAE]" />
                    6-Digit 2FA Verification Required
                  </div>
                  <p className="text-[#303841]/80">
                    A 6-digit security verification code has been logged in the Firm Email Outbox for{' '}
                    <strong>{pending2FA.targetStaff.email}</strong>.
                  </p>
                  <p className="rounded bg-[#303841] px-3 py-1.5 font-mono text-xs text-white tabular-nums inline-block">
                    Preview 2FA Code: <strong>{pending2FA.expectedCode}</strong>
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Enter 6-Digit 2FA Code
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
                    Verify 2FA &amp; Continue
                  </button>
                </div>
              </form>
            ) : tab === 'SIGN_IN' ? (
              <form onSubmit={handleSignInSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Staff Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Password (or set password on first login)
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, Upper + Lower + Number"
                    required
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#FF5722] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e64a19]"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Sign In &amp; Send 2FA Code
                </button>
              </form>
            ) : tab === 'SIGN_UP' ? (
              <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
                <div className="rounded border border-[#76ABAE]/40 bg-[#EFE8DD]/35 px-3 py-2 text-[11px] text-[#303841]">
                  Self-registration assigns the <strong>Executor</strong> engagement role (Level 1 · RM 50/hr) with{' '}
                  <strong>no System Roles</strong> until granted by a System Admin.
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">Full Name</label>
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
                  <label className="block text-xs font-semibold text-[#303841]">Work Email</label>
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
                    <label className="block text-xs font-semibold text-[#303841]">Strong Password</label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">Confirm Password</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#FF5722] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e64a19]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Create Executor L1 Account &amp; Send 2FA
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">Registered Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">New Password</label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">Confirm New</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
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
