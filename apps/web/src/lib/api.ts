export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
export const WS_URL = process.env.NEXT_PUBLIC_WS_URL || API_URL.replace(/\/api\/v1\/?$/, '');

export const selected=()=>typeof window==='undefined'?'legacy':window.sessionStorage?.getItem('nch_selected')||window.localStorage.getItem('nch_home')||'legacy'
export const choose=(id:string)=>window.sessionStorage.setItem('nch_selected',id)
export const home=()=>typeof window==='undefined'?'legacy':window.localStorage.getItem('nch_home')||'legacy'
export function bindHome(id:string){choose(id);window.localStorage.setItem('nch_home',id)}
let access:string|null=null;
let renewing:Promise<void>|null=null;
let timer:number|undefined;
let generation=0;
export function getAccessToken(){return access}
export function setTokens(token:string,_legacyRefresh?:string){
  if(typeof window==='undefined')return;
  access=token;
  if(typeof window.setTimeout!=='function')return;
  window.clearTimeout(timer);
  window.localStorage.removeItem('nch_access_token');
  window.localStorage.removeItem('nch_refresh_token');
  if(!renewing)window.localStorage.setItem('nch_session_present',crypto.getRandomValues(new Uint32Array(4)).join('-'));
  timer=window.setTimeout(()=>renewSession().catch(expire),13*60000);
}
export function clearTokens(){
  access=null;
  generation++;
  if(typeof window==='undefined')return;
  window.clearTimeout?.(timer);
  for(const k of ['nch_session_present','nch_access_token','nch_refresh_token'])window.localStorage.removeItem(k);
}
function expire(){
  clearTokens();
  window.location.replace('/login');
}
export async function renewSession():Promise<void>{
  if(!renewing){
    const start=generation;
    const marker=localStorage.getItem('nch_session_present');
    const renew=async()=>{
      if(marker!==localStorage.getItem('nch_session_present'))return;
      const res=await fetch(API_URL+'/auth/refresh',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','x-hospital':home()},body:'{}',cache:'no-store'});
      if(!res.ok)throw new Error('Session expired');
      const data=await res.json();
      if(generation!==start||marker!==localStorage.getItem('nch_session_present'))return;
      setTokens(data.accessToken);
      window.dispatchEvent(new Event('nch-renewed'));
    };
    renewing=(async()=>{if(navigator.locks)await navigator.locks.request('nch-renew',renew);else await renew()})().finally(()=>{renewing=null});
  }
  return renewing;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if(!access&&typeof window!=='undefined'&&window.localStorage.getItem('nch_session_present')&&!path.startsWith('/auth/')&&!path.startsWith('/public/')){
    try{await renewSession()}catch{clearTokens()}
  }
  const token = getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-hospital': /^\/auth\/(login|register|codes|accept-invitation|reset-password)$/.test(path)?selected():token?home():selected(),
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token && headers['x-hospital']===home()) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res = await fetch(`${API_URL}${path}`, {
    ...init,credentials:"include",
    headers,
    cache: 'no-store',
  });

  if(res.status===401&&token&&!path.startsWith('/auth/')){
    try{if(token===access)await renewSession()}catch{expire();throw new ApiError(401,'Sign in again.')}
    if(access){
      headers.Authorization='Bearer '+access;
      res=await fetch(API_URL+path,{...init,credentials:'include',headers,cache:'no-store'});
    }
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      msg = Array.isArray(data.message) ? data.message.join(', ') : data.message || msg;
    } catch {
      /* keep default */
    }
    throw new ApiError(res.status, msg);
  }

  return res.json() as Promise<T>;
}
