import Link from 'next/link'
import { CalendarCheck, ClipboardList, Users, MonitorPlay } from 'lucide-react'
export function HospitalLinks(){
  return <div className="entry-actions"><Link href="/register-hospital" className="btn-primary">Register your hospital</Link><Link href="/demo" className="btn-secondary"><MonitorPlay size={17}/>Try interactive demo</Link></div>
}
export function AccessSide({kind='access'}:{kind?:'demo'|'register'|'access'}){
  const demo=kind==='demo',owner=kind==='register'
  return <aside className="access-side">
    <span className="eyebrow">Niramaya Care · Hospital OS</span>
    <h2>{demo?'Your first minute in the hospital':owner?'Start with a private hospital workspace.':'Your care team, in one place.'}</h2>
    <figure><img src="/care-640.webp" alt="" width={640} height={427}/><figcaption>AI-generated illustration</figcaption></figure>
    <ul>
      <li><CalendarCheck size={19}/>{demo?'Choose Chief doctor to open the live queue.':owner?'Verify the owner’s email address.':'Book a visit and follow your token.'}</li>
      <li><ClipboardList size={19}/>{demo?'Call a waiting patient or check in a visit.':owner?'Add services, hours and departments.':'Find your prescriptions and reports.'}</li>
      <li><Users size={19}/>{demo?'Switch to Management to explore finances.':owner?'Invite doctors and staff for approval.':'Staff can use an invitation from the owner.'}</li>
    </ul>
    {kind==='access'?<HospitalLinks/>:<Link className="btn-secondary" href={demo?'/register-hospital':'/demo'}>{demo?'Register your hospital':'Try interactive demo'}</Link>}
  </aside>
}
