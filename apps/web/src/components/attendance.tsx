'use client';

import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

export function Attendance({ station }: { station: boolean }) {
  const [display, setDisplay] = useState(false);
  const [action, setAction] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const cache = useQueryClient();
  const code = useQuery({
    queryKey: ['station-code'],
    queryFn: () => apiFetch<{qrToken:string;exp:number}>('/hr/attendance/challenge', {
      method:'POST', body:JSON.stringify({stationId:'MAIN-RECEPTION-STATION'})
    }),
    enabled: station && display, gcTime:0, staleTime:0,
    refetchInterval: q => Math.max(1000,(q.state.data?.exp ?? Date.now()+5000)-Date.now()-3000)
  });

  useEffect(() => {
    if (!action) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    let timer: number;
    const stop = () => {
      cancelled = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(t => t.stop());
    };
    const hide = () => { if (document.hidden) { stop(); setAction(''); } };
    document.addEventListener('visibilitychange',hide);
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Error();
        stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
        if (cancelled || !video.current) return stop();
        const player = video.current;
        player.srcObject = stream;
        await player.play();
        const decode = (await import('jsqr')).default;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d',{willReadFrequently:true})!;
        function scan() {
          if (cancelled) return;
          if (player.readyState >= 2 && player.videoWidth) {
            const scale = Math.min(1,900/Math.max(player.videoWidth,player.videoHeight));
            canvas.width = player.videoWidth*scale;
            canvas.height = player.videoHeight*scale;
            ctx.drawImage(player,0,0,canvas.width,canvas.height);
            const frame = ctx.getImageData(0,0,canvas.width,canvas.height);
            const result = decode(frame.data,frame.width,frame.height);
            if (result) {
              try {
                const challenge = JSON.parse(result.data);
                if (!challenge || typeof challenge.stationId !== 'string' || typeof challenge.nonce !== 'string' ||
                    !Number.isSafeInteger(challenge.exp) || typeof challenge.sig !== 'string') throw Error();
                stop();
                setAction('');
                setSending(true);
                setMessage('Verifying attendance…');
                const {stationId,nonce,exp,sig} = challenge;
                apiFetch('/hr/attendance/punch',{method:'POST',body:JSON.stringify({challenge:{stationId,nonce,exp,sig},action})})
                  .then(() => {
                    setMessage(action === 'CHECK_IN' ? 'Checked in successfully.' : 'Checked out successfully.');
                    cache.invalidateQueries({queryKey:['attendance']});
                  }).catch(e => setMessage(e.message)).finally(() => setSending(false));
                return;
              } catch { setMessage('Use a valid attendance code from the station.'); }
            }
          }
          timer = window.setTimeout(scan,200);
        }
        scan();
      } catch {
        if (!cancelled) {
          setMessage('Camera unavailable. Allow camera access on HTTPS or localhost, or contact HR for a correction.');
          setAction('');
        }
        stop();
      }
    }
    start();
    return () => { stop(); document.removeEventListener('visibilitychange',hide); };
  },[action,cache]);

  return <section className="card space-y-4 p-5 lg:col-span-5">
    <h2 className="text-lg font-semibold">Shift attendance</h2>
    <p className="text-sm">Choose your action, then point the camera at the reception code. Video stays on this device.</p>
    {action ? <>
      <video ref={video} muted playsInline aria-label="Attendance camera" className="w-full rounded-xl bg-slate-950"/>
      <button className="btn-secondary" onClick={()=>setAction('')}>Stop camera</button>
    </> : !display && <div className="flex flex-wrap gap-2">
      {['CHECK_IN','CHECK_OUT'].map(a=><button key={a} disabled={sending} className="btn-primary"
        onClick={()=>{setMessage('');setAction(a)}}>{a==='CHECK_IN'?'Scan to check in':'Scan to check out'}</button>)}
    </div>}
    <p role="status" className="text-sm font-medium">{message}</p>
    {station && !action && <button className="btn-secondary" onClick={()=>setDisplay(!display)}>
      {display?'Close station':'Display rotating station code'}</button>}
    {display && (code.data && code.data.exp>Date.now() ? <div className="text-center">
      <QRCodeSVG value={code.data.qrToken} size={360} marginSize={4} className="mx-auto h-auto max-w-full" title="Reception attendance code"/>
      <p className="text-sm">Single use · Expires {new Date(code.data.exp).toLocaleTimeString()}</p>
    </div> : <p role="status">{code.error?'Station unavailable. Retrying…':'Refreshing station…'}</p>)}
  </section>;
}
