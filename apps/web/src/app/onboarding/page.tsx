"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Brand } from "@/components/brand";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
const steps = [
  "Hospital profile",
  "Departments",
  "Consultation hours",
  "Doctors & staff",
  "Wards & beds",
  "Hospital settings",
  "Open dashboard",
];
type Settings = {
  hospital: { name: string; id: string };
  profile?: { address: string; phone: string };
  departments: { name: string }[];
  wards: { name: string; _count: { beds: number } }[];
  preferences?: { language: string; slot: number };
  service?: {
    specialty: string;
    registrationNumber: string;
    fee: number;
    start: string;
    end: string;
  };
};
export default function Setup() {
  const { user, loading } = useAuth();
  const [step, jump] = useState(1),
    [busy, set] = useState(false),
    [error, fail] = useState("");
  const {
    data: d,
    refetch,
    isError,
  } = useQuery({
    queryKey: ["hospital", user?.id],
    queryFn: () => apiFetch<Settings>("/hospitals/settings"),
    enabled: user?.role === "CHIEF_DOCTOR_OWNER",
  });
  if (!loading && user?.role !== "CHIEF_DOCTOR_OWNER")
    return (
      <main className="desk">
        <Link href="/login">Sign in as the hospital owner</Link>
      </main>
    );
  if (!d)
    return (
      <p role="status">
        {isError
          ? "Could not load hospital settings. Refresh to retry."
          : "Loading hospital…"}
      </p>
    );
  function next(n: number) {
    fail("");
    jump(n);
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    set(true);
    fail("");
    const body: Record<string, unknown> = { step };
    new FormData(e.currentTarget).forEach(
      (v, k) =>
        (body[k] = ["count", "slot", "fee"].includes(k) ? Number(v) : v),
    );
    try {
      if (step !== 4)
        await apiFetch("/hospitals/settings", {
          method: "POST",
          body: JSON.stringify(body),
        });
      if (step === 7) {
        location.assign("/dashboard");
        return;
      }
      await refetch();
      next(step + 1);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
    }
  }
  const field = (
    name: string,
    label: string,
    value?: string | number,
    type = "text",
  ) => (
    <label>
      {label}
      <input
        className="input"
        type={type}
        name={name}
        required
        defaultValue={value}
        min={name === "count" ? 1 : 0}
      />
    </label>
  );
  return (
    <main className="setup-wrap">
      <Brand />
      <div className="setup-layout">
        <nav aria-label="Hospital setup">
          {steps.map((s, i) => (
            <button
              disabled={busy}
              key={s}
              aria-current={step === i + 1 ? "step" : undefined}
              onClick={() => next(i + 1)}
            >
              {i + 1}. {s}
            </button>
          ))}
        </nav>
        <section className="card inset">
          <span className="eyebrow">
            {d.hospital.name} · Step {step} of 7
          </span>
          <h1 className="mt-2 text-2xl font-semibold">{steps[step - 1]}</h1>
          <progress aria-label="Hospital setup" max={7} value={step}/><form key={step} className="access-form" onSubmit={save}>
            {step === 1 && (
              <>
                {field("address", "Hospital address", d.profile?.address)}
                {field("phone", "Contact number", d.profile?.phone, "tel")}
                <p>
                  Complete what you need now. Return through Management →
                  Hospital setup.
                </p>
              </>
            )}
            {step === 2 && (
              <>
                <p>
                  Available departments ·{" "}
                  {d.departments.map((x) => x.name).join(", ")}
                </p>
                {field("department", "New department or specialty")}
              </>
            )}
            {step === 3 && (
              <>
                <p>
                  Publish your consultation hours from Monday to Saturday. Skip
                  to keep your profile off the booking list.
                </p>
                {field("specialty", "Specialty", d.service?.specialty)}
                {field(
                  "registrationNumber",
                  "Medical registration number",
                  d.service?.registrationNumber,
                )}
                {field(
                  "fee",
                  "Consultation fee in rupees",
                  d.service?.fee,
                  "number",
                )}
                {field("start", "Start", d.service?.start || "09:00", "time")}
                {field("end", "End", d.service?.end || "17:00", "time")}
              </>
            )}
            {step === 4 && (
              <>
                <p>
                  Assign a role and department, then approve each completed
                  application. Open employee accounts in a new tab to keep your
                  place here.
                </p>
                <Link target="_blank" rel="noopener" href="/dashboard/accounts">
                  Invite doctors and employees ↗
                </Link>
              </>
            )}
            {step === 5 && (
              <>
                <p>
                  {d.wards.length
                    ? d.wards
                        .map((w) => w.name + " · " + w._count.beds + " beds")
                        .join(", ")
                    : "No wards yet. Outpatient clinics can skip this step."}
                </p>
                {field("ward", "New ward")}
                {field("floor", "Floor")}
                {field("count", "Number of beds (1–100)", 4, "number")}
              </>
            )}
            {step === 6 && (
              <>
                <label>
                  Owner language
                  <select
                    className="input"
                    name="language"
                    defaultValue={d.preferences?.language}
                  >
                    <option value="en">English</option>
                    <option value="hi">हिन्दी</option>
                  </select>
                </label>
                <label>
                  Consultation slot length
                  <select
                    name="slot"
                    className="input"
                    defaultValue={d.preferences?.slot || 15}
                  >
                    {[10, 15, 30].map((n) => (
                      <option value={n} key={n}>
                        {n} minutes
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {step === 7 && (
              <>
                <p>
                  Your workspace is ready to explore. Share this registration
                  link with evaluation patients.
                </p>
                <input
                  className="input"
                  aria-label="Patient registration link"
                  readOnly
                  onFocus={(e) => e.target.select()}
                  value={
                    location.origin + "/register?hospital=" + d.hospital.id
                  }
                />
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="btn-primary" type="submit" disabled={busy}>
              {busy
                ? "Saving…"
                : step === 7
                  ? "Open dashboard"
                  : step === 4
                    ? "Continue"
                    : "Save and continue"}
            </button>
            {step < 7 && step !== 4 && (
              <button
                disabled={busy}
                type="button"
                onClick={() => next(step + 1)}
              >
                Skip for now
              </button>
            )}
          </form>
        </section>
      </div>
    </main>
  );
}
