'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RoleName } from '@niramaya/shared';
import { bindHome,apiFetch, renewSession, getAccessToken, setTokens, clearTokens } from './api';
import { disconnectRealtimeSocket } from './socket';
import { Lang } from './i18n';

export interface SessionUser {
  hospital?:{id:string;name:string;expires:string|null}; onboarding?:boolean;
  id: string;
  fullName: string;
  email: string | null;
  phone: string;
  role: RoleName;
  permissions: string[];
  employeeId?: string | null;
  employeeCode?: string | null;
  doctorId?: string | null;
  departmentName?: string | null;
  patientId?: string | null;
  patientMrn?: string | null;
  qrRefToken?: string | null;
}

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  lang: Lang;
  setLang: (l: Lang) => void;
  dark: boolean;
  toggleDark: () => void;
  activeWorkspace: 'clinical' | 'management';
  setActiveWorkspace: (w: 'clinical' | 'management') => void;
  login: (identifier: string, password: string, remember?:boolean) => Promise<SessionUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const cache = useQueryClient();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLangState] = useState<Lang>('en');
  const [dark, setDark] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState<'clinical' | 'management'>('clinical');

  useEffect(() => {
    const savedLang = window.localStorage.getItem('nch_lang') as Lang | null;
    if (savedLang === 'en' || savedLang === 'hi') setLangState(savedLang);
    const savedDark = window.localStorage.getItem('nch_dark') === '1';
    setDark(savedDark);
    document.documentElement.classList.toggle('dark', savedDark);
  }, []);

  useEffect(()=>{document.documentElement.lang=lang},[lang]);
  const setLang = (l: Lang) => {
    setLangState(l);
    window.localStorage.setItem('nch_lang', l);
  };

  const toggleDark = () => {
    setDark((prev) => {
      const next = !prev;
      window.localStorage.setItem('nch_dark', next ? '1' : '0');
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  };

  // Synthetic tours accept predefined choices only. Disable free-text and uploads on clinical screens.
  useEffect(()=>{
    if(!user?.hospital?.expires)return;
    const protect=()=>{
      if(!/^\/(dashboard|patient|book|account)(\/|$)/.test(location.pathname))return;
      document.querySelectorAll<HTMLInputElement>('textarea,input:not([type=checkbox],[type=radio],[type=date],[type=time],[type=button],[type=submit])').forEach(el=>{
        el.disabled=true;el.title='Free text and uploads are disabled during the synthetic tour.'
      })
    }
    const observer=new MutationObserver(protect);
    observer.observe(document.body,{childList:true,subtree:true});protect()
    return ()=>observer.disconnect()
  },[user?.hospital?.expires])
  const refreshUser = useCallback(async () => {
    if(!getAccessToken()&&window.localStorage.getItem('nch_session_present')){
      try{await renewSession()}catch{clearTokens()}
    }
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<SessionUser>('/auth/me');
      setUser(me);
      setActiveWorkspace(['ACCOUNTANT','HR_MANAGER','INVENTORY_MANAGER'].includes(me.role)?'management':'clinical');
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(()=>{
    const sync=(e:StorageEvent)=>{
      if(e.key==='nch_session_present'){
        disconnectRealtimeSocket();cache.clear();setUser(null);
        if(!e.newValue)clearTokens();
        else window.location.replace('/');
      }
    };
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[cache]);
  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (identifier: string, password: string, remember?:boolean): Promise<SessionUser> => {
    const res = await apiFetch<{ accessToken: string; user: SessionUser }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify({ identifier, password,browser:true,remember:!!remember }) },
    );
    cache.clear();
    setActiveWorkspace(['ACCOUNTANT', 'HR_MANAGER', 'INVENTORY_MANAGER'].includes(res.user.role) ? 'management' : 'clinical');
    bindHome(res.user.hospital?.id||'legacy');
    setTokens(res.accessToken);
    setUser(res.user);
    disconnectRealtimeSocket();
    return res.user;
  };

  const logout = async () => {
    const refreshToken = window.localStorage.getItem('nch_refresh_token');
    try {
      await apiFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      /* ignore network failure on logout */
    }
    cache.clear();
    clearTokens();
    disconnectRealtimeSocket();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        lang,
        setLang,
        dark,
        toggleDark,
        activeWorkspace,
        setActiveWorkspace,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
