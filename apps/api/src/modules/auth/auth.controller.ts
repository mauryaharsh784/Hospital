import { Controller, Post, Body, Get, Req, Res, Patch, Param, ForbiddenException, Header } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { z } from 'zod';
import { AuthService } from './auth.service';
import { StaffService } from './staff.service';
import { SecurityService, phone, email, contact, parse, password, code } from './security.service';
import { Public, CurrentUser, AuthenticatedUser } from '../../common/decorators/auth.decorators';

const cookie='nch_session';
const options=()=>({httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict' as const,path:'/'+(process.env.API_PREFIX||'api/v1')+'/auth'});
const limit=(count:number)=>Throttle({default:{ttl:60000,limit:count}});
function origin(req:Request){
  const allowed=process.env.CORS_ORIGIN||'http://localhost:3000';
  if(req.headers.origin&&req.headers.origin!==allowed)throw new ForbiddenException();
}
export function session<T extends {refreshToken:string;expiresAt:Date}>(tokens:T,res:Response,remember:boolean){
  const {refreshToken,...safe}=tokens;
  res.cookie(cookie,refreshToken,{...options(),...(remember?{expires:tokens.expiresAt}:{})});
  return safe;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private authService:AuthService,private security:SecurityService,private staff:StaffService){}

  @Public() @Post('login') @limit(40) @Header('Cache-Control','no-store')
  async login(@Body() body:unknown,@Req() req:Request,@Res({passthrough:true}) res:Response){
    const input=parse(z.object({identifier:z.string().trim().min(1).max(254),password:z.string().min(6).max(256),browser:z.boolean().optional(),remember:z.boolean().optional()}).strict(),body);
    if(input.browser)origin(req);
    const result=await this.authService.login(input.identifier,input.password,req.ip,input.browser,input.remember);
    return input.browser?session(result,res,!!input.remember):result;
  }

  @Public() @Post('register') @limit(12)
  async register(@Body() body:unknown,@Req() req:Request,@Res({passthrough:true}) res:Response){
    const input=parse(z.object({fullName:z.string().trim().min(2).max(100),phone,email:email.optional(),password,code,identifier:contact,
      gender:z.enum(['MALE','FEMALE','OTHER','UNDISCLOSED']).optional(),dateOfBirth:z.string().date().optional(),
      preferredLanguage:z.enum(['en','hi']).optional(),browser:z.boolean().optional()}).strict(),body);
    if(input.browser)origin(req);
    const result=await this.authService.registerPatient(input);
    return input.browser?session(result,res,false):result;
  }

  @Public() @Post('refresh') @Header('Cache-Control','no-store')
  async refresh(@Body() body:unknown,@Req() req:Request,@Res({passthrough:true}) res:Response){
    const input=parse(z.object({refreshToken:z.string().min(1).optional()}).strict(),body||{});
    if(input.refreshToken)return this.authService.refresh(input.refreshToken);
    origin(req);
    const result=await this.authService.refresh(req.cookies?.[cookie]||'');
    return session(result,res,result.remember);
  }

  @Public() @Post('logout')
  logout(@Body() body:unknown,@Req() req:Request,@Res({passthrough:true}) res:Response){
    origin(req);
    const input=parse(z.object({refreshToken:z.string().nullish()}),body||{});
    res.clearCookie(cookie,options());
    return this.authService.logout(input.refreshToken||req.cookies?.[cookie]);
  }

  @ApiBearerAuth() @Get('me')
  me(@CurrentUser() user:AuthenticatedUser){return this.authService.getMe(user.userId)}

  @Public() @Post('codes') @limit(8)
  codes(@Body() body:unknown){
    const input=parse(z.object({identifier:contact,purpose:z.enum(['REGISTER','RESET','LOGIN_ID'])}).strict(),body);
    return this.security.request(input.identifier,input.purpose);
  }

  @Public() @Post('reset-password') @limit(8)
  reset(@Body() body:unknown){
    const input=parse(z.object({identifier:contact,code,password}).strict(),body);
    return this.security.reset(input.identifier,input.code,input.password);
  }

  @Post('change-password') @limit(6)
  change(@CurrentUser() user:AuthenticatedUser,@Body() body:unknown){
    const input=parse(z.object({current:z.string().max(256),password}).strict(),body);
    return this.security.change(user.userId,input.current,input.password);
  }

  @Public() @Post('setup') @limit(4)
  setup(@Body() body:unknown){return this.staff.setup(body)}

  @Get('staff') @Header('Cache-Control','no-store')
  directory(@CurrentUser() actor:AuthenticatedUser){return this.staff.directory(actor)}

  @Post('invitations') @limit(15) @Header('Cache-Control','no-store')
  invite(@CurrentUser() actor:AuthenticatedUser,@Body() body:unknown){return this.staff.invite(actor,body)}

  @Public() @Post('accept-invitation') @limit(10)
  accept(@Body() body:unknown){return this.staff.accept(body)}

  @Get('documents/:id') @Header('Cache-Control','no-store')
  document(@CurrentUser() actor:AuthenticatedUser,@Param('id') id:string){return this.staff.document(actor,id)}

  @Post('applications/:id')
  review(@CurrentUser() actor:AuthenticatedUser,@Param('id') id:string,@Body() body:unknown){return this.staff.review(actor,id,body)}

  @Patch('staff/:id')
  edit(@CurrentUser() actor:AuthenticatedUser,@Param('id') id:string,@Body() body:unknown){return this.staff.edit(actor,id,body)}
}
