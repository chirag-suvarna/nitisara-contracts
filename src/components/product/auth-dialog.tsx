"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { useRouter } from "next/navigation";
import type { SignInWithPasswordlessCredentials, VerifyOtpParams } from "@supabase/supabase-js";

import { TurnstileWidget } from "@/components/cloudflare/turnstile-widget";
import { otpCaptchaOptions, supabasePublicProps, turnstileSiteKey } from "@/lib/config/public-props";
import { COUNTRIES } from "@/lib/contracts/countries";
import { DOB_ERROR, validateDateOfBirth } from "@/lib/contracts/validate";
import { defaultCountry, phoneError, searchCountries } from "@/lib/contracts/phone";
import type { Viewer } from "@/lib/contracts/records";
import { oauthOptions, type OAuthProvider } from "@/lib/auth/oauth-options";
import { createClient } from "@/lib/supabase/client";

import { apiJson, errorText } from "./client-api";
import { Icon } from "./icons";
import { useModal } from "./use-dialog";
import styles from "./auth-dialog.module.css";

type Pane = "methods" | "email-code" | "phone" | "phone-code" | "profile";
type PhoneChangeResend = { type: "phone_change"; phone: string };
const OTP_CAPTCHA_ACTION = "auth_otp";
const OTP_RESEND_SECONDS = 60;

const METHODS: { provider: OAuthProvider; label: string }[] = [
  { provider: "google", label: "Google" },
  { provider: "azure", label: "Microsoft" },
  { provider: "apple", label: "Apple" },
];

const STEP = {
  methods: [0, "Log in to your account"],
  "email-code": [1, "Check your email"],
  phone: [2, "Verify your mobile"],
  "phone-code": [2, "Check your messages"],
  profile: [3, "A few last details"],
} as const;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function browserProps() {
  return supabasePublicProps(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

function digitsOf(value: string): string {
  let digits = "";
  for (const ch of value) {
    if (ch >= "0" && ch <= "9") digits += ch;
  }
  return digits;
}

export function AuthDialog({
  open,
  onClose,
  onViewer,
}: {
  open: boolean;
  onClose: () => void;
  onViewer: (viewer: Viewer) => void;
}) {
  const ref = useModal(open);
  const router = useRouter();
  const focusRef = useRef<HTMLInputElement>(null);
  const countryPicker = useRef<HTMLDetailsElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sessionChanged = useRef(false);
  const captchaToken = useRef<string | null>(null);
  const [pane, setPane] = useState<Pane>("methods");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [countryName, setCountryName] = useState(defaultCountry().name);
  const [countrySearch, setCountrySearch] = useState("");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<"dob" | "phone" | null>(null);
  const [busy, setBusy] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [clock, setClock] = useState(0);
  const [resent, setResent] = useState(false);
  const profileCheckNext = useRef<"phone" | "profile" | null>(null);

  const siteKey = turnstileSiteKey(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY, OTP_CAPTCHA_ACTION);
  const country = COUNTRIES.find((item) => item.name === countryName) ?? defaultCountry();
  const phoneNumber = `${country.code}${digitsOf(phone)}`;
  const codePane = pane === "email-code" || pane === "phone-code";
  const resendSeconds = Math.max(0, Math.ceil((resendAt - clock) / 1000));
  const now = new Date();
  const newestYear = now.getFullYear() - 18;
  const oldestYear = now.getFullYear() - 120;
  const years: number[] = [];
  for (let value = newestYear; value >= oldestYear; value -= 1) years.push(value);

  const updateCaptcha = useCallback((token: string | null) => {
    captchaToken.current = token;
  }, []);

  useEffect(() => {
    if (!open) return;
    if (pane === "methods") titleRef.current?.focus();
    else focusRef.current?.focus();
  }, [open, pane]);

  useEffect(() => {
    if (!open || !codePane || !resendSeconds) return;
    const timer = window.setTimeout(() => setClock(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [open, codePane, resendSeconds, clock]);

  function resetAndClose() {
    setPane("methods");
    setError("");
    setInvalidField(null);
    setBusy(false);
    setEmailVerified(false);
    setCode("");
    setEmail("");
    setPhone("");
    setCountryName(defaultCountry().name);
    setCountrySearch("");
    setFirst("");
    setLast("");
    setYear("");
    setMonth("");
    setDay("");
    setResendAt(0);
    setResent(false);
    profileCheckNext.current = null;
    onClose();
    if (sessionChanged.current) {
      sessionChanged.current = false;
      router.refresh();
    }
  }

  async function browserClient() {
    if (!browserProps()) {
      setError("Sign-in is unavailable right now.");
      return null;
    }
    try {
      return createClient();
    } catch {
      setError("Sign-in is unavailable right now.");
      return null;
    }
  }

  async function requestOtp(credentials: SignInWithPasswordlessCredentials | PhoneChangeResend) {
    if (busy) return false;
    const client = await browserClient();
    if (!client) return false;
    const captcha = otpCaptchaOptions(siteKey, captchaToken.current, process.env.NODE_ENV);
    if (captcha === "unavailable") {
      setError("The security check is unavailable right now.");
      return false;
    }
    if (captcha === "required") {
      setError("Complete the security check before requesting a code.");
      return false;
    }

    updateCaptcha(null);
    setBusy(true);
    try {
      const { error: authError } = "type" in credentials
        ? await client.auth.resend({ ...credentials, options: captcha })
        : await client.auth.signInWithOtp({ ...credentials, options: { ...credentials.options, ...captcha } });
      if (!authError) return true;
      setError(authError.code === "captcha_failed"
        ? "The security check could not be verified. Complete a new check and try again."
        : authError.message);
      return false;
    } catch {
      setError("The code could not be requested. Try again.");
      return false;
    } finally {
      setBusy(false);
      // Replace the widget so any retry starts with a fresh single-use token.
      if (siteKey) setCaptchaAttempt((attempt) => attempt + 1);
    }
  }

  function markOtpSent(retry: boolean) {
    const time = Date.now();
    setClock(time);
    setResendAt(time + OTP_RESEND_SECONDS * 1000);
    setCode("");
    setResent(retry);
  }

  function requestEmailOtp() {
    return requestOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
  }

  async function sendEmail(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!await requestEmailOtp()) return;
    markOtpSent(false);
    setPane("email-code");
  }

  async function verifyCode(input: VerifyOtpParams, next: "phone" | "profile", checkExisting: boolean) {
    setError("");
    const client = await browserClient();
    if (!client) return;
    setBusy(true);
    try {
      const { data, error: authError } = await client.auth.verifyOtp(input);
      if (authError || !data.session) {
        setError(authError?.message ?? "The code could not be verified. Try again.");
        return;
      }
      sessionChanged.current = true;
      if (checkExisting) {
        const profile = await apiJson<{ viewer: Viewer }>("/api/v1/profile");
        if (!profile.ok) {
          profileCheckNext.current = next;
          setError("Your sign-in succeeded, but your profile could not be checked. Retry before continuing.");
          return;
        }
        profileCheckNext.current = null;
        if (profile.ok && profile.data.viewer.profileComplete) {
          onViewer(profile.data.viewer);
          resetAndClose();
          return;
        }
      }
      if (next === "phone") setEmailVerified(true);
      setPane(next);
    } catch {
      setError("The code could not be verified. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function retryProfileCheck() {
    const next = profileCheckNext.current;
    if (!next || busy) return;
    setBusy(true);
    setError("");
    try {
      const profile = await apiJson<{ viewer: Viewer }>("/api/v1/profile");
      if (!profile.ok) {
        setError("Your profile could not be checked. Try again.");
        return;
      }
      profileCheckNext.current = null;
      if (profile.data.viewer.profileComplete) {
        onViewer(profile.data.viewer);
        resetAndClose();
        return;
      }
      if (next === "phone") setEmailVerified(true);
      setPane(next);
    } catch {
      setError("Your profile could not be checked. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmail(event: FormEvent) {
    event.preventDefault();
    await verifyCode({ email: email.trim(), token: code.trim(), type: "email" }, "phone", true);
  }

  async function sendPhone(event: FormEvent) {
    event.preventDefault();
    setError("");
    setInvalidField(null);
    const problem = phoneError(country, digitsOf(phone));
    if (problem) {
      setError(problem);
      setInvalidField("phone");
      return;
    }
    if (emailVerified) {
      const client = await browserClient();
      if (!client) return;
      setBusy(true);
      try {
        const { error: authError } = await client.auth.updateUser({ phone: phoneNumber });
        if (authError) {
          setError(authError.message);
          return;
        }
      } catch {
        setError("The code could not be requested. Try again.");
        return;
      } finally {
        setBusy(false);
      }
    } else if (!await requestOtp({ phone: phoneNumber })) {
      return;
    }
    markOtpSent(false);
    setPane("phone-code");
  }

  async function verifyPhone(event: FormEvent) {
    event.preventDefault();
    await verifyCode({
      phone: phoneNumber,
      token: code.trim(),
      type: emailVerified ? "phone_change" : "sms",
    }, "profile", !emailVerified);
  }

  async function resendCode() {
    if (busy || !codePane || resendSeconds) return;
    setError("");
    setResent(false);
    const sent = pane === "email-code" ? await requestEmailOtp()
      : await requestOtp(emailVerified ? { type: "phone_change", phone: phoneNumber } : { phone: phoneNumber });
    if (sent) {
      markOtpSent(true);
      focusRef.current?.focus();
    }
  }

  async function startOAuth(provider: OAuthProvider) {
    setError("");
    const client = await browserClient();
    if (!client) return;
    setBusy(true);
    try {
      const { error: authError } = await client.auth.signInWithOAuth({
        provider,
        options: oauthOptions(provider, `${window.location.origin}/auth/callback`),
      });
      if (authError) setError(authError.message);
    } catch {
      setError("Sign-in did not finish. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setError("");
    setInvalidField(null);
    const dob = year && month && day ? `${year}-${month}-${day.padStart(2, "0")}` : "";
    const checked = validateDateOfBirth(dob, new Date());
    if (!checked.ok) {
      setError(checked.error || DOB_ERROR);
      setInvalidField("dob");
      return;
    }
    if (phone.trim()) {
      const problem = phoneError(country, digitsOf(phone));
      if (problem) {
        setError(problem);
        setInvalidField("phone");
        return;
      }
    }
    setBusy(true);
    const result = await apiJson<{ viewer: Viewer }>("/api/v1/profile", {
      method: "POST",
      body: JSON.stringify({
        first,
        last,
        phone: phone.trim() ? `${country.code}${digitsOf(phone)}` : "",
        dob: checked.iso,
      }),
    });
    setBusy(false);
    if (!result.ok) {
      setError(errorText(result.data, "The profile was not saved."));
      return;
    }
    onViewer(result.data.viewer);
    resetAndClose();
  }

  const days = Array.from({ length: 31 }, (_, index) => String(index + 1));
  const matchingCountries = searchCountries(countrySearch);
  const [step, title] = STEP[pane];
  const previousPane = pane === "email-code" || (pane === "phone" && !emailVerified)
    ? "methods"
    : pane === "phone-code" ? "phone" : null;
  const needsChallenge = pane === "methods" || (pane === "phone" && !emailVerified) || (codePane && resendSeconds === 0);
  const otpChallenge = open && siteKey && browserProps() && needsChallenge ? (
    <div className={styles.securityCheck}>
      <TurnstileWidget key={`${pane}-${captchaAttempt}`} action={OTP_CAPTCHA_ACTION} siteKey={siteKey} onToken={updateCaptcha} />
    </div>
  ) : null;

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="auth-title"
      aria-describedby="auth-description"
      onCancel={(event) => { if (busy) event.preventDefault(); }}
      onClose={() => {
        if (open) resetAndClose();
      }}
    >
      <form className={styles.form} onSubmit={pane === "methods" ? sendEmail : pane === "email-code" ? verifyEmail : pane === "phone" ? sendPhone : pane === "phone-code" ? verifyPhone : saveProfile}>
        {step > 0 && (emailVerified || pane === "email-code") ? (
          <div className={styles.progress} aria-hidden="true">
            {[0, 1, 2, 3].map((part) => <span key={part} data-step={part < step ? "done" : part === step ? "current" : undefined} />)}
          </div>
        ) : null}
        <header className={styles.header}>
          {previousPane ? (
            <button
              className={styles.iconButton}
              type="button"
              aria-label="Back"
              disabled={busy}
              onClick={() => {
                setError("");
                profileCheckNext.current = null;
                setInvalidField(null);
                setPane(previousPane);
              }}
            >
              <Icon name="back" />
            </button>
          ) : null}
          <h2 id="auth-title" ref={titleRef} tabIndex={-1}>{title}</h2>
          <button className={styles.iconButton} type="button" aria-label="Close sign in" disabled={busy} onClick={resetAndClose}>×</button>
        </header>
        <p id="auth-description" className={styles.description}>
          {pane === "methods" ? "Continue with a provider, mobile number, or email using a one-time code." : null}
          {pane === "email-code" ? <>Enter the 6-digit code sent to <strong>{email.trim()}</strong>. It expires in 10 minutes.</> : null}
          {pane === "phone" ? "Add your mobile number — we’ll send a 6-digit code to confirm it’s yours." : null}
          {pane === "phone-code" ? <>Enter the 6-digit code sent to <strong>{country.code} {digitsOf(phone)}</strong>. It expires in 10 minutes.</> : null}
          {pane === "profile" ? "Tell us your name and date of birth — your name appears on your profile and contracts." : null}
        </p>
        {error ? (
          <p id="auth-error" className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {busy ? <p role="status" aria-live="polite">Please wait…</p> : null}
        {profileCheckNext.current && codePane ? <button type="button" className={styles.secondary} disabled={busy} onClick={() => void retryProfileCheck()}>Retry profile check</button> : null}
        {pane === "methods" ? (
          <>
            <div className={styles.providers}>
              {METHODS.map(({ provider, label }) => (
                <button className={styles.provider} type="button" key={provider} disabled={busy} onClick={() => void startOAuth(provider)}>
                  <ProviderMark provider={provider} />
                  Continue with {label}
                  <span className={styles.chevron} aria-hidden="true">›</span>
                </button>
              ))}
              <button className={styles.provider} type="button" disabled={busy} onClick={() => { setError(""); setPane("phone"); }}>
                <Icon name="phone" />
                Use a mobile number
                <span className={styles.chevron} aria-hidden="true">›</span>
              </button>
            </div>
            <p className={styles.divider}>or continue with email</p>
            <label>
              Email address
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                disabled={busy}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            {otpChallenge}
            <button className={styles.primary} type="submit" disabled={busy}>
              Email me a code
            </button>
          </>
        ) : null}
        {codePane ? (
          <>
            <OtpCode label={pane === "email-code" ? "Email one-time code" : "Mobile one-time code"} code={code} setCode={setCode} inputRef={focusRef}
              disabled={busy || Boolean(profileCheckNext.current)} />
            <div className={styles.resendRow}>
              <span role="timer" aria-label="Time left before you can resend the code">{`00:${String(resendSeconds).padStart(2, "0")}`}</span>
              <button type="button" aria-label="Resend code" title="Resend code" disabled={busy || Boolean(profileCheckNext.current) || resendSeconds > 0}
                onClick={() => void resendCode()}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" /></svg>
              </button>
            </div>
            {otpChallenge}
            {resent ? <p className={styles.description} role="status">A new code was sent.</p> : null}
            <button className={styles.primary} type="submit" disabled={busy || Boolean(profileCheckNext.current)}>
              {pane === "email-code" ? "Verify email" : "Verify mobile number"}
            </button>
          </>
        ) : null}
        {pane === "phone" || pane === "profile" ? (
          <div className={styles.phoneRow}>
            <div className={styles.countryField}>
              <span>Country code</span>
              <details ref={countryPicker} className={styles.countryPicker} onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) countryPicker.current?.removeAttribute("open");
              }} onKeyDown={(event) => {
                if (event.key === "Escape") { countryPicker.current?.removeAttribute("open"); event.stopPropagation(); }
              }}>
                <summary aria-label={`Country code — ${country.name}, ${country.code}. Tap to change country`}>
                  <span aria-hidden="true">{country.flag}</span>{country.code}<Icon name="chevron" />
                </summary>
                <div className={styles.countryMenu}>
                  <input type="search" aria-label="Search countries" placeholder="Search country or code…" value={countrySearch}
                    onChange={(event) => setCountrySearch(event.target.value)} />
                  <div className={styles.countryList} role="group" aria-label="Countries">
                    {matchingCountries.map((item) => <button type="button" key={item.name} disabled={busy} aria-current={item.name === country.name ? "true" : undefined}
                      onClick={() => { setCountryName(item.name); setCountrySearch(""); countryPicker.current?.removeAttribute("open"); }}>
                      <span aria-hidden="true">{item.flag}</span><span>{item.name}</span><b>{item.code}</b>
                    </button>)}
                    {matchingCountries.length === 0 && <p>No countries match that search.</p>}
                  </div>
                </div>
              </details>
            </div>
            <label>
              Mobile number
              <input
                ref={pane === "phone" ? focusRef : undefined}
                inputMode="tel"
                autoComplete="tel-national"
                placeholder={country.ph}
                disabled={busy}
                required={pane === "phone"}
                aria-invalid={invalidField === "phone"}
                aria-describedby={invalidField === "phone" ? "auth-error" : undefined}
                value={phone}
                onChange={(event) => { setPhone(event.target.value); setInvalidField(null); setError(""); }}
              />
            </label>
          </div>
        ) : null}
        {pane === "phone" ? (
          <>
            {otpChallenge}
            <button className={styles.primary} type="submit" disabled={busy}>
              Text me a code
            </button>
            {emailVerified ? (
              <button
                className={styles.secondary}
                type="button"
                disabled={busy}
                onClick={() => {
                  setPhone("");
                  setError("");
                  setPane("profile");
                }}
              >
                Continue without a mobile number
              </button>
            ) : null}
          </>
        ) : null}
        {pane === "profile" ? (
          <>
            <div className={styles.nameRow}>
              <label>
                First name
                <input ref={focusRef} autoComplete="given-name" required value={first} onChange={(event) => setFirst(event.target.value)} />
              </label>
              <label>
                Last name
                <input autoComplete="family-name" required value={last} onChange={(event) => setLast(event.target.value)} />
              </label>
            </div>
            <fieldset>
              <legend>Date of birth</legend>
              <div className={styles.birthRow}>
                <label>
                  Day
                    <select autoComplete="bday-day" required value={day} aria-invalid={invalidField === "dob"}
                      aria-describedby={invalidField === "dob" ? "auth-error" : undefined}
                      onChange={(event) => { setDay(event.target.value); setInvalidField(null); setError(""); }}>
                    <option value="">Day</option>
                    {days.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Month
                    <select autoComplete="bday-month" required value={month} aria-invalid={invalidField === "dob"}
                      aria-describedby={invalidField === "dob" ? "auth-error" : undefined}
                      onChange={(event) => { setMonth(event.target.value); setInvalidField(null); setError(""); }}>
                    <option value="">Month</option>
                    {MONTHS.map((name, index) => (
                      <option key={name} value={String(index + 1).padStart(2, "0")}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Year
                    <select autoComplete="bday-year" required value={year} aria-invalid={invalidField === "dob"}
                      aria-describedby={invalidField === "dob" ? "auth-error" : undefined}
                      onChange={(event) => { setYear(event.target.value); setInvalidField(null); setError(""); }}>
                    <option value="">Year</option>
                    {years.map((value) => (
                      <option key={value} value={String(value)}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </fieldset>
            <button className={styles.primary} type="submit" disabled={busy}>
              Save profile
            </button>
          </>
        ) : null}
      </form>
    </dialog>
  );
}

function OtpCode({ label, code, setCode, inputRef, disabled }: {
  label: string; code: string; setCode: (code: string) => void; inputRef: RefObject<HTMLInputElement | null>; disabled: boolean;
}) {
  return <label className={styles.otpCode}>{label}
    <span className={styles.otpControl}>
      <input ref={inputRef} aria-label={label} inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}"
        required disabled={disabled} value={code} onChange={(event) => setCode(digitsOf(event.target.value).slice(0, 6))} />
      <span className={styles.otpSlots} aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => <span key={index} data-current={index === Math.min(code.length, 5) ? "true" : undefined}>{code[index] || ""}</span>)}
      </span>
    </span>
  </label>;
}

function ProviderMark({ provider }: { provider: OAuthProvider }) {
  if (provider === "azure") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#f25022" d="M2 2h9v9H2z" />
        <path fill="#7fba00" d="M13 2h9v9h-9z" />
        <path fill="#00a4ef" d="M2 13h9v9H2z" />
        <path fill="#ffb900" d="M13 13h9v9h-9z" />
      </svg>
    );
  }
  if (provider === "apple") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M17.05 12.54c0-2.4 1.96-3.55 2.05-3.6-1.12-1.64-2.86-1.86-3.48-1.89-1.48-.15-2.89.87-3.64.87-.75 0-1.9-.85-3.13-.83-1.61.02-3.1.94-3.93 2.38-1.68 2.9-.43 7.2 1.2 9.56.8 1.16 1.75 2.46 3 2.41 1.2-.05 1.66-.78 3.12-.78s1.87.78 3.14.76c1.3-.02 2.12-1.18 2.92-2.34.92-1.34 1.3-2.64 1.32-2.71-.03-.01-2.54-.98-2.57-3.9ZM14.65 5.4c.66-.8 1.1-1.91 1.1-3.02 0-.15-.01-.3-.04-.43-1.05.04-2.3.7-3.05 1.58-.67.78-1.26 2.02-1.1 3.02.01.16 1.68.06 3.09-1.15Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285f4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.8z" />
      <path fill="#34a853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.2-6.8-5L1.3 16.3C3.3 20.7 7.3 24 12 24z" />
      <path fill="#fbbc05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4L1.3 6.7C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l3.9-2.9z" />
      <path fill="#ea4335" d="M12 4.7c1.8 0 3 .8 4 1.4l3.2-3.2C17.4 1.1 14.9 0 12 0 7.3 0 3.3 2.7 1.3 6.7l3.9 2.9c.9-2.9 3.6-4.9 6.8-4.9z" />
    </svg>
  );
}
