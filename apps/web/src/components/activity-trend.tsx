import { ComposedChart, Line, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

export default function ActivityTrend({history,measure}:{history:{date:string;todayRevenueMinor:number;totalBooked:number}[];measure:'todayRevenueMinor'|'totalBooked'}) {
  const key=measure;
  return <ResponsiveContainer width="100%" height={160}><ComposedChart data={history.map(d=>({day:d.date.slice(5),value:d[key]/(key==='totalBooked'?1:100)}))}><XAxis dataKey="day"/><YAxis/><Tooltip/>{key==="totalBooked"?<Bar dataKey="value" fill="var(--accent)" radius={[5,5,0,0]}/>:<Line dataKey="value" stroke="var(--accent)" strokeWidth={3}/>}</ComposedChart></ResponsiveContainer>;
}
