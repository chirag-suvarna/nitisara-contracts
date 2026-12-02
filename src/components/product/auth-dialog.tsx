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
import { oauthOptions, providerRedirect, type OAuthProvider } from "@/lib/auth/oauth-options";
import { openOAuthTab, type OAuthTab } from "@/lib/auth/oauth-tab";
import { createClient } from "@/lib/supabase/client";

import { AgreementSlides } from "@/components/seo/agreement-slides";
import { WorkspaceField } from "@/components/seo/workspace-field";

import { apiJson, errorText, SIGN_IN_INTENT, writeSessionJson } from "./client-api";
import { Icon } from "./icons";
import { useModal } from "./use-dialog";
import styles from "./auth-dialog.module.css";

type Pane = "methods" | "email-code" | "phone" | "phone-code" | "profile";
type PhoneChangeResend = { type: "phone_change"; phone: string };
const OTP_CAPTCHA_ACTION = "auth_otp";
const OTP_RESEND_SECONDS = 60;
const CAPTCHA_TIMEOUT_MS = 20000;

const METHODS: { provider: OAuthProvider; label: string }[] = [
  { provider: "google", label: "Google" },
  { provider: "azure", label: "Microsoft" },
  { provider: "apple", label: "Apple" },
];

const STEP = {
  methods: "Log in to your account",
  "email-code": "Check your email",
  phone: "Verify your mobile",
  "phone-code": "Check your messages",
  profile: "A few last details",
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
  purpose = "account",
  embedded = false,
  intent = null,
}: {
  open: boolean;
  onClose: () => void;
  onViewer: (viewer: Viewer) => void;
  purpose?: "draft" | "account";
  /** Draw the form on the page field. No dialog and no panel. */
  embedded?: boolean;
  intent?: string | null;
}) {
  const ref = useModal(open);
  const router = useRouter();
  const focusRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const countryPicker = useRef<HTMLDetailsElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sessionChanged = useRef(false);
  const oauthWindowRef = useRef<OAuthTab | null>(null);
  const oauthFocusHandler = useRef<(() => void) | null>(null);
  const captchaToken = useRef<string | null>(null);
  const captchaResolve = useRef<((ok: boolean) => void) | null>(null);
  const captchaTimeout = useRef<number | null>(null);
  const [pane, setPane] = useState<Pane>("methods");
  const [contactMethod, setContactMethod] = useState<"email" | "phone">("email");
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
  const [oauthProvider, setOauthProvider] = useState<OAuthProvider | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [checking, setChecking] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [clock, setClock] = useState(0);
  const [resent, setResent] = useState(false);
  const profileCheckNext = useRef<"phone" | "profile" | null>(null);
  const contactMethodTouched = useRef(false);
  const phoneCodeFromMethods = useRef(false);
  const openedFocus = useRef(false);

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

  const finishCaptcha = useCallback((ok: boolean) => {
    const resolve = captchaResolve.current;
    captchaResolve.current = null;
    if (captchaTimeout.current !== null) {
      window.clearTimeout(captchaTimeout.current);
      captchaTimeout.current = null;
    }
    if (!ok) {
      captchaToken.current = null;
      setChecking(false);
    }
    resolve?.(ok);
  }, []);

  const updateCaptcha = useCallback((token: string | null) => {
    if (!token) {
      captchaToken.current = null;
      return;
    }
    captchaToken.current = token;
    if (captchaResolve.current) finishCaptcha(true);
  }, [finishCaptcha]);

  const captchaFailed = useCallback(() => {
    if (!captchaResolve.current) return;
    setError("The security check failed to load. Reload the page to try again.");
    finishCaptcha(false);
  }, [finishCaptcha]);

  function waitForCaptcha(): Promise<boolean> {
    const captcha = otpCaptchaOptions(siteKey, captchaToken.current, process.env.NODE_ENV);
    if (captcha === "unavailable") {
      setError("The security check is unavailable right now.");
      return Promise.resolve(false);
    }
    if (captcha !== "required") return Promise.resolve(true);
    if (captchaResolve.current) return Promise.resolve(false);
    setChecking(true);
    return new Promise((resolve) => {
      captchaResolve.current = resolve;
      captchaTimeout.current = window.setTimeout(() => {
        captchaTimeout.current = null;
        if (!captchaResolve.current) return;
        setError("The security check is unavailable right now.");
        finishCaptcha(false);
      }, CAPTCHA_TIMEOUT_MS);
    });
  }

  useEffect(() => {
    if (!embedded || !intent) return;
    writeSessionJson(SIGN_IN_INTENT, intent);
  }, [embedded, intent]);

  useEffect(() => {
    if (!open) return;
    if (busy || oauthProvider || checking) {
      titleRef.current?.focus();
      return;
    }
    if (pane === "methods" && contactMethodTouched.current) {
      (contactMethod === "phone" ? focusRef : emailInputRef).current?.focus();
      return;
    }
    if (embedded && pane === "methods" && !openedFocus.current) {
      openedFocus.current = true;
      return;
    }
    openedFocus.current = true;
    if (pane === "methods") titleRef.current?.focus();
    else focusRef.current?.focus();
  }, [open, pane, embedded, busy, oauthProvider, checking, contactMethod]);

  useEffect(() => {
    if (!open || !codePane || !resendSeconds) return;
    const timer = window.setTimeout(() => setClock(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [open, codePane, resendSeconds, clock]);

  useEffect(() => () => {
    if (oauthFocusHandler.current) window.removeEventListener("focus", oauthFocusHandler.current);
    const oauthWindow = oauthWindowRef.current;
    if (oauthWindow && !oauthWindow.closed) oauthWindow.close();
  }, []);

  function clearOAuthWatch() {
    if (oauthFocusHandler.current) window.removeEventListener("focus", oauthFocusHandler.current);
    oauthFocusHandler.current = null;
    oauthWindowRef.current = null;
  }

  function resetAndClose() {
    finishCaptcha(false);
    const oauthWindow = oauthWindowRef.current;
    if (oauthWindow && !oauthWindow.closed) oauthWindow.close();
    clearOAuthWatch();
    setPane("methods");
    setContactMethod("email");
    setError("");
    setInvalidField(null);
    setBusy(false);
    setChecking(false);
    setOauthProvider(null);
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
    contactMethodTouched.current = false;
    phoneCodeFromMethods.current = false;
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
    const captcha = otpCaptchaOptions(siteKey, captchaToken.current, process.env.NODE_ENV);
    captchaToken.current = null;
    if (captcha === "unavailable" || captcha === "required") {
      setChecking(false);
      setError(captcha === "unavailable"
        ? "The security check is unavailable right now."
        : "Complete the security check before requesting a code.");
      return false;
    }
    setBusy(true);
    const client = await browserClient();
    if (!client) {
      setBusy(false);
      setChecking(false);
      return false;
    }
    let advance = false;
    try {
      const { error: authError } = "type" in credentials
        ? await client.auth.resend({ ...credentials, options: captcha })
        : await client.auth.signInWithOtp({ ...credentials, options: { ...credentials.options, ...captcha } });
      if (!authError) {
        advance = true;
        return true;
      }
      setError(authError.code === "captcha_failed"
        ? "The security check could not be verified. Complete a new check and try again."
        : authError.message);
      return false;
    } catch {
      setError("The code could not be requested. Try again.");
      return false;
    } finally {
      setChecking(false);
      // Stay on the loading state until the caller shows the next step.
      if (!advance) setBusy(false);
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
    if (!await waitForCaptcha()) return;
    if (!await requestEmailOtp()) return;
    markOtpSent(false);
    setPane("email-code");
    setBusy(false);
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
          setBusy(false);
          return;
        }
      } catch {
        setError("The code could not be requested. Try again.");
        setBusy(false);
        return;
      }
    } else {
      if (!await waitForCaptcha()) return;
      if (!await requestOtp({ phone: phoneNumber })) return;
    }
    markOtpSent(false);
    phoneCodeFromMethods.current = pane === "methods";
    setPane("phone-code");
    setBusy(false);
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
    if (busy || checking || !codePane || resendSeconds) return;
    setError("");
    setResent(false);
    if (!await waitForCaptcha()) return;
    const sent = pane === "email-code" ? await requestEmailOtp()
      : await requestOtp(emailVerified ? { type: "phone_change", phone: phoneNumber } : { phone: phoneNumber });
    if (sent) {
      markOtpSent(true);
      setBusy(false);
      focusRef.current?.focus();
    }
  }

  async function startOAuth(provider: OAuthProvider) {
    if (busy || oauthProvider) return;
    setError("");
    if (!browserProps()) {
      setError("Sign-in is unavailable right now.");
      return;
    }
    const oauthWindow = openOAuthTab((url, target) => window.open(url, target));
    if (!oauthWindow) {
      setError("Allow pop-ups to continue with this provider.");
      return;
    }
    oauthWindowRef.current = oauthWindow;
    setOauthProvider(provider);
    const client = await browserClient();
    if (!client) {
      if (!oauthWindow.closed) oauthWindow.close();
      clearOAuthWatch();
      setOauthProvider(null);
      return;
    }
    try {
      const { data, error: authError } = await client.auth.signInWithOAuth({
        provider,
        options: { ...oauthOptions(provider, `${window.location.origin}/auth/callback`), skipBrowserRedirect: true },
      });
      if (authError || !data.url) {
        if (!oauthWindow.closed) oauthWindow.close();
        clearOAuthWatch();
        setOauthProvider(null);
        setError(authError?.message || "Sign-in did not finish. Try again.");
        return;
      }
      const response = await fetch(data.url, { redirect: "manual" });
      if (providerRedirect({
        type: response.type,
        ok: response.ok,
        status: response.status,
        contentType: response.headers.get("content-type"),
      })) {
        if (oauthWindow.closed) {
          clearOAuthWatch();
          setOauthProvider(null);
          setError("The sign-in window was closed. Try again.");
          return;
        }
        oauthWindow.location.assign(data.url);
        const handleOAuthReturn = () => {
          let callbackUrl: URL | null = null;
          if (!oauthWindow.closed) {
            try {
              callbackUrl = new URL(oauthWindow.location.href);
              if (callbackUrl.origin !== window.location.origin) return;
            } catch {
              return;
            }
            oauthWindow.close();
          }
          clearOAuthWatch();
          if (callbackUrl?.searchParams.get("auth") === "error") {
            setOauthProvider(null);
            setError("Sign-in did not finish. Try again.");
            return;
          }
          sessionChanged.current = true;
          profileCheckNext.current = "profile";
          setOauthProvider(null);
          setBusy(true);
          setError("");
          void (async () => {
            try {
              const profile = await apiJson<{ viewer: Viewer }>("/api/v1/profile");
              if (!profile.ok) {
                setError("Your sign-in finished, but your profile could not be checked. Retry before continuing.");
                return;
              }
              profileCheckNext.current = null;
              sessionChanged.current = true;
              if (profile.data.viewer.profileComplete) {
                onViewer(profile.data.viewer);
                resetAndClose();
                return;
              }
              setPane("profile");
            } catch {
              setError("Your sign-in finished, but your profile could not be checked. Retry before continuing.");
            } finally {
              setBusy(false);
            }
          })();
        };
        oauthFocusHandler.current = handleOAuthReturn;
        window.addEventListener("focus", handleOAuthReturn);
        return;
      }
      if (!oauthWindow.closed) oauthWindow.close();
      clearOAuthWatch();
      setOauthProvider(null);
      setError("That sign-in method is unavailable right now.");
    } catch {
      if (!oauthWindow.closed) oauthWindow.close();
      clearOAuthWatch();
      setOauthProvider(null);
      setError("Sign-in did not finish. Try again.");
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
  const title = STEP[pane];
  const methodPhoneEntry = pane === "methods" && contactMethod === "phone";
  const showPhoneField = pane === "phone" || methodPhoneEntry;
  const phoneRequired = pane === "phone" || methodPhoneEntry;
  const working = busy || checking || oauthProvider !== null;
  const loadingLabel = oauthProvider
    ? `Continuing with ${METHODS.find((item) => item.provider === oauthProvider)?.label ?? "your provider"}`
    : profileCheckNext.current
      ? "Checking your profile"
      : checking
        ? "Sending your code"
        : codePane
          ? "Checking the code"
          : pane === "profile"
            ? "Saving your profile"
            : "Sending your code";
  const previousPane = pane === "email-code" || (pane === "phone" && !emailVerified)
    ? "methods"
    : pane === "phone-code" ? phoneCodeFromMethods.current ? "methods" : "phone" : null;
  const phoneField = showPhoneField ? (
    <div className={styles.phoneRow} data-testid="phone-control">
      <div className={styles.countryField}>
        <span className={styles.visuallyHidden}>Country code</span>
        <details ref={countryPicker} className={styles.countryPicker} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) countryPicker.current?.removeAttribute("open");
        }} onKeyDown={(event) => {
          if (event.key === "Escape") { countryPicker.current?.removeAttribute("open"); event.stopPropagation(); }
        }}>
          <summary aria-label={`Country code — ${country.name}, ${country.code}. Tap to change country`}>
            <span aria-hidden="true">{country.flag}</span>{country.code}<Icon name="chevron" />
          </summary>
          <div className={styles.countryMenu} data-testid="country-menu">
            <label className={styles.countrySearch}>
              <Icon name="search" />
              <input type="search" aria-label="Search countries" placeholder="Search country or code…" value={countrySearch}
                onChange={(event) => setCountrySearch(event.target.value)} />
            </label>
            <div className={styles.countryList} role="group" aria-label="Countries">
              {matchingCountries.map((item) => <button type="button" key={item.name} disabled={busy} aria-current={item.name === country.name ? "true" : undefined}
                onClick={() => {
                  setCountryName(item.name);
                  setCountrySearch("");
                  countryPicker.current?.removeAttribute("open");
                  focusRef.current?.focus({ preventScroll: true });
                }}>
                <span aria-hidden="true">{item.flag}</span><span>{item.name}</span><b>{item.code}</b>
              </button>)}
              {matchingCountries.length === 0 && <p>No countries match that search.</p>}
            </div>
          </div>
        </details>
      </div>
      <label>
        <span>Mobile number</span>
        <input
          ref={methodPhoneEntry || pane === "phone" ? focusRef : undefined}
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="Mobile number"
          disabled={busy || oauthProvider !== null}
          required={phoneRequired}
          aria-invalid={invalidField === "phone"}
          aria-describedby={invalidField === "phone" ? "auth-error" : undefined}
          value={phone}
          onChange={(event) => { setPhone(event.target.value); setInvalidField(null); setError(""); }}
        />
      </label>
    </div>
  ) : null;
  const form = (
      <form
        className={embedded ? `${styles.form} ${styles.embedded}` : styles.form}
        data-pane={pane}
        data-contact-method={pane === "methods" ? contactMethod : undefined}
        data-loading={working ? "true" : undefined}
        aria-labelledby="auth-title"
        aria-busy={working || undefined}
        onSubmit={pane === "methods" ? contactMethod === "email" ? sendEmail : sendPhone : pane === "email-code" ? verifyEmail : pane === "phone" ? sendPhone : pane === "phone-code" ? verifyPhone : saveProfile}
      >
        {embedded ? null : (
          <button className={styles.close} type="button" aria-label="Close sign in" disabled={working} onClick={resetAndClose}>
            <Icon name="close" />
          </button>
        )}
        {working ? (
          <div className={styles.loading} role="status" aria-live="polite">
            <h2 id="auth-title" className={styles.visuallyHidden} ref={titleRef} tabIndex={-1}>{loadingLabel}</h2>
            <span className={styles.loadingTextSkeleton} aria-hidden="true"><i /><i /></span>
            {checking && siteKey ? (
              <div className={styles.securityCheck}>
                <TurnstileWidget
                  key={`${pane}-${captchaAttempt}`}
                  action={OTP_CAPTCHA_ACTION}
                  siteKey={siteKey}
                  onToken={updateCaptcha}
                  onUnavailable={captchaFailed}
                />
              </div>
            ) : null}
          </div>
        ) : (
        <>
        <header className={styles.header}>
          {previousPane ? (
            <button
              className={styles.iconButton}
              type="button"
              aria-label="Back"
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
        </header>
        <p id="auth-description" className={styles.description}>
          {pane === "methods" ? contactMethod === "phone"
            ? "Add your mobile number. We’ll send a 6-digit code to confirm it’s yours."
            : purpose === "draft"
              ? "Log in to draft this agreement. Nothing is generated until your account is open."
              : "Continue with a provider, a mobile number, or email." : null}
          {pane === "email-code" ? <>Enter the 6-digit code sent to <strong>{email.trim()}</strong>. It expires in 10 minutes.</> : null}
          {pane === "phone" ? "Add your mobile number. We’ll send a 6-digit code to confirm it’s yours." : null}
          {pane === "phone-code" ? <>Enter the 6-digit code sent to <strong>{country.code} {digitsOf(phone)}</strong>. It expires in 10 minutes.</> : null}
          {pane === "profile" ? "Tell us your name and date of birth. Your name appears on your profile and contracts." : null}
        </p>
        {error ? (
          <p id="auth-error" className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {profileCheckNext.current ? <button type="button" className={styles.secondary} onClick={() => void retryProfileCheck()}>Retry profile check</button> : null}
        {pane === "methods" ? (
          <>
            <div className={styles.providers}>
              {METHODS.map(({ provider, label }) => {
                const selected = oauthProvider === provider;
                return (
                <button className={styles.provider} type="button" key={provider} data-selected={selected || undefined} aria-pressed={selected} disabled={busy || oauthProvider !== null} onClick={() => void startOAuth(provider)}>
                  <ProviderMark provider={provider} />
                  Continue with {label}
                </button>
                );
              })}
              <button className={styles.provider} type="button" data-selected={contactMethod === "phone" || undefined}
                aria-pressed={contactMethod === "phone"} disabled={busy || oauthProvider !== null}
                onClick={() => {
                  contactMethodTouched.current = true;
                  setError("");
                  setInvalidField(null);
                  setCountrySearch("");
                  setContactMethod(contactMethod === "phone" ? "email" : "phone");
                }}>
                <Icon name={contactMethod === "phone" ? "mail" : "phone"} />
                {contactMethod === "phone" ? "Use email instead" : "Use a mobile number"}
              </button>
            </div>
            <p className={styles.divider}>or</p>
            {contactMethod === "email" ? (
              <label className={styles.emailField}>
                <span>Email address</span>
                <input
                  ref={emailInputRef}
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="Email address"
                  required
                  disabled={busy || oauthProvider !== null}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
            ) : phoneField}
            <button className={styles.primary} type="submit" disabled={busy || oauthProvider !== null}>
              Continue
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
            {resent ? <p className={styles.description} role="status">A new code was sent.</p> : null}
            <button className={styles.primary} type="submit" disabled={busy || Boolean(profileCheckNext.current)}>
              Continue
            </button>
          </>
        ) : null}
        {pane === "phone" ? phoneField : null}
        {pane === "phone" ? (
          <>
            <button className={styles.primary} type="submit" disabled={busy}>
              Continue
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
        </>
        )}
      </form>
  );

  if (embedded) return form;

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      data-pane={pane}
      aria-labelledby="auth-title"
      aria-describedby={working || checking ? undefined : "auth-description"}
      onCancel={(event) => { if (working) event.preventDefault(); }}
      onClose={() => {
        if (open) resetAndClose();
      }}
    >
      <div className={styles.page}>
        <aside className={styles.stage}>
          <WorkspaceField caption="" />
          <div className={styles.contract}>
            <AgreementSlides />
          </div>
        </aside>
        {form}
      </div>
    </dialog>
  );
}

function OtpCode({ label, code, setCode, inputRef, disabled }: {
  label: string; code: string; setCode: (code: string) => void; inputRef: RefObject<HTMLInputElement | null>; disabled: boolean;
}) {
  return <label className={styles.otpCode}><span>{label}</span>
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
