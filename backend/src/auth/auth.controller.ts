import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ChangePasswordDto, LoginDto, RefreshTokenDto, VerifyMfaDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Fast health and warmup endpoint' })
  async health(@Query('warm') warm?: string) {
    if (warm === '1' || warm === 'true') {
      await this.authService.warmPool();
    }
    return { ok: true, service: 'TASK by AI7', timestamp: new Date().toISOString() };
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Login with email, password, and optional TOTP MFA code' })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.authService.login(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token and issue new access token' })
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @ApiBearerAuth()
  @Post('logout')
  @ApiOperation({ summary: 'Revoke current session' })
  logout(@CurrentUser() user: AuthUser) {
    return this.authService.logout(user);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile, role, and permissions' })
  getMe(@CurrentUser() user: AuthUser) {
    return this.authService.getMe(user.id);
  }

  @ApiBearerAuth()
  @Post('change-password')
  @ApiOperation({ summary: 'Change current user password' })
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(user, dto);
  }

  @ApiBearerAuth()
  @Post('mfa/setup')
  @ApiOperation({ summary: 'Generate TOTP MFA QR code and secret' })
  setupMfa(@CurrentUser() user: AuthUser) {
    return this.authService.setupMfa(user);
  }

  @ApiBearerAuth()
  @Post('mfa/enable')
  @ApiOperation({ summary: 'Verify TOTP code and enable MFA' })
  enableMfa(@CurrentUser() user: AuthUser, @Body() dto: VerifyMfaDto) {
    return this.authService.enableMfa(user, dto.code);
  }

  @ApiBearerAuth()
  @Post('mfa/disable')
  @ApiOperation({ summary: 'Verify TOTP code and disable MFA' })
  disableMfa(@CurrentUser() user: AuthUser, @Body() dto: VerifyMfaDto) {
    return this.authService.disableMfa(user, dto.code);
  }
}
