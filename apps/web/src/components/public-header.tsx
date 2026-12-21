'use client';

import { Brand } from './brand';
import React, { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  PhoneCall,
  Globe,
  Moon,
  Sun,
  Menu,
  X,
  LogIn,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { DICT } from '@/lib/i18n';

export function PublicHeader() {
  const { lang, setLang, dark, toggleDark, user } = useAuth();
  const t = DICT[lang];
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="public-bar sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Brand hi={lang==='hi'}/>

        <nav className="hidden items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300 xl:flex">
          <Link href="/#departments" className="hover:text-brand-600">{t.navDepartments}</Link>
          <Link href="/#doctors" className="hover:text-brand-600">{t.navDoctors}</Link>
          <Link href="/#packages" className="hover:text-brand-600">{t.navPackages}</Link>
          <Link href="/live-queue" className="flex items-center gap-1.5 text-brand-700 hover:text-brand-800 dark:text-brand-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            {t.navLiveQueue}
          </Link>
          <Link href="/queue-display" className="hover:text-brand-600">{t.tvMode}</Link>
        </nav>

        <div className="hidden items-center gap-2 xl:flex">
          <button
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="btn-secondary px-2.5 py-2 text-xs"
            aria-label="Toggle language"
          >
            <Globe className="h-3.5 w-3.5" />
            {lang === 'en' ? 'हिंदी' : 'EN'}
          </button>
          <button
            onClick={toggleDark}
            className="btn-secondary p-2"
            aria-label="Toggle dark mode"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link href="/#emergency" className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300">
            <PhoneCall className="h-3.5 w-3.5" />
            {lang==='hi'?'आपातकाल':'Emergency'}
          </Link>
          {user ? (
            <Link href={user.role === 'PATIENT' ? '/patient' : '/dashboard'} className="btn-primary py-2 text-xs">
              Dashboard
            </Link>
          ) : (
            <Link href="/login" className="btn-primary py-2 text-xs">
              <LogIn className="h-3.5 w-3.5" />
              {t.navLogin}
            </Link>
          )}
        </div>

        <button
          className="rounded-lg p-2 text-slate-600 xl:hidden dark:text-slate-300"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle navigation menu" aria-expanded={menuOpen}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-950 xl:hidden">
          <div className="flex flex-col gap-3 text-sm font-medium">
            <Link href="/#departments" onClick={() => setMenuOpen(false)}>{t.navDepartments}</Link>
            <Link href="/#doctors" onClick={() => setMenuOpen(false)}>{t.navDoctors}</Link>
            <Link href="/#packages" onClick={() => setMenuOpen(false)}>{t.navPackages}</Link>
            <Link href="/live-queue" onClick={() => setMenuOpen(false)} className="text-brand-600">{t.navLiveQueue}</Link>
            <Link href="/book" onClick={() => setMenuOpen(false)}>{t.navBook}</Link>
            <Link href="/queue-display" onClick={()=>setMenuOpen(false)}>{t.tvMode}</Link>
            <Link href="/#emergency" className="text-rose-700 dark:text-rose-300" onClick={()=>setMenuOpen(false)}>{lang==='hi'?'आपातकाल':'Emergency'}</Link>
            <Link href={user?(user.role==='PATIENT'?'/patient':'/dashboard'):'/login'} onClick={() => setMenuOpen(false)}>{user?'Dashboard':t.navLogin}</Link>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} className="btn-secondary text-xs">
                <Globe className="h-3.5 w-3.5" /> {lang === 'en' ? 'हिंदी' : 'English'}
              </button>
              <button aria-label="Change appearance" onClick={toggleDark} className="btn-secondary text-xs">
                {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
