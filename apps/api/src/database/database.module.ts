import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

import { Workspaces, scopedClient } from './workspaces';
@Global()
@Module({
  providers: [Workspaces,{provide:PrismaService,inject:[Workspaces],useFactory:scopedClient}],
  exports: [PrismaService,Workspaces],
})
export class DatabaseModule {}
