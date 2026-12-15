import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode, TaskPriority, TaskStatus } from '@prisma/client';
import { RequirePermissions, Roles } from '../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateTaskCommentDto, CreateTaskDto, ReviewTaskDto, UpdateTaskProgressDto } from './tasks.dto';
import { TasksService } from './tasks.service';

@ApiTags('Tasks')
@ApiBearerAuth()
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @ApiOperation({ summary: 'List tasks scoped by caller role' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: TaskStatus,
    @Query('priority') priority?: TaskPriority,
    @Query('assigneeId') assigneeId?: string,
    @Query('search') search?: string,
  ) {
    return this.tasksService.listTasks(user, { status, priority, assigneeId, search });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get task details with updates, comments, and attachments' })
  getOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.tasksService.getTask(id, user);
  }

  @Post()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @RequirePermissions('tasks.create')
  @ApiOperation({ summary: 'Create and assign a task to one or more employees' })
  create(@Body() dto: CreateTaskDto, @CurrentUser() user: AuthUser) {
    return this.tasksService.createTask(dto, user);
  }

  @Patch(':id/progress')
  @ApiOperation({ summary: 'Update task progress percentage and status' })
  updateProgress(@Param('id') id: string, @Body() dto: UpdateTaskProgressDto, @CurrentUser() user: AuthUser) {
    return this.tasksService.updateProgress(id, dto, user);
  }

  @Post(':id/submit')
  @ApiOperation({ summary: 'Submit task for manager approval' })
  submit(@Param('id') id: string, @Body() body: { note?: string }, @CurrentUser() user: AuthUser) {
    return this.tasksService.submitTask(id, body?.note, user);
  }

  @Post(':id/review')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @RequirePermissions('tasks.approve')
  @ApiOperation({ summary: 'Approve submitted task or request corrections' })
  review(@Param('id') id: string, @Body() dto: ReviewTaskDto, @CurrentUser() user: AuthUser) {
    return this.tasksService.reviewTask(id, dto, user);
  }

  @Post(':id/comments')
  @ApiOperation({ summary: 'Add comment to a task' })
  addComment(@Param('id') id: string, @Body() dto: CreateTaskCommentDto, @CurrentUser() user: AuthUser) {
    return this.tasksService.addComment(id, dto, user);
  }
}
