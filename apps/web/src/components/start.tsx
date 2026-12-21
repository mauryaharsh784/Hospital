'use client';
import {AccessSide,HospitalLinks} from '@/components/access-side';
import { useState, useEffect } from "react";
import Link from "next/link";
import { Brand } from "./brand";
import { HospitalPicker } from "./hospital-picker";
import { Password } from "./access-flow";
import { apiFetch, bindHome, choose, setTokens } from "@/lib/api";
import type { SessionUser } from "@/lib/auth-context";

const choices = [
  "CHIEF_DOCTOR_OWNER",
  "DOCTOR",
  "NURSE",
  "RECEPTIONIST",
  "PHARMACIST",
  "LAB_TECHNICIAN",
  "RADIOLOGIST",
  "ACCOUNTANT",
  "HR_MANAGER",
  "INVENTORY_MANAGER",
  "PATIENT",
];
export function Start({ mode }: { mode: "demo" | "register" | "remind" }) {
  const demo = mode === "demo",
    register = mode === "register";
  const [busy, set] = useState(false),
    [error, fail] = useState(""),
    [notice, show] = useState("");
  const [sent, verify] = useState(false),
    [cooldown, cool] = useState(0);
  useEffect(() => {
    if (cooldown) {
      const timer = setTimeout(() => cool(cooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const read = (key: string) => String(form.get(key) || "");
    const resend =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("name") ===
      "resend";
    const post = <T,>(route: string, body: object) =>
      apiFetch<T>(route, {
        method: "POST",
        headers: mode === "remind" ? {} : { "x-hospital": "legacy" },
        body: JSON.stringify(body),
      });
    set(true);
    fail("");
    show("");
    try {
      const email = read("email");
      if (demo) {
        const result = await post<{ user: SessionUser; accessToken: string }>(
          "/hospitals/demo",
          { role: read("role") },
        );
        bindHome(result.user.hospital!.id);
        setTokens(result.accessToken);
        location.assign(
          result.user.role === "PATIENT" ? "/patient" : "/dashboard",
        );
      } else if (!register) {
        show(
          (
            await post<{ message: string }>("/auth/codes", {
              identifier: read("identifier"),
              purpose: "LOGIN_ID",
            })
          ).message,
        );
        cool(60);
      } else if (!sent || resend) {
        show(
          (
            await post<{ message: string }>("/hospitals/verification", {
              email,
            })
          ).message,
        );
        verify(true);
        cool(60);
      } else {
        if (read("confirm") !== read("password"))
          throw Error("Passwords must match.");
        const { id } = await post<{ id: string }>("/hospitals", {
          email,
          phone: read("phone"),
          fullName: read("fullName"),
          name: read("name"),
          address: read("address"),
          terms: form.has("terms"),
          code: read("code"),
          password: read("password"),
        });
        choose(id);
        location.assign("/login?hospital=" + id + '&created=1');
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <div className="auth">
      <AccessSide kind={demo?"demo":register?"register":"access"}/>
      <main>
        <div className="auth-box">
          <Brand />
          <h1>
            {demo
              ? "Try the hospital OS"
              : register
                ? "Register your hospital"
                : "Find your login ID"}
          </h1>
          <p>
            {demo
              ? "Start a private 30-minute tour with synthetic records. Explore dashboards and try patient check-in, queue calls and doctor breaks. Other changes are disabled. Never enter real information."
              : register
                ? "Create an independent workspace. Verify your email, then sign in as the chief doctor or owner. No payment required."
                : "Enter your verified contact to request a private reminder."}
          </p>
          {register&&<><strong>{sent?'2 of 2 · Hospital and owner details':'1 of 2 · Verify your email'}</strong><progress aria-label="Registration progress" value={sent?2:1} max={2}/></>}
          {demo&&<div className="hospital-banner">Start with the owner role for clinical and management views. Each tour has its own data.</div>}
          <form className="access-form" onSubmit={submit} aria-busy={busy}>
            {demo ? (
              <label>
                Explore as
                <select className="input" name="role">
                  {choices.map((x) => (
                    <option key={x} value={x}>
                      {x === "CHIEF_DOCTOR_OWNER"
                        ? "Chief doctor / Owner"
                        : x
                            .replaceAll("_", " ")
                            .toLowerCase()
                            .replace(/\b\w/g, (c) => c.toUpperCase())}
                    </option>
                  ))}
                </select>
              </label>
            ) : register ? (
              <>
                <label>
                  Owner email
                  <input
                    className="input"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    readOnly={sent}
                  />
                </label>
                {sent && (
                  <>
                    <div className="between">
                      <button
                        type="button"
                        onClick={() => {
                          verify(false);
                          show("");
                        }}
                      >
                        Change email
                      </button>
                      <button
                        type="submit"
                        formNoValidate
                        name="resend"
                        disabled={busy || !!cooldown}
                      >
                        {cooldown
                          ? "Resend in " + cooldown + "s"
                          : "Resend code"}
                      </button>
                    </div>
                    <label>
                      Verification code
                      <input
                        className="input"
                        name="code"
                        pattern="[0-9]{8}"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                      />
                    </label>
                    {Object.entries({
                      name: "Hospital name",
                      address: "Hospital address",
                      fullName: "Owner full name",
                      phone: "Mobile number",
                    }).map(([name, label]) => (
                      <label key={name}>
                        {label}
                        <input
                          className="input"
                          name={name}
                          minLength={name === "address" ? 5 : 2}
                          type={name === "phone" ? "tel" : "text"}
                          required
                        />
                      </label>
                    ))}
                    <h2>Secure your account</h2><Password name="password" label="Create password" />
                    <small>
                      12 or more characters with uppercase, lowercase and a
                      number.
                    </small>
                    <Password name="confirm" label="Confirm password" />
                    <details>
                      <summary>Evaluation terms and privacy notice</summary>
                      <p>
                        Register only if authorized to act for your hospital.
                        Use synthetic patient records for evaluation. Your
                        hospital name appears in the public selector. Contact
                        details and credentials are stored to provide access.
                        Verification providers process delivery details. Contact
                        the operator of this installation to request removal.
                      </p>
                    </details>
                    <label className="flex gap-2">
                      <input type="checkbox" name="terms" required />I accept
                      the evaluation terms and privacy notice.
                    </label>
                  </>
                )}
              </>
            ) : (
              <>
                <HospitalPicker />
                <label>
                  Verified email or mobile
                  <input name="identifier" className="input" required />
                </label>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            <button
              className="btn-primary"
              type="submit"
              disabled={busy || (mode === "remind" && !!cooldown)}
            >
              {busy
                ? "Please wait…"
                : demo
                  ? "Start interactive demo"
                  : register
                    ? sent
                      ? "Verify and create hospital"
                      : "Request email code"
                    : cooldown
                      ? "Retry in " + cooldown + "s"
                      : "Request login ID"}
            </button>
          </form>
          <Link className="back-link" href="/login">
            Back to sign in
          </Link>
        </div>
      </main>
    </div>
  );
}
