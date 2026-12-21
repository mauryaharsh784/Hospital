import { DeliveryService } from './delivery.service';
import { password } from './security.service';

describe('Account delivery and password policy', () => {
  const before=process.env;
  beforeEach(()=>{
    process.env={NODE_ENV:'test'};
    jest.spyOn(global,'fetch').mockResolvedValue(new Response('{}',{status:202}));
  });
  afterEach(()=>{process.env=before;jest.restoreAllMocks()});

  it('does not report delivery or contact a network without configuration',async()=>{
    const provider=new DeliveryService();
    await expect(provider.send('qa@example.org','test')).rejects.toThrow('unavailable');
    await expect(provider.send('9000000000','test')).rejects.toThrow('unavailable');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('uses the configured sender and handles rejected email requests',async()=>{
    Object.assign(process.env,{RESEND_API_KEY:'test-key',AUTH_FROM_EMAIL:'hospital@example.org'});
    const provider=new DeliveryService();
    await provider.send('qa@example.org','test');
    const [url,options]=jest.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(String(options?.body))).toMatchObject({from:'hospital@example.org',to:['qa@example.org'],text:'test'});
    jest.mocked(fetch).mockResolvedValueOnce(new Response('{}',{status:403}));
    await expect(provider.send('qa@example.org','test')).rejects.toThrow('did not accept');
  });
  it('formats local and international numbers for the SMS provider',async()=>{
    Object.assign(process.env,{TWILIO_ACCOUNT_SID:'test-account',TWILIO_AUTH_TOKEN:'test-token',TWILIO_FROM:'+15550000000'});
    const provider=new DeliveryService();
    for(const to of ['9000000000','+441111111111']){
      await provider.send(to,'test');
      const [url,init]=jest.mocked(fetch).mock.calls.at(-1)!;
      expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/test-account/Messages.json');
      expect(new URLSearchParams(String(init?.body)).get('To')).toBe(to.startsWith('+')?to:'+91'+to);
    }
  });
  it('rejects short, single-case and bcrypt-truncated password inputs',()=>{
    for(const value of ['Short12','lowercase12345','UPPERCASE12345','A1a'+'क'.repeat(24)]){
      expect(password.safeParse(value).success).toBe(false);
    }
    expect(password.safeParse('GoodExample123').success).toBe(true);
  });
});
