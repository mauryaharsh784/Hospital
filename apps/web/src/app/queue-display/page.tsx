'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Wifi, WifiOff } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getRealtimeSocket, isNewEvent } from '@/lib/socket';

interface TvItem {
  tokenCode: string;
  doctorName: string;
  departmentName: string;
  roomNumber?: string;
  status: string;
  priority: string;
}

/**
 * Waiting-Room TV Display Mode
 * Strictly privacy-safe: displays token numbers, doctor, department & room ONLY.
 */
export default function QueueDisplayTvPage() {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [clock, setClock] = useState('');

  const { data } = useQuery<{ items: TvItem[] }>({
    queryKey: ['tv-queue'],
    queryFn: () => apiFetch('/public/queue'),
    refetchInterval: 15000,
  });

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const socket = getRealtimeSocket(true);
    const refresh = (e: { eventId?: string }) => {
      if (isNewEvent(e?.eventId)) qc.invalidateQueries({ queryKey: ['tv-queue'] });
    };
    const online = () => {setConnected(true); refresh({});};
    const offline = () => setConnected(false);
    socket.on('connect',online);socket.on('disconnect',offline);socket.on('appointment.cancelled',refresh);
    socket.on('queue.token_generated', refresh);
    socket.on('queue.token_updated', refresh);
    setConnected(socket.connected);
    return () => {
      socket.off('connect',online);socket.off('disconnect',offline);socket.off('appointment.cancelled',refresh);
      socket.off('queue.token_generated', refresh);
      socket.off('queue.token_updated', refresh);
    };
  }, [qc]);

  const nowServing = (data?.items || []).filter((i) => i.status === 'IN_CONSULTATION' || i.status === 'CALLED');
  const waiting = (data?.items || []).filter((i) => i.status === 'WAITING');

  return (
    <div className="tv min-h-screen text-white p-4 sm:p-10 flex flex-col">
      <header className="flex flex-wrap gap-4 items-center justify-between border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-600">
            <Activity className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Niramaya Care · Outpatients</h1>
            <p className="text-xs text-slate-400">Watch for your token and room number</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${connected ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {connected ? 'LIVE' : 'OFFLINE'}
          </span>
          <div className="font-mono text-2xl font-bold text-brand-400">{clock}</div>
        </div>
      </header>

      <div className="mt-8 grid flex-1 gap-8 lg:grid-cols-12">
        <section className="lg:col-span-7">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-emerald-400">Now Serving</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {nowServing.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-slate-800 bg-slate-900 p-12 text-center text-slate-400">
                Waiting for next call…
              </div>
            ) : (
              nowServing.map((item) => (
                <div key={item.tokenCode} className="rounded-3xl border-2 border-emerald-500/60 bg-emerald-950/30 p-7">
                  <div className="text-5xl font-black tracking-tight text-white">{item.tokenCode}</div>
                  <div className="mt-3 text-lg font-semibold text-emerald-300">{item.roomNumber || 'OPD Cabin'}</div>
                  <div className="text-sm text-slate-300">{item.doctorName}</div>
                  <div className="text-xs text-slate-400">{item.departmentName}</div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-5">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-sky-400">Up Next</h2>
          <div className="mt-4 space-y-3">
            {!waiting.length&&<p className="py-6">No tokens waiting.</p>}{waiting.map((item) => (
              <div key={item.tokenCode} className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 px-6 py-4">
                <div>
                  <div className="text-2xl font-bold">{item.tokenCode}</div>
                  <div className="text-xs text-slate-400">{item.departmentName} · {item.roomNumber || 'OPD'}</div>
                </div>
                {item.priority === 'EMERGENCY' ? (
                  <span className="rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-300">PRIORITY</span>
                ) : (
                  <span className="text-xs font-medium text-slate-400">WAITING</span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
