import { BadRequestException, HttpException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { z } from 'zod';
import { PrismaService } from '../../database/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { DeliveryService } from './delivery.service';

export const phone=z.string().trim().regex(/^(?:[0-9]{10}|\+[1-9]\d{7,14})$/,'Use a 10-digit phone or international number with +.');
export const email=z.string().trim().email().max(254).toLowerCase();
export const contact=z.union([email,phone]);
export const password=z.string().min(12).refine(s=>Buffer.byteLength(s)<=72&&/[a-z]/.test(s)&&/[A-Z]/.test(s)&&/\d/.test(s),'Use 12 or more characters with uppercase, lowercase and a number, up to 72 bytes.');
export const code=z.string().regex(/^\d{8}$/,'Enter the eight-digit code.');
export const parse=<T>(schema:z.ZodType<T>,body:unknown)=>{
  const result=schema.safeParse(body);
  if(!result.success)throw new BadRequestException(result.error.issues[0].path.join('.')+' '+result.error.issues[0].message);
  return result.data;
};
export const audit=(tx:Prisma.TransactionClient,action:string,entityId:string,actorId?:string)=>
  tx.auditLog.create({data:{actorId,action,entityType:'Account',entityId}});

export async function revoke(tx:Prisma.TransactionClient,userId:string){
  await tx.user.update({where:{id:userId},data:{authVersion:{increment:1}}});
  await tx.refreshToken.updateMany({where:{userId,revokedAt:null},data:{revokedAt:new Date()}});
}

import {current} from '../../database/workspaces';
type Purpose='REGISTER'|'RESET'|'HOSPITAL'|'LOGIN_ID';
@Injectable()
export class SecurityService {
  constructor(private db:PrismaService,private delivery:DeliveryService,private gateway:RealtimeGateway){}
  endSession(family:string){this.gateway.revokeSession(family)}
  private digest(key:string,value:string){
    const secret=process.env.AUTH_CODE_SECRET||process.env.JWT_ACCESS_SECRET;
    if(!secret||secret.length<32)throw new ServiceUnavailableException('Account verification is unavailable.');
    return createHmac('sha256',secret).update(key+'|'+value).digest('hex');
  }
  async request(identifier:string,purpose:Purpose){
    if(!this.delivery.available(identifier))throw new ServiceUnavailableException('Delivery unavailable for this channel. Contact hospital support.');
    const key=purpose+':'+identifier;
    const value=String(randomInt(10000000,100000000));
    const digest=this.digest(key,value);
    const target=await this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21061)`;
      const prev=await tx.authChallenge.findUnique({where:{key}});
      if(prev && Date.now()-prev.sentAt.getTime()<60000)throw new HttpException('Wait one minute before requesting another code.',429);
      const user=await tx.user.findFirst({where:{OR:[{email:identifier},{phone:identifier}]}});
      const eligible=purpose==='HOSPITAL'||(purpose==='REGISTER'?!user:!!user?.isActive&&(!user.verifiedContact||user.verifiedContact===identifier));
      const data={digest,usedAt:eligible?null:new Date(),attempts:0,sentAt:new Date(),expiresAt:new Date(Date.now()+600000),
        userId:purpose==='HOSPITAL'?null:user?.id??null,version:purpose==='HOSPITAL'?null:user?.authVersion??null};
      await tx.authChallenge.upsert({where:{key},create:{key,...data},update:data});
      if(purpose!=='HOSPITAL')await audit(tx,purpose+'_REQUESTED',user?.id||'anonymous');
      return eligible?(purpose==='LOGIN_ID'?'Your sign-in ID for '+current().name+' is '+(user?.email||identifier)+'. You can also sign in with your registered phone.':'Niramaya Care '+(purpose==='RESET'?'password reset':purpose==='HOSPITAL'?'hospital registration':'registration')+' code: '+value+'. Expires in 10 minutes. Do not share it.'):null;
    });
    // Identical acknowledgement for unknown, ineligible and registered contacts.
    if(target) void this.delivery.send(identifier,target)
      .catch(async()=>{
        await this.db.authChallenge.updateMany({where:{key,digest},data:{usedAt:new Date()}});
        await audit(this.db,'CODE_DELIVERY_FAILED','provider');
      }).catch(()=>undefined);
    if(purpose==='LOGIN_ID')return {message:'If eligible, your sign-in details will be sent to the verified contact. Delivery is not confirmed.'};
    return {message:'If eligible, use the code from your email or phone. Delivery is not confirmed. If nothing arrives, retry after one minute or contact support.'};
  }

  async consume(identifier:string,purpose:Purpose,value:string){
    const key=purpose+':'+identifier;
    const result=await this.db.$transaction(async tx=>{
      const attempt=await tx.authChallenge.updateMany({where:{key,usedAt:null,attempts:{lt:5},expiresAt:{gt:new Date()}},data:{attempts:{increment:1}}});
      if(!attempt.count)return null;
      const record=await tx.authChallenge.findUniqueOrThrow({where:{key}});
      if(!timingSafeEqual(Buffer.from(record.digest),Buffer.from(this.digest(key,value))))return null;
      return tx.authChallenge.update({where:{key},data:{usedAt:new Date()}});
    });
    if(!result)throw new BadRequestException('Invalid or expired code. Request another code.');
    return result;
  }
  async reset(identifier:string,value:string,next:string){
    const record=await this.consume(identifier,'RESET',value);
    if(!record.userId||record.version===null)throw new BadRequestException('Invalid code.');
    return this.replace(record.userId,record.version,next,'PASSWORD_RESET');
  }
  async change(id:string,current:string,next:string){
    const user=await this.db.user.findUniqueOrThrow({where:{id}});
    if(!await bcrypt.compare(current,user.passwordHash))throw new BadRequestException('Current password is incorrect.');
    if(current===next)throw new BadRequestException('Choose a different password.');
    return this.replace(id,user.authVersion,next,'PASSWORD_CHANGED');
  }
  private async replace(id:string,version:number,next:string,action:string){
    const passwordHash=await bcrypt.hash(next,12);
    await this.db.$transaction(async tx=>{
      const result=await tx.user.updateMany({where:{id,isActive:true,authVersion:version},data:{passwordHash}});
      if(!result.count)throw new UnauthorizedException('Account changed. Start again.');
      await revoke(tx,id);
      await audit(tx,action,id,id);
    });
    this.gateway.revokeUser(id);
    return {ok:true};
  }
}
