import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class AiChatDto {
  @ApiProperty({ example: 'What are my pending tasks?' })
  @IsString()
  message!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conversationId?: string;
}

export class ConfirmAiActionDto {
  @ApiProperty()
  @IsString()
  actionLogId!: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  confirm!: boolean;
}
