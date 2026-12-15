import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { AiChatDto, ConfirmAiActionDto } from './ai.dto';
import { AiService } from './ai.service';

@ApiTags('TASK AI Assistant')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('chat')
  @ApiOperation({ summary: 'Ask TASK AI natural-language operational questions (RBAC-enforced)' })
  chat(@CurrentUser() user: AuthUser, @Body() dto: AiChatDto) {
    return this.aiService.chat(user, dto);
  }

  @Post('confirm')
  @ApiOperation({ summary: 'Confirm or cancel a sensitive AI-drafted write operation' })
  confirm(@CurrentUser() user: AuthUser, @Body() dto: ConfirmAiActionDto) {
    return this.aiService.confirmAction(user, dto);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List user TASK AI conversation history' })
  conversations(@CurrentUser() user: AuthUser) {
    return this.aiService.listConversations(user.id);
  }

  @Get('logs')
  @ApiOperation({ summary: 'List TASK AI action audit logs' })
  logs(@CurrentUser() user: AuthUser) {
    return this.aiService.listActionLogs(user);
  }
}
