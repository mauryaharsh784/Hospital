import { Injectable, ServiceUnavailableException } from '@nestjs/common';

@Injectable()
export class DeliveryService {
  private readonly env = process.env;
  // QA receives provider requests on loopback only, never via the application API.
  private get fixture(){
    return this.env.NODE_ENV === 'test' && this.env.NCH_E2E === '1' &&
      /@127\.0\.0\.1:55436\/test[a-f0-9]{32}$/.test(this.env.DATABASE_URL||'');
  }

  available(to:string){
    const e=this.env;
    return this.fixture || Boolean(to.includes('@') ? e.RESEND_API_KEY && e.AUTH_FROM_EMAIL :
      e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_FROM);
  }

  async send(to:string,text:string){
    if(!this.available(to)) throw new ServiceUnavailableException('Delivery is unavailable. Contact hospital support.');
    const e=this.env;
    const post=async(url:string,headers:Record<string,string>,body:string)=>{
      const res=await fetch(url,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(6000)});
      if(!res.ok)throw new ServiceUnavailableException('Provider did not accept the message.');
    };
    if(this.fixture)return post('http://127.0.0.1:4411/delivery',{'Content-Type':'application/json'},JSON.stringify({to,text}));
    if(to.includes('@'))return post('https://api.resend.com/emails',{
      Authorization:'Bearer '+e.RESEND_API_KEY,'Content-Type':'application/json'
    },JSON.stringify({from:e.AUTH_FROM_EMAIL,to:[to],subject:'Niramaya Care account access',text}));
    const identity=Buffer.from(e.TWILIO_ACCOUNT_SID+':'+e.TWILIO_AUTH_TOKEN).toString('base64');
    const phone=to.startsWith('+')?to:'+91'+to;
    return post('https://api.twilio.com/2010-04-01/Accounts/'+e.TWILIO_ACCOUNT_SID+'/Messages.json',{
      Authorization:'Basic '+identity,'Content-Type':'application/x-www-form-urlencoded'
    },new URLSearchParams({To:phone,From:e.TWILIO_FROM!,Body:text}).toString());
  }
}
