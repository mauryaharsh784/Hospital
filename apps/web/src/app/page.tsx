'use client';

import React, { useState } from 'react';
import { Brand } from '@/components/brand';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck, MonitorPlay, ClipboardList, ReceiptIndianRupee, Pill, FlaskConical, BedDouble, QrCode, Users, ScanLine,
  Clock,
  ShieldCheck,
  Ambulance,
  Stethoscope,
  HeartPulse, Baby, Bone, Brain, Eye, Ear,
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
interface Doc {departmentId:string;onBreak:boolean;synthetic?:boolean; id: string; specialization: string; specializationHi: string; experienceYears: number; consultationFee: number; isAvailable: boolean; roomNumber?: string; bio?: string; employee: { qualification?:string; user: { fullName: string } }; department: { name: string; nameHi: string } }
interface Pkg { id: string; name: string; nameHi: string; description: string; testsCount: number; priceMinor: number; isPopular: boolean }
interface Testimonial { verified?:boolean; id: string; authorName: string; department: string; quote: string; quoteHi: string; rating: number }
interface Faq { id: string; question: string; questionHi: string; answer: string; answerHi: string }

export default function HomePage() {
  const { lang } = useAuth();
  const t = DICT[lang];
  const hi=lang==='hi'
  const [filter,search]=useState('')
  const [available,only]=useState(false)
  const [compare,sort]=useState('default')
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const [ambForm, setAmbForm] = useState({ callerName: '', callerPhone: '', pickupAddress: '', severity: 'URGENT' });
  const [ambResult, setAmbResult] = useState<{ requestCode?: string; error?: string } | null>(null);
  const [ambBusy, setAmbBusy] = useState(false);

  const { data: departments = [] } = useQuery<Dept[]>({ queryKey: ['pub-depts'], queryFn: () => apiFetch('/public/departments') });
  const { data: doctors = [] } = useQuery<Doc[]>({ queryKey: ['pub-docs'], queryFn: () => apiFetch('/public/doctors') });
  const { data: packages = [] } = useQuery<Pkg[]>({ queryKey: ['pub-pkgs'], queryFn: () => apiFetch('/public/packages') });
  const { data: testimonials = [] } = useQuery<Testimonial[]>({ queryKey: ['pub-tests'], queryFn: () => apiFetch('/public/testimonials') });
  const { data: faqs = [] } = useQuery<Faq[]>({ queryKey: ['pub-faqs'], queryFn: () => apiFetch('/public/faqs') });

  const roster=doctors.filter(d=>(!available||d.isAvailable&&!d.onBreak)&&[d.employee.user.fullName,d.specialization,d.specializationHi,d.department.name,d.department.nameHi].join(' ').toLowerCase().includes(filter.trim().toLowerCase()))
  const bookable=(id:string)=>doctors.filter(d=>d.departmentId===id&&d.isAvailable&&!d.onBreak)
  const softwareActions=<div className="actions"><Link href="/demo"><MonitorPlay size={18}/>{hi?'डेमो देखें':'Try interactive demo'}</Link><Link href="/register-hospital">{hi?'अस्पताल पंजीकरण':'Register your hospital'} →</Link></div>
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
      <div className="platform-strip"><div><b>{hi?'अस्पताल प्रबंधन सॉफ्टवेयर':'Niramaya for hospitals'} · <a href="#platform">{hi?'सुविधाएँ':'Explore the platform'}</a></b>{softwareActions}</div></div>
      <PublicHeader /><main>

      <section className="welcome">
        <div className="hero">
          <div>
            <span className="eyebrow">{lang==='hi'?'निरामय केयर अस्पताल':'Niramaya Care Hospital'}</span>
            <h1>{lang==='hi'?'आपकी देखभाल,':'Find your doctor.'}<br/><em>{lang==='hi'?'हर कदम पर।':'Plan your visit.'}</em></h1>
            <p>{lang==='hi'?'विशेषज्ञ चुनें, अपॉइंटमेंट बुक करें और अपनी बारी देखें।':'Find the right specialist, book a visit and see when it’s your turn. All in one place.'}</p>
            <div className="actions">
              <Link href="/book" className="btn-primary"><CalendarCheck size={18}/>{lang==='hi'?'अपॉइंटमेंट बुक करें':'Book appointment'}</Link>
              <Link href="/live-queue" className="btn-secondary"><Clock size={18}/>{t.navLiveQueue}</Link>
            </div>
            <a className="emergency-link" href="#emergency"><Ambulance size={18}/>{lang==='hi'?'आपातकालीन सहायता':'Emergency assistance'} <ArrowRight size={15}/></a>
          </div>
          <figure><img width={1280} height={853} src="/care-1280.webp" srcSet="/care-640.webp 640w, /care-1280.webp 1280w" sizes="(max-width:960px) 92vw, 630px" alt="Illustration of a consultation" fetchPriority="high"/><figcaption>{lang==='hi'?'प्रतीकात्मक चित्र':'Illustrative image · AI generated'}</figcaption></figure>
        </div>
      </section>
      <section className="visit-path">{[
        [Stethoscope,lang==='hi'?'डॉक्टर चुनें':'Find a doctor',lang==='hi'?'विशेषज्ञ और फीस देखें':'Compare specialties and fees','#doctors'],
        [Building2,lang==='hi'?'अपनी यात्रा की योजना बनाएँ':'Plan your visit',lang==='hi'?'विभाग और स्थान':'Departments and locations','#departments'],
        [ShieldCheck,lang==='hi'?'मेरे रिकॉर्ड':'Access your records',lang==='hi'?'रिपोर्ट और पर्चे':'Reports and prescriptions','/patient']
      ].map(([Icon,title,text,href])=>{const Symbol=Icon as typeof Stethoscope;return <Link key={String(title)} href={String(href)}><Symbol/><div><b>{String(title)}</b><p>{String(text)}</p></div><ArrowRight size={17}/></Link>})}</section>
      <section id="departments" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">{hi?'विशेषज्ञताएँ':'Specialties'}</div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t.secDepts}</h2>
          </div>
          <Link href="/book" className="text-sm font-semibold text-brand-600 hover:underline">{hi?'परामर्श बुक करें':'Book consultation'} →</Link>
        </div>
        <div className="care-grid mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {departments.length === 0 ? (
            <div className="card col-span-full p-8 text-center text-sm text-slate-500">
              Department information is unavailable. Please check again shortly.
            </div>
          ) : (
            departments.map((d) => (
              <div key={d.id} className="card p-5 transition hover:border-brand-300 dark:hover:border-brand-700">
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-brand-50 p-2 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
                    {React.createElement(/cardio/i.test(d.name)?HeartPulse:/child|paed|pedi/i.test(d.name)?Baby:/ortho/i.test(d.name)?Bone:/neuro/i.test(d.name)?Brain:/eye|ophth/i.test(d.name)?Eye:/^ENT/i.test(d.name)?Ear:/lab/i.test(d.name)?ShieldCheck:Stethoscope,{size:21})}
                  </span>
                  <span className="text-xs font-medium text-slate-400">{d.code}</span>
                </div>
                <h3 className="mt-4 font-semibold text-slate-900 dark:text-white">
                  {lang === 'hi' ? d.nameHi : d.name}
                </h3>
                <div className="mt-1 text-xs text-slate-500">{d.floor}</div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="text-slate-500">{bookable(d.id).length} {hi?'डॉक्टर उपलब्ध':bookable(d.id).length===1?'doctor available':'doctors available'}</span>
                  {d.consultationFee > 0 && (
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {formatINR(d.consultationFee)}</span>)}</div>
                {bookable(d.id).length?<Link className="btn-secondary" href={'/book?departmentId='+d.id}>{hi?'डॉक्टर चुनें':'Choose doctor'} <ArrowRight size={15}/></Link>:<p>{hi?'ऑनलाइन बुकिंग उपलब्ध नहीं':'No online bookings'}</p>}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Doctors Directory */}
      <section id="doctors" className="border-y border-slate-200/70 bg-white py-16 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">{hi?'हमारे विशेषज्ञ':'Our specialists'}</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t.secDoctors}</h2>
          <div className="facets"><input type="search" aria-label={hi?'डॉक्टर खोजें':'Find a specialist'} className="input" placeholder={hi?'नाम या विशेषज्ञता':'Search by name or specialty'} value={filter} onChange={e=>search(e.target.value)}/><button className="btn-secondary" aria-pressed={available} onClick={()=>only(!available)}>{hi?'केवल उपलब्ध':'Available only'}</button><span role="status">{roster.length} {hi?'परिणाम':roster.length===1?'result':'results'}</span></div>
          {!roster.length&&<p className="empty">{hi?'कोई डॉक्टर नहीं मिला':'No specialists to show. Check your filters or contact reception.'}</p>}
          <div className="care-grid mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {roster.map((doc) => (
              <div key={doc.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
                    <b aria-hidden="true">{doc.employee.user.fullName.replace(/^Dr[. ]+/, '').split(' ').slice(0,2).map(v=>v[0]).join('')}</b>
                  </div>
                  <span className={`badge ${doc.isAvailable ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-50 text-amber-700'}`}>
                    {doc.onBreak?(hi?'विराम':'On break'):doc.isAvailable?(hi?'उपलब्ध':'Available'):(hi?'अनुपलब्ध':'Unavailable')}
                  </span>
                </div>
                <h3 className="mt-4 font-semibold text-slate-900 dark:text-white">
                  {doc.employee.user.fullName}</h3>
                {doc.synthetic&&<span className="chip">{hi?'डेमो प्रोफ़ाइल':'Synthetic demo profile'}</span>}
                {doc.employee.qualification&&<p>{doc.employee.qualification}</p>}
                <div className="text-xs font-medium text-brand-600">
                  {lang === 'hi' ? doc.specializationHi : doc.specialization}
                </div>
                <p className="mt-2 line-clamp-2 text-xs text-slate-500">{doc.bio}</p>
                <div className="mt-auto pt-4 flex items-center justify-between border-t border-slate-100 text-xs dark:border-slate-800">
                  <span className="text-slate-500">{doc.experienceYears>0?doc.experienceYears+(hi?' वर्ष अनुभव':' years experience'):doc.roomNumber||''}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{formatINR(doc.consultationFee)}</span>
                </div>
                {doc.isAvailable&&!doc.onBreak&&<Link href={`/book?doctorId=${doc.id}`} className="btn-secondary mt-3 w-full py-2 text-xs">
                  {hi?'अपॉइंटमेंट बुक करें':'Book appointment'}</Link>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Health Packages */}
      <section id="packages" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">{hi?'निवारक देखभाल':'Preventive care'}</div>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t.secPackages}</h2>
        {packages.length>1&&<label className="facets">{hi?'तुलना करें':'Compare packages'}<select className="input" value={compare} onChange={e=>sort(e.target.value)}><option value="default">{hi?'सभी पैकेज':'All packages'}</option><option value="price">{hi?'सबसे कम कीमत':'Lowest price first'}</option><option value="tests">{hi?'अधिकतम जाँच':'Most tests first'}</option></select></label>}
        {!packages.length&&<p className="empty">{hi?'कोई पैकेज उपलब्ध नहीं':'No packages published yet.'}</p>}
        <div className="care-grid mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[...packages].sort((a,b)=>compare==='price'?a.priceMinor-b.priceMinor:compare==='tests'?b.testsCount-a.testsCount:0).map((p) => (
            <div key={p.id} className={`card flex flex-col p-5 ${p.isPopular ? 'ring-2 ring-brand-600/30 border-brand-500' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{p.testsCount} {hi?'जाँच शामिल':'tests included'}</span>
                {p.isPopular && <span className="badge bg-brand-50 text-brand-700">Popular</span>}
              </div>
              <h3 className="mt-3 font-bold text-slate-900 dark:text-white">{lang === 'hi' ? p.nameHi : p.name}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">{p.description}</p>
              <div className="mt-auto pt-5 flex items-baseline justify-between">
                <span className="text-xl font-bold text-slate-900 dark:text-white">{formatINR(p.priceMinor)}</span>
                <Link href={'/book?package='+encodeURIComponent(p.name)} className="text-xs font-semibold text-brand-600 hover:underline">{hi?'परामर्श':'Discuss at visit'} →</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section id="platform" className="platform-block"><div>
        <div><span className="eyebrow" style={{color:'#9defda'}}>Niramaya Care OS</span><h2>{hi?'पंजीकरण से डिस्चार्ज तक, एक साथ।':'One workspace from reception to discharge.'}</h2>{softwareActions}</div>
        <ul>{[Clock,Stethoscope,MonitorPlay,QrCode,Users,ReceiptIndianRupee,Pill,FlaskConical,ScanLine,BedDouble,ClipboardList].map((Icon,i)=><li key={i}><Icon size={19}/>{(hi?['लाइव कतार','डॉक्टर डैशबोर्ड','प्रबंधन केंद्र','क्यूआर उपस्थिति','कर्मचारी प्रबंधन','बिलिंग और वित्त','फार्मेसी','प्रयोगशाला','रेडियोलॉजी','वार्ड और बेड','रोगी पोर्टल']:['Live patient queue','Doctor dashboard','Command center','QR attendance','Staff management','Billing and finance','Pharmacy','Laboratory','Radiology','Wards and beds','Patient portal'])[i]}</li>)}</ul>
      </div></section>
      <section id="emergency" className="bg-slate-900 py-16 text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-200">
              <Ambulance className="h-3.5 w-3.5" /> Emergency assistance
            </span>
            <h2 className="mt-4 text-3xl font-bold">{hi?'आपातकालीन सहायता चाहिए?':'Need urgent ambulance assistance?'}</h2>
            <p className="mt-3 text-sm text-slate-300">
              {hi?'तुरंत सहायता के लिए स्थानीय आपातकालीन सेवाओं से संपर्क करें। अनुरोध भेजने से एम्बुलेंस की पुष्टि नहीं होती।':'For immediate assistance, contact local emergency services. Sending a request does not confirm an ambulance.'}
            </p>
            {process.env.NEXT_PUBLIC_EMERGENCY_PHONE && <a className="btn-secondary mt-4" href={'tel:'+process.env.NEXT_PUBLIC_EMERGENCY_PHONE}><Phone size={16}/>{process.env.NEXT_PUBLIC_EMERGENCY_PHONE}</a>}
          </div>
          <div className="lg:col-span-6">
            <form onSubmit={handleAmbulance} className="rounded-2xl bg-white p-6 text-slate-900 shadow-lg">
              <h3 className="text-base font-bold">{hi?'एम्बुलेंस का अनुरोध':'Request an ambulance'}</h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <input required aria-label="Caller Name" placeholder={hi?'आपका नाम':'Caller Name'} value={ambForm.callerName} onChange={(e) => setAmbForm({ ...ambForm, callerName: e.target.value })} className="input" />
                <input required aria-label="Phone Number" placeholder={hi?'फ़ोन नंबर':'Phone Number'} value={ambForm.callerPhone} onChange={(e) => setAmbForm({ ...ambForm, callerPhone: e.target.value })} className="input" />
              </div>
              <textarea required rows={2} aria-label="Pickup Address & Landmark" placeholder={hi?'पता और नज़दीकी स्थान':'Pickup Address & Landmark'} value={ambForm.pickupAddress} onChange={(e) => setAmbForm({ ...ambForm, pickupAddress: e.target.value })} className="input mt-3" />
              <div className="mt-3 flex flex-col sm:flex-row items-center gap-3">
                <select aria-label="Urgency" value={ambForm.severity} onChange={(e) => setAmbForm({ ...ambForm, severity: e.target.value })} className="input">
                  <option value="CRITICAL">Critical</option>
                  <option value="URGENT">Urgent</option>
                  <option value="STANDARD">Non-emergency transfer</option>
                </select>
                <button disabled={ambBusy} type="submit" className="btn-primary shrink-0 bg-rose-600 hover:bg-rose-700">
                  {ambBusy ? (hi?'भेज रहे हैं…':'Sending…') : (hi?'अनुरोध भेजें':'Send request')}
                </button>
              </div>
              {ambResult?.requestCode && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Request logged ({ambResult.requestCode}). Dispatch is awaiting confirmation.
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
        <h2 className="text-2xl">{lang==='hi'?'अस्पताल की सुविधाएँ':'Hospital facilities'}</h2><div className="visit-path">{['Outpatient consultations','Laboratory & imaging','Inpatient wards'].map((v,i)=><div key={v}><span className="eyebrow">0{i+1}</span><b>{lang==='hi'?['बाह्य रोगी परामर्श','प्रयोगशाला और इमेजिंग','अस्पताल के वार्ड'][i]:v}</b></div>)}</div>
        {testimonials.some(item=>item.verified===true)&&<><h2 className="text-2xl">{t.secTestimonials}</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {testimonials.filter(item=>item.verified===true).map((item) => (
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

        </>}
        <h2 className="mt-16 text-2xl font-bold text-slate-900 dark:text-white">{t.secFaq}</h2>
        <div className="mt-6 space-y-3">
          {faqs.map((f) => {
            const open = openFaq === f.id;
            return (
              <div key={f.id} className="card overflow-hidden">
                <button
                  aria-expanded={open} onClick={() => setOpenFaq(open ? null : f.id)}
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

      </main>
      <footer className="mt-auto border-t border-slate-200 bg-white py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4">
          <div className="care-footer"><div><Brand hi={hi}/><p>© {new Date().getFullYear()} Niramaya Care</p></div>
          <div><b>{hi?'रोगी सेवाएँ':'Patient care'}</b><Link href="/book">{t.navBook}</Link><Link href="/live-queue">{t.navLiveQueue}</Link><Link href="/patient">{hi?'रोगी पोर्टल':'Patient portal'}</Link><a href="#emergency">{hi?'आपातकाल':'Emergency'}</a></div>
          <div><b>{hi?'अस्पताल':'Hospitals'}</b><Link href="/register-hospital">{hi?'पंजीकरण':'Register your hospital'}</Link><Link href="/demo">{hi?'डेमो':'Interactive demo'}</Link><Link href="/queue-display">{t.tvMode}</Link></div>
          <div><b>{hi?'सहायता':'Support'}</b><Link href="/forgot-password">{hi?'पासवर्ड सहायता':'Password help'}</Link><Link href="/forgot-login">{hi?'लॉगिन सहायता':'Login help'}</Link><details><summary>{hi?'गोपनीयता और शर्तें':'Privacy and terms'}</summary><p>{hi?'डेमो में केवल काल्पनिक डेटा उपयोग करें। रिकॉर्ड के लिए अपने अस्पताल से संपर्क करें।':'Use synthetic data in evaluation workspaces. Contact your hospital about access to your records. Review the evaluation terms during hospital registration.'}</p></details></div></div>
        </div>
      </footer>
    </div>
  );
}
