import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { randomBytes, timingSafeEqual } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ROLE_PERMISSION_DEFAULTS } from '@niramaya/shared';
import { PrismaService } from '../../database/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { sha256Hex } from '../../common/utils/crypto.util';
import { audit, email, parse, password, phone, revoke } from './security.service';
import { DeliveryService } from './delivery.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';

import {current} from '../../database/workspaces';
const owner='CHIEF_DOCTOR_OWNER';
const name=z.string().trim().min(2).max(100);
const staffRole=z.nativeEnum(RoleCode).refine(r=>r!==owner&&r!=='PATIENT','Select a staff role.');
const profile=z.object({fullName:name,phone,email});
const invite=profile.extend({departmentId:z.string().min(1),role:staffRole}).strict();
const details=z.object({qualification:name,specialization:z.string().trim().max(100).optional(),registrationNumber:z.string().trim().max(80).optional()});
const proofRoles=['DOCTOR','RADIOLOGIST','NURSE','PHARMACIST','LAB_TECHNICIAN'];
const select={id:true,email:true,fullName:true,phone:true,departmentId:true,role:true,status:true,expiresAt:true,qualification:true,specialization:true,registrationNumber:true,sentAt:true};
const roleInclude={permissions:{include:{permission:true}}};
const code=()=> 'EMP-'+randomBytes(6).toString('hex').toUpperCase();
const invalid=()=>new BadRequestException('Invalid or expired invitation. Ask the owner for a new invitation.');

@Injectable()
export class StaffService{
  constructor(private db:PrismaService,private delivery:DeliveryService,private gateway:RealtimeGateway){}
  private check(actor:AuthenticatedUser){
    if(actor.role!==owner)throw new ForbiddenException('Hospital owner access required.');
  }
  async setup(body:unknown){
    if(current().id!=='legacy')throw new ForbiddenException();
    const configured=process.env.HOSPITAL_SETUP_SECRET;
    const data=parse(profile.extend({secret:z.string(),password,department:name,specialization:name,registrationNumber:name,qualification:name}).strict(),body);
    if(!configured||configured.length<32||!timingSafeEqual(Buffer.from(sha256Hex(configured)),Buffer.from(sha256Hex(data.secret))))throw new ForbiddenException('Setup unavailable.');
    const passwordHash=await bcrypt.hash(data.password,12);
    return this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21060)`;
      if(await tx.user.count({where:{role:{code:owner}}}))throw new ConflictException('Owner already configured.');
      for(const roleCode of Object.values(RoleCode)){
        const existing=await tx.role.findUnique({where:{code:roleCode}});
        if(existing)continue;
        const role=await tx.role.create({data:{code:roleCode,name:roleCode.replaceAll('_',' ')}});
        for(const key of ROLE_PERMISSION_DEFAULTS[roleCode]){
          const permission=await tx.permission.upsert({where:{key},create:{key,description:key},update:{}});
          await tx.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
        }
      }
      const dept=await tx.department.findFirst({where:{name:data.department,isActive:true}})||
        await tx.department.create({data:{name:data.department,nameHi:data.department,code:'D'+randomBytes(4).toString('hex')}});
      const user=await tx.user.create({data:{...profile.parse(data),passwordHash,role:{connect:{code:owner}}}});
      const emp=await tx.employee.create({data:{userId:user.id,departmentId:dept.id,employeeCode:code(),designation:'Chief Doctor',qualification:data.qualification}});
      await this.doctor(tx,emp.id,dept.id,data);
      await audit(tx,'OWNER_INITIALIZED',user.id,user.id);
      return {ok:true};
    },{timeout:20000});
  }

  private doctor(tx:Prisma.TransactionClient,employeeId:string,departmentId:string,data:{specialization?:string|null;registrationNumber?:string|null}){
    if(!data.specialization||!data.registrationNumber)throw new BadRequestException('Specialization and registration number are required.');
    const info={departmentId,specialization:data.specialization,specializationHi:data.specialization,registrationNumber:data.registrationNumber};
    return tx.doctor.create({data:{...info,employeeId,experienceYears:0,isAvailable:false}});
  }

  async directory(actor:AuthenticatedUser){
    this.check(actor);
    const [roles,departments,applications,employees]=await Promise.all([
      this.db.role.findMany({where:{code:{notIn:[owner,'PATIENT']}},include:roleInclude}),
      this.db.department.findMany({where:{isActive:true},select:{id:true,name:true}}),
      this.db.staffInvitation.findMany({where:{status:{in:['INVITED','PENDING']}},select,orderBy:{updatedAt:'desc'}}),
      this.db.employee.findMany({where:{user:{role:{code:{not:owner}}}},select:{
        id:true,departmentId:true,employeeCode:true,designation:true,qualification:true,
        doctor:{select:{registrationNumber:true,specialization:true,isAvailable:true,consultationFee:true}},
        user:{select:{fullName:true,email:true,phone:true,isActive:true,deniedPermissions:true,role:{select:{code:true}}}}
      },orderBy:{employeeCode:'asc'}})
    ]);
    return {applications,employees,departments,roles:roles.map(r=>({code:r.code,permissions:r.permissions.map(p=>p.permission.key)}))};
  }

  async invite(actor:AuthenticatedUser,body:unknown){
    this.check(actor);
    const data=parse(invite,body);
    const token=randomBytes(32).toString('hex');
    const item=await this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21060)`;
      if(!await tx.department.count({where:{id:data.departmentId,isActive:true}}))throw new BadRequestException('Unknown department.');
      if(await tx.user.count({where:{OR:[{phone:data.phone},{email:data.email}]}}))throw new ConflictException('Contact already registered.');
      const prev=await tx.staffInvitation.findUnique({where:{email:data.email}});
      if(prev?.status==='PENDING')throw new ConflictException('Review the pending registration first.');
      if(prev?.status==='INVITED'&&prev.expiresAt>new Date()&&Date.now()-prev.sentAt.getTime()<60000)throw new HttpException('Wait one minute before resending.',429);
      const input={...data,digest:sha256Hex(token),expiresAt:new Date(Date.now()+48*3600000),sentAt:new Date(),status:'INVITED',passwordHash:null,document:null,registrationNumber:null,specialization:null,qualification:null};
      const result=await tx.staffInvitation.upsert({where:{email:data.email},create:input,update:input,select});
      await audit(tx,prev?'INVITATION_REISSUED':'STAFF_INVITED',result.id,actor.userId);
      return result;
    });
    const url=(process.env.WEB_ORIGIN||process.env.CORS_ORIGIN||'http://localhost:3000').replace(/\/$/,'')+'/accept-invitation'+(current().id==='legacy'?'':'?hospital='+current().id)+'#'+token;
    try{
      await this.delivery.send(data.email,'Niramaya Care staff invitation. Complete your registration within 48 hours. '+url);
      return {id:item.id,delivery:'ACCEPTED'};
    }catch{
      await audit(this.db,'INVITATION_MANUAL_HANDOFF',item.id,actor.userId);
      return {id:item.id,delivery:'MANUAL',url};
    }
  }

  async accept(body:unknown){
    const input=parse(details.extend({token:z.string().regex(/^[a-f0-9]{64}$/),password,document:z.string().max(1398104).optional()}).strict(),body);
    const digest=sha256Hex(input.token);
    const item=await this.db.staffInvitation.findUnique({where:{digest},select});
    if(!item||item.status!=='INVITED'||item.expiresAt<=new Date())throw invalid();
    if(item.role==='DOCTOR'&&(!input.registrationNumber||!input.specialization))throw new BadRequestException('Enter your medical registration number and specialty.');
    const document=input.document?Buffer.from(input.document,'base64'):null;
    if(proofRoles.includes(item.role)&&!document)throw new BadRequestException('Attach your qualification PDF.');
    if(document&&(document.length>1048576||document.subarray(0,5).toString()!=='%PDF-'||!document.subarray(-1024).includes('%%EOF')))throw new BadRequestException('Select a PDF up to 1 MB.');
    const passwordHash=await bcrypt.hash(input.password,12);
    return this.db.$transaction(async tx=>{
      const result=await tx.staffInvitation.updateMany({where:{id:item.id,status:'INVITED',digest,expiresAt:{gt:new Date()}},data:{
        ...details.parse(input),passwordHash,document,status:'PENDING',digest:null
      }});
      if(!result.count)throw invalid();
      await audit(tx,'STAFF_APPLICATION_RECEIVED',item.id);
      return {status:'PENDING'};
    });
  }

  async document(actor:AuthenticatedUser,id:string){
    this.check(actor);
    const record=await this.db.staffInvitation.findFirst({where:{OR:[{id},{employeeId:id}]},select:{document:true}});
    if(!record?.document)throw new BadRequestException('No document attached.');
    await audit(this.db,'QUALIFICATION_DOWNLOADED',id,actor.userId);
    return {document:Buffer.from(record.document).toString('base64')};
  }

  async review(actor:AuthenticatedUser,id:string,body:unknown){
    this.check(actor);
    const {decision}=parse(z.object({decision:z.enum(['APPROVE','REJECT'])}).strict(),body);
    return this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21060)`;
      const item=await tx.staffInvitation.findUnique({where:{id}});
      if(!item||!['INVITED','PENDING'].includes(item.status))throw new ConflictException('Application already closed.');
      if(decision==='REJECT'){
        await tx.staffInvitation.update({where:{id},data:{status:'REJECTED',digest:null,passwordHash:null,document:null}});
        await audit(tx,'STAFF_REJECTED',id,actor.userId);
        return {status:'REJECTED'};
      }
      if(item.status!=='PENDING'||!item.passwordHash||!staffRole.safeParse(item.role).success)throw new BadRequestException('Incomplete application.');
      if(!await tx.department.count({where:{id:item.departmentId,isActive:true}}))throw new BadRequestException('Department unavailable.');
      const user=await tx.user.create({data:{...profile.parse(item),passwordHash:item.passwordHash,verifiedContact:item.email,role:{connect:{code:item.role}}}});
      const employee=await tx.employee.create({data:{userId:user.id,employeeCode:code(),departmentId:item.departmentId,designation:item.role.replaceAll('_',' '),qualification:item.qualification}});
      if(item.role==='DOCTOR')await this.doctor(tx,employee.id,item.departmentId,item);
      await tx.staffInvitation.update({where:{id},data:{status:'APPROVED',employeeId:employee.id,passwordHash:null}});
      await audit(tx,'STAFF_APPROVED',employee.id,actor.userId);
      return {status:'APPROVED',employeeId:employee.id};
    });
  }

  async edit(actor:AuthenticatedUser,id:string,body:unknown){
    this.check(actor);
    const data=parse(z.object({role:staffRole,departmentId:z.string(),fullName:name,designation:name,qualification:z.string().max(160),
      active:z.boolean(),deniedPermissions:z.array(z.string()).max(100),specialization:name.optional(),registrationNumber:name.optional(),
      available:z.boolean().optional(),consultationFee:z.number().int().min(0).max(100000000).optional()}).strict(),body);
    const userId=await this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21060)`;
      const emp=await tx.employee.findUnique({where:{id},include:{user:{include:{role:true}},doctor:true}});
      if(!emp||emp.user.role.code===owner)throw new ForbiddenException();
      if(!!emp.doctor!==(data.role==='DOCTOR'))throw new BadRequestException('Clinical credentials require a separate doctor invitation.');
      if(!await tx.department.count({where:{id:data.departmentId,isActive:true}}))throw new BadRequestException('Unknown department.');
      const role=await tx.role.findUniqueOrThrow({where:{code:data.role},include:roleInclude});
      if(data.deniedPermissions.some(k=>!role.permissions.some(p=>p.permission.key===k)))throw new BadRequestException('Invalid permissions.');
      if(proofRoles.includes(data.role)&&data.role!==emp.user.role.code&&!await tx.staffInvitation.count({where:{employeeId:id,document:{not:null}}}))throw new BadRequestException('Qualification proof is required.');
      await tx.user.update({where:{id:emp.userId},data:{isActive:data.active,fullName:data.fullName,roleId:role.id,deniedPermissions:data.deniedPermissions}});
      await tx.employee.update({where:{id},data:{departmentId:data.departmentId,designation:data.designation,qualification:data.qualification,employmentStatus:data.active?'ACTIVE':'INACTIVE'}});
      if(emp.doctor)await tx.doctor.update({where:{employeeId:id},data:{departmentId:data.departmentId,registrationNumber:data.registrationNumber,specialization:data.specialization,consultationFee:data.consultationFee,isAvailable:data.active&&!!data.available}});
      await revoke(tx,emp.userId);
      await tx.auditLog.create({data:{actorId:actor.userId,action:'EMPLOYEE_ACCOUNT_UPDATED',entityType:'Employee',entityId:id,metadata:{role:data.role,departmentId:data.departmentId,active:data.active,deniedPermissions:data.deniedPermissions}}});
      return emp.userId;
    });
    this.gateway.revokeUser(userId);
    return {ok:true};
  }
}
