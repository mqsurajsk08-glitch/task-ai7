import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LeaveType, RequestStatus } from '@prisma/client';
import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';

export class CheckInOutDto {
  @ApiPropertyOptional({ example: 12.9716 })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ example: 77.5946 })
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateLeaveRequestDto {
  @ApiProperty({ enum: LeaveType })
  @IsEnum(LeaveType)
  leaveType!: LeaveType;

  @ApiProperty({ example: '2026-12-20' })
  @IsString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-21' })
  @IsString()
  endDate!: string;

  @ApiProperty({ example: 2 })
  @IsNumber()
  totalDays!: number;

  @ApiProperty()
  @IsString()
  reason!: string;
}

export class CreateAttendanceCorrectionDto {
  @ApiProperty({ example: '2026-12-14' })
  @IsString()
  requestDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  requestedCheckIn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  requestedCheckOut?: string;

  @ApiProperty()
  @IsString()
  reason!: string;
}

export class ReviewRequestDto {
  @ApiProperty({ enum: [RequestStatus.APPROVED, RequestStatus.REJECTED] })
  @IsEnum(RequestStatus)
  status!: RequestStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewNotes?: string;
}
