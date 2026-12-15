import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReportStatus } from '@prisma/client';
import { IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class SaveDailyReportDto {
  @ApiPropertyOptional({ example: '2026-12-15' })
  @IsOptional()
  @IsString()
  reportDate?: string;

  @ApiProperty()
  @IsString()
  workCompleted!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tasksCompletedIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  customerCalls?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  meetingsConducted?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  leadsGenerated?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  problemsFaced?: string;

  @ApiProperty()
  @IsString()
  tomorrowPlan!: string;

  @ApiPropertyOptional({ description: 'True to submit immediately, false to save as draft' })
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

export class ReviewDailyReportDto {
  @ApiProperty({ enum: [ReportStatus.APPROVED, ReportStatus.CORRECTION_REQUESTED] })
  @IsEnum(ReportStatus)
  decision!: ReportStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  feedback?: string;
}
