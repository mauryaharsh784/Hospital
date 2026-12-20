import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsOptional, IsBoolean, IsEnum } from 'class-validator';
import { TaskPriority, TaskStatus } from '@prisma/client';
import { OperationsService } from './operations.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';

class CreateTaskDto {
  @IsString() title: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() departmentId?: string;
  @IsOptional() @IsString() assigneeId?: string;
  @IsOptional() @IsBoolean() isClinical?: boolean;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @IsOptional() @IsString() dueAt?: string;
}

@ApiTags('Operations, Command Center & Tasks')
@ApiBearerAuth()
@Controller('operations')
export class OperationsController {
  constructor(private readonly service: OperationsService) {}

  @RequirePermissions(PERMISSIONS.WORKSPACE_MANAGEMENT)
  @Get('command-center')
  commandCenter() {
    return this.service.getCommandCenterStats();
  }

  @RequirePermissions(PERMISSIONS.TASKS_MANAGE)
  @Get('tasks')
  tasks(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listTasks(user);
  }

  @RequirePermissions(PERMISSIONS.TASKS_MANAGE)
  @Post('tasks')
  createTask(@Body() dto: CreateTaskDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createTask(dto, user);
  }

  @RequirePermissions(PERMISSIONS.TASKS_MANAGE)
  @Patch('tasks/:id/status')
  updateTask(
    @Param('id') id: string,
    @Body() body: { status: TaskStatus },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateTaskStatus(id, body.status, user);
  }

  @Get('notifications')
  notifications(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMyNotifications(user.userId);
  }

  @Patch('notifications/:id/read')
  readNotification(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.markNotificationRead(id, user.userId);
  }

  @RequirePermissions(PERMISSIONS.OPS_EXTENDED)
  @Get('extended')
  extended() {
    return this.service.getExtendedOpsOverview();
  }

  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  @Get('audit-logs')
  auditLogs() {
    return this.service.getAuditLogs();
  }

  @Get('search')
  search(@Query('q') q: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.globalSearch(q, user);
  }
}
