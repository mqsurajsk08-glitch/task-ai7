import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EmploymentType, RoleCode } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class UpsertPerformanceConfigDto {
  @ApiProperty()
  @IsString()
  name!: string;

  @ApiPropertyOptional({ enum: RoleCode })
  @IsOptional()
  @IsEnum(RoleCode)
  roleCode?: RoleCode;

  @ApiPropertyOptional({ enum: EmploymentType })
  @IsOptional()
  @IsEnum(EmploymentType)
  employmentType?: EmploymentType;

  @ApiProperty({ default: 30 })
  @IsInt()
  @Min(0)
  @Max(100)
  taskCompletionWeight!: number;

  @ApiProperty({ default: 15 })
  @IsInt()
  @Min(0)
  @Max(100)
  attendanceWeight!: number;

  @ApiProperty({ default: 10 })
  @IsInt()
  @Min(0)
  @Max(100)
  dailyReportingWeight!: number;

  @ApiProperty({ default: 20 })
  @IsInt()
  @Min(0)
  @Max(100)
  productivityTargetsWeight!: number;

  @ApiProperty({ default: 15 })
  @IsInt()
  @Min(0)
  @Max(100)
  managerEvaluationWeight!: number;

  @ApiProperty({ default: 10 })
  @IsInt()
  @Min(0)
  @Max(100)
  businessContributionWeight!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class CreatePerformanceReviewDto {
  @ApiProperty()
  @IsString()
  userId!: string;

  @ApiProperty({ example: '2026-12' })
  @IsString()
  periodKey!: string;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  managerRating!: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  businessContributionScore?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  targetProgress?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  qualityFeedback?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  managerComments?: string;
}
