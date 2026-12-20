'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck,
  Clock,
  ShieldCheck,
  Ambulance,
  Stethoscope,
  HeartPulse,
  Building2,
  MapPin,
  Phone,
  Star,
  ChevronDown,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { PublicHeader } from '@/components/public-header';
import { useAuth } from '@/lib/auth-context';
import { DICT } from '@/lib/i18n';
import { apiFetch } from '@/lib/api';
import { formatINR } from '@niramaya/shared';

interface Dept { id: string; code: string; name: string; nameHi: string; floor?: string; consultationFee: number; _count?: { doctors: number } }
interface Doc { id: string; specialization: string; specializationHi: string; experienceYears: number; consultationFee: number; isAvailable: boolean; roomNumber?: string; bio?: string; employee: { user: { fullName: string } }; department: { name: string; nameHi: string } }
interface Pkg { id: string; name: string; nameHi: string; description: string; testsCount: number; priceMinor: number; isPopular: boolean }
interface Testimonial { id: string; authorName: string; department: string; quote: string; quoteHi: string; rating: number }
interface Faq { id: string; question: string; questionHi: string; answer: string; answerHi: string }

export default function HomePage() {
  const { lang } = useAuth();
  const t = DICT[lang];
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const [ambForm, setAmbForm] = useState({ callerName: '', callerPhone: '', pickupAddress: '', severity: 'URGENT' });
  const [ambResult, setAmbResult] = useState<{ requestCode?: string; error?: string } | null>(null);
  const [ambBusy, setAmbBusy] = useState(false);

  const { data: departments = [] } = useQuery<Dept[]>({ queryKey: ['pub-depts'], queryFn: () => apiFetch('/public/departments') });
  const { data: doctors = [] } = useQuery<Doc[]>({ queryKey: ['pub-docs'], queryFn: () => apiFetch('/public/doctors') });
  const { data: packages = [] } = useQuery<Pkg[]>({ queryKey: ['pub-pkgs'], queryFn: () => apiFetch('/public/packages') });
  const { data: testimonials = [] } = useQuery<Testimonial[]>({ queryKey: ['pub-tests'], queryFn: () => apiFetch('/public/testimonials') });
  const { data: faqs = [] } = useQuery<Faq[]>({ queryKey: ['pub-faqs'], queryFn: () => apiFetch('/public/faqs') });

  const handleAmbulance = async (e: React.FormEvent) => {
    e.preventDefault();
    setAmbBusy(true);
    setAmbResult(null);
    try {
      const res = await apiFetch<{ requestCode: string }>('/public/ambulance', {
        method: 'POST',
        body: JSON.stringify(ambForm),
      });
      setAmbResult({ requestCode: res.requestCode });
      setAmbForm({ callerName: '', callerPhone: '', pickupAddress: '', severity: 'URGENT' });
    } catch (err) {
      setAmbResult({ error: (err as Error).message });
    } finally {
      setAmbBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-24 lg:px-8">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3.5 py-1.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-200/80 dark:bg-brand-900/30 dark:text-brand-200 dark:ring-brand-800">
              <HeartPulse className="h-3.5 w-3.5" />
              {t.heroBadge}
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12] dark:text-white">
              {t.heroTitle}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              {t.heroSubtitle}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/book" className="btn-primary px-6 py-3">
                <CalendarCheck className="h-4 w-4" />
                {t.ctaBook}
              </Link>
              <Link href="/live-queue" className="btn-secondary px-6 py-3">
                <Clock className="h-4 w-4 text-brand-600" />
                {t.ctaTrack}
              </Link>
              <a href="#emergency" className="btn-secondary border-rose-200 px-5 py-3 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300">
                <Ambulance className="h-4 w-4" />
                {t.ctaAmbulance}
              </a>
            </div>
            <div className="mt-10 grid grid-cols-2 gap-4 border-t border-slate-100 pt-8 sm:grid-cols-4 dark:border-slate-800">
              <div>
                <div className="text-2xl font-bold text-slate-900 dark:text-white">{doctors.length || '—'}</div>
                <div className="text-xs text-slate-500">{t.statDoctors}</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-900 dark:text-white">{departments.length || '—'}</div>
                <div className="text-xs text-slate-500">{t.navDepartments}</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-900 dark:text-white">24×7</div>
                <div className="text-xs text-slate-500">{t.statEmergency}</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-brand-600">EN / हिंदी</div>
                <div className="text-xs text-slate-500">Bilingual Care</div>
              </div>
            </div>
          </div>

          {/* Right side: Calm operational assurance card */}
          <div className="lg:col-span-5">
            <div className="card p-6 sm:p-8 shadow-soft">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">Smart OPD Desk</div>
                  <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">Zero Confusion Visit Flow</h2>
                </div>
                <ShieldCheck className="h-8 w-8 text-brand-600" />
              </div>
              <ol className="mt-5 space-y-4 text-sm">
                {[
                  { title: 'Book Online in 30s', desc: 'Pick department, doctor, and preferred slot with upfront consultation fee.' },
                  { title: 'Receive Live Token', desc: 'Track tokens ahead and dynamic wait estimate without calling reception.' },
                  { title: 'Private Waiting Room TV', desc: 'Public displays show token numbers only — never names or diagnoses.' },
                  { title: 'Digital Records Forever', desc: 'Download approved prescriptions, verified lab reports, and receipts anytime.' },
                ].map((step, i) => (
                  <li key={step.title} className="flex gap-3.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700 dark:bg-brand-900/60 dark:text-brand-200">
                      {i + 1}
                    </span>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{step.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{step.desc}</div>
                    </div>
                  </li>
                ))}
              </ol>
              <Link href="/live-queue" className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-brand-600 dark:hover:bg-brand-700">
                Open Live Token Tracker <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Departments */}
      <section id="departments" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">Specialties</div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t.secDepts}</h2>
          </div>
          <Link href="/book" className="text-sm font-semibold text-brand-600 hover:underline">Book consultation →</Link>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {departments.length === 0 ? (
            <div className="card col-span-full p-8 text-center text-sm text-slate-500">
              Connect the API server & PostgreSQL seed database to display live departments.
            </div>
          ) : (
            departments.map((d) => (
              <div key={d.id} className="card p-5 transition hover:border-brand-300 dark:hover:border-brand-700">
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-brand-50 p-2 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <span className="text-xs font-medium text-slate-400">{d.code}</span>
                </div>
                <h3 className="mt-4 font-semibold text-slate-900 dark:text-white">
                  {lang === 'hi' ? d.nameHi : d.name}
                </h3>
                <div className="mt-1 text-xs text-slate-500">{d.floor || 'Main Building'}</div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="text-slate-500">{d._count?.doctors || 0} doctors</span>
                  {d.consultationFee > 0 && (
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {formatINR(d.consultationFee)}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Doctors Directory */}
      <section id="doctors" className="border-y border-slate-200/70 bg-white py-16 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">Faculty</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t.secDoctors}</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {doctors.map((doc) => (
              <div key={doc.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
                    <Stethoscope className="h-5 w-5" />
                  </div>
                  <span className={`badge ${doc.isAvailable ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-50 text-amber-700'}`}>
                    {doc.isAvailable ? 'Available' : 'Busy'}
                  </span>
                </div>
                <h3 className="mt-4 font-semibold text-slate-900 dark:text-white">
                  {doc.employee.user.fullName}
                </h3>
                <div className="text-xs font-medium text-brand-600">
                  {lang === 'hi' ? doc.specializationHi : doc.specialization}
                </div>
                <p className="mt-2 line-clamp-2 text-xs text-slate-500">{doc.bio}</p>
                <div className="mt-auto pt-4 flex items-center justify-between border-t border-slate-100 text-xs dark:border-slate-800">
                  <span className="text-slate-500">{doc.experienceYears} yrs exp</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{formatINR(doc.consultationFee)}</span>
                </div>
                <Link href={`/book?doctorId=${doc.id}`} className="btn-secondary mt-3 w-full py-2 text-xs">
                  Book Slot
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Health Packages */}
      <section id="packages" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">Preventive Care</div>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t.secPackages}</h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {packages.map((p) => (
            <div key={p.id} className={`card flex flex-col p-5 ${p.isPopular ? 'ring-2 ring-brand-600/30 border-brand-500' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{p.testsCount} tests included</span>
                {p.isPopular && <span className="badge bg-brand-50 text-brand-700">Popular</span>}
              </div>
              <h3 className="mt-3 font-bold text-slate-900 dark:text-white">{lang === 'hi' ? p.nameHi : p.name}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">{p.description}</p>
              <div className="mt-auto pt-5 flex items-baseline justify-between">
                <span className="text-xl font-bold text-slate-900 dark:text-white">{formatINR(p.priceMinor)}</span>
                <Link href="/book" className="text-xs font-semibold text-brand-600 hover:underline">Book →</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Emergency & Ambulance Request */}
      <section id="emergency" className="bg-slate-900 py-16 text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-200">
              <Ambulance className="h-3.5 w-3.5" /> 24×7 Emergency & Trauma
            </span>
            <h2 className="mt-4 text-3xl font-bold">Need urgent ambulance assistance?</h2>
            <p className="mt-3 text-sm text-slate-300">
              For life-threatening emergencies always call <strong>108 / +91 522-400-0108</strong> immediately. You can also dispatch a request directly to our reception & emergency desk.
            </p>
            <div className="mt-8 space-y-3 text-sm text-slate-300">
              <div className="flex items-center gap-3"><Phone className="h-4 w-4 text-brand-400" /> Emergency Desk: +91 522-400-0108</div>
              <div className="flex items-center gap-3"><MapPin className="h-4 w-4 text-brand-400" /> Sector 4, Gomti Health Corridor, Lucknow, UP (Synthetic Address)</div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <form onSubmit={handleAmbulance} className="rounded-2xl bg-white p-6 text-slate-900 shadow-lg">
              <h3 className="text-base font-bold">Request Ambulance Dispatch</h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <input required placeholder="Caller Name" value={ambForm.callerName} onChange={(e) => setAmbForm({ ...ambForm, callerName: e.target.value })} className="input" />
                <input required placeholder="Phone Number" value={ambForm.callerPhone} onChange={(e) => setAmbForm({ ...ambForm, callerPhone: e.target.value })} className="input" />
              </div>
              <textarea required rows={2} placeholder="Pickup Address & Landmark" value={ambForm.pickupAddress} onChange={(e) => setAmbForm({ ...ambForm, pickupAddress: e.target.value })} className="input mt-3" />
              <div className="mt-3 flex items-center gap-3">
                <select value={ambForm.severity} onChange={(e) => setAmbForm({ ...ambForm, severity: e.target.value })} className="input">
                  <option value="CRITICAL">Critical</option>
                  <option value="URGENT">Urgent</option>
                  <option value="STANDARD">Non-emergency transfer</option>
                </select>
                <button disabled={ambBusy} type="submit" className="btn-primary shrink-0 bg-rose-600 hover:bg-rose-700">
                  {ambBusy ? 'Sending...' : 'Dispatch Alert'}
                </button>
              </div>
              {ambResult?.requestCode && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Request logged ({ambResult.requestCode}). Our desk has received a live alert.
                </div>
              )}
              {ambResult?.error && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800">
                  <AlertCircle className="h-4 w-4" /> {ambResult.error}
                </div>
              )}
            </form>
          </div>
        </div>
      </section>

      {/* Testimonials & FAQs */}
      <section className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{t.secTestimonials}</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {testimonials.map((item) => (
            <div key={item.id} className="card p-5">
              <div className="flex gap-0.5 text-amber-400">
                {Array.from({ length: item.rating }).map((_, i) => <Star key={i} className="h-4 w-4 fill-current" />)}
              </div>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">“{lang === 'hi' ? item.quoteHi : item.quote}”</p>
              <div className="mt-4 text-xs font-semibold text-slate-900 dark:text-white">{item.authorName}</div>
              <div className="text-[11px] text-slate-400">{item.department}</div>
            </div>
          ))}
        </div>

        <h2 className="mt-16 text-2xl font-bold text-slate-900 dark:text-white">{t.secFaq}</h2>
        <div className="mt-6 space-y-3">
          {faqs.map((f) => {
            const open = openFaq === f.id;
            return (
              <div key={f.id} className="card overflow-hidden">
                <button
                  onClick={() => setOpenFaq(open ? null : f.id)}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold text-slate-900 dark:text-white"
                >
                  {lang === 'hi' ? f.questionHi : f.question}
                  <ChevronDown className={`h-4 w-4 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && (
                  <div className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-300">
                    {lang === 'hi' ? f.answerHi : f.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <footer className="mt-auto border-t border-slate-200 bg-white py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4">
          © {new Date().getFullYear()} Niramaya Care Hospital. Single-Hospital Operating System · Demo/synthetic records only.
        </div>
      </footer>
    </div>
  );
}
