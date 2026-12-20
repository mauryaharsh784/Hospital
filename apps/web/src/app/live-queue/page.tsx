'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Wifi, WifiOff, Clock, AlertTriangle, RefreshCw } from 'lucide-react';
import { PublicHeader } from '@/components/public-header';
import { apiFetch } from '@/lib/api';
import { getRealtimeSocket, isNewEvent } from '@/lib/socket';
import { useAuth } from '@/lib/auth-context';
import { DICT } from '@/lib/i18n';

interface QueueItem {
  tokenCode: string;
  doctorName: string;
  departmentName: string;
  departmentNameHi: string;
  roomNumber?: string;
  status: string;
  priority: string;
  estimatedWaitMinutes: number | null;
  doctorOnBreak: boolean;
}

interface TrackedToken {
  tokenCode: string;
  status: string;
  priority: string;
  doctorName: string;
  departmentName: string;
  roomNumber?: string;
  currentToken: string | null;
  tokensAhead: number;
  estimatedWaitMinutes: number;
  doctorOnBreak: boolean;
}

export default function LiveQueuePage() {
  const { lang } = useAuth();
  const t = DICT[lang];
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [searchCode, setSearchCode] = useState('');
  const [tracked, setTracked] = useState<TrackedToken | null>(null);
  const [trackErr, setTrackErr] = useState<string | null>(null);

  const { data, isError, refetch } = useQuery<{ date: string; updatedAt: string; disclaimer: string; items: QueueItem[] }>({
    queryKey: ['public-queue'],
    queryFn: () => apiFetch('/public/queue'),
    refetchInterval: 20000,
  });

  useEffect(() => {
    const socket = getRealtimeSocket(true);
    const onConnect = () => {
      setConnected(true);
      qc.invalidateQueries({ queryKey: ['public-queue'] });
    };
    const onDisconnect = () => setConnected(false);
    const onQueueUpdate = (env: { eventId?: string }) => {
      if (!isNewEvent(env?.eventId)) return;
      qc.invalidateQueries({ queryKey: ['public-queue'] });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('queue.token_generated', onQueueUpdate);
    socket.on('queue.token_updated', onQueueUpdate);
    socket.on('appointment.cancelled', onQueueUpdate);
    setConnected(socket.connected);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('queue.token_generated', onQueueUpdate);
      socket.off('queue.token_updated', onQueueUpdate);
      socket.off('appointment.cancelled', onQueueUpdate);
    };
  }, [qc]);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackErr(null);
    setTracked(null);
    try {
      const res = await apiFetch<TrackedToken>(`/public/queue/track/${encodeURIComponent(searchCode.trim())}`);
      setTracked(res);
    } catch (err) {
      setTrackErr((err as Error).message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Live OPD Token Tracker</h1>
            <p className="mt-1 text-sm text-slate-500">Privacy-protected: token numbers only, never patient names or diagnoses.</p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`badge ${connected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
              {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {connected ? 'Live' : 'Reconnecting'}
            </span>
            <button onClick={() => refetch()} className="btn-secondary py-1.5 text-xs">
              <RefreshCw className="h-3.5 w-3.5" /> Sync
            </button>
          </div>
        </div>

        {/* Lookup by Token Code */}
        <form onSubmit={handleTrack} className="card mt-6 flex flex-col gap-3 p-5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value)}
              placeholder="Enter your token code (e.g., CAR-002)"
              className="input pl-10 uppercase"
            />
          </div>
          <button type="submit" className="btn-primary">Track My Token</button>
        </form>

        {trackErr && (
          <div className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{trackErr}</div>
        )}

        {tracked && (
          <div className="card mt-4 border-brand-300 bg-brand-50/40 p-6 dark:border-brand-800 dark:bg-brand-950/30">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-300">Your Token</div>
                <div className="mt-1 text-4xl font-extrabold text-slate-900 dark:text-white">{tracked.tokenCode}</div>
                <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{tracked.doctorName} · {tracked.departmentName} ({tracked.roomNumber || 'OPD'})</div>
              </div>
              <div className="grid grid-cols-3 gap-6 text-center">
                <div>
                  <div className="text-xs text-slate-500">Now Serving</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-white">{tracked.currentToken || '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Tokens Ahead</div>
                  <div className="text-xl font-bold text-brand-700 dark:text-brand-300">{tracked.tokensAhead}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Est. Wait*</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-white">{tracked.estimatedWaitMinutes}m</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active Board */}
        <div className="mt-6 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {t.estimateNote}
        </div>

        {isError ? (
          <div className="card mt-6 p-10 text-center text-sm text-slate-500">
            Live queue API is currently unreachable. Reconnecting automatically...
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.items || []).map((item) => (
              <div key={item.tokenCode} className="card p-5">
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                    {item.tokenCode}
                  </span>
                  <span
                    className={`badge ${
                      item.status === 'IN_CONSULTATION'
                        ? 'bg-emerald-100 text-emerald-800'
                        : item.status === 'CALLED'
                        ? 'bg-sky-100 text-sky-800'
                        : item.priority === 'EMERGENCY'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.priority === 'EMERGENCY' ? 'PRIORITY · ' : ''}
                    {item.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">{item.doctorName}</div>
                <div className="text-xs text-slate-500">{lang === 'hi' ? item.departmentNameHi : item.departmentName} · {item.roomNumber || 'OPD'}</div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800">
                  <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Est: {item.estimatedWaitMinutes ?? '—'} min</span>
                  {item.doctorOnBreak && <span className="font-semibold text-amber-600">Doctor on break</span>}
                </div>
              </div>
            ))}
            {data?.items?.length === 0 && (
              <div className="card col-span-full p-10 text-center text-sm text-slate-500">
                No active tokens in queue right now.
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
