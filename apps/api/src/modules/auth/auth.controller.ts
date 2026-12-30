import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import {
  AllowAuditorPost,
  AuthenticatedUser,
  CurrentUser,
  Public,
} from '../../common/decorators';
import { extractClientIp, extractRequestOriginSurface } from '../../common/guards';
import {
  AcceptInviteDto,
  DisableTwoFactorDto,
  EnableTwoFactorDto,
  LoginDto,
  RefreshTokenDto,
  VerifyTwoFactorDto,
} from './auth.dto';
import { AuthService } from './auth.service';

const REFRESH_COOKIE_NAME = 'rdt_refresh_token';

@ApiTags('Autenticação e Segurança')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  private setRefreshCookie(res: Response, token: string) {
    const days = Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7);
    res.cookie(REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: days * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
  }

  @Public()
  @Get('providers')
  @ApiOperation({ summary: 'Informa métodos de login habilitados (SSO Google e Local)' })
  getProviders() {
    return {
      localPassword: true,
      twoFactorTotp: true,
      googleWorkspaceSso: Boolean(process.env.GOOGLE_CLIENT_ID),
      googleAllowedDomain: process.env.GOOGLE_ALLOWED_DOMAIN || null,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Autenticação com e-mail e senha (Argon2id)' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto.email, dto.password, {
      ipAddress: extractClientIp(req),
      userAgent: String(req.headers['user-agent'] || 'unknown'),
      originSurface: extractRequestOriginSurface(req),
    });

    if (!result.requiresTwoFactor) {
      this.setRefreshCookie(res, result.refreshToken);
    }
    return result;
  }

  @Public()
  @Post('2fa/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Valida segundo fator TOTP ou código de recuperação' })
  async verifyTwoFactor(
    @Body() dto: VerifyTwoFactorDto,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyTwoFactor(
      dto.challengeToken,
      dto.code,
      {
        ipAddress: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || 'unknown'),
        originSurface: extractRequestOriginSurface(req),
      },
    );
    this.setRefreshCookie(res, result.refreshToken);
    return result;
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotaciona Refresh Token e renova Access Token' })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken || req.cookies?.[REFRESH_COOKIE_NAME];
    const result = await this.authService.refreshSession(token, {
      ipAddress: extractClientIp(req),
      userAgent: String(req.headers['user-agent'] || 'unknown'),
      originSurface: extractRequestOriginSurface(req),
    });
    this.setRefreshCookie(res, result.refreshToken);
    return result;
  }

  @Post('logout')
  @HttpCode(200)
  @AllowAuditorPost()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Encerra a sessão atual e revoga o Refresh Token' })
  async logout(
    @Body() dto: RefreshTokenDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken || req.cookies?.[REFRESH_COOKIE_NAME];
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    return this.authService.logout(token, user.id);
  }

  @Post('extension-session')
  @HttpCode(200)
  @AllowAuditorPost()
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Emite sessão dedicada da Extensão Chrome a partir de uma sessão Web autenticada',
  })
  async extensionSession(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: any,
  ) {
    return this.authService.issueExtensionSession(user.id, {
      ipAddress: extractClientIp(req),
      userAgent: String(req.headers['user-agent'] || 'unknown'),
      originSurface: 'EXTENSION',
    });
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retorna dados do usuário autenticado' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.id);
  }

  @Post('2fa/setup')
  @AllowAuditorPost()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Gera segredo TOTP e QR Code para ativar autenticação em 2 fatores' })
  async setup2fa(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.setupTwoFactor(user.id);
  }

  @Post('2fa/enable')
  @AllowAuditorPost()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirma código TOTP e ativa 2FA gerando códigos de recuperação' })
  async enable2fa(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: EnableTwoFactorDto,
  ) {
    return this.authService.enableTwoFactor(user.id, dto.code);
  }

  @Post('2fa/disable')
  @AllowAuditorPost()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Desativa o 2FA mediante confirmação de senha' })
  async disable2fa(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DisableTwoFactorDto,
  ) {
    return this.authService.disableTwoFactor(user.id, dto.password);
  }

  @Public()
  @Get('invites/:token')
  @ApiOperation({ summary: 'Consulta dados públicos de um link de convite' })
  async getInvite(@Param('token') token: string) {
    return this.authService.getInviteInfo(token);
  }

  @Public()
  @Post('invites/:token/accept')
  @HttpCode(201)
  @ApiOperation({ summary: 'Cria conta de colaborador através de link de convite' })
  async acceptInvite(
    @Param('token') token: string,
    @Body() dto: AcceptInviteDto,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.authService.acceptInvite(token, dto, {
      ipAddress: extractClientIp(req),
      userAgent: String(req.headers['user-agent'] || 'unknown'),
      originSurface: extractRequestOriginSurface(req),
    });
    this.setRefreshCookie(res, session.refreshToken);
    return session;
  }

  @Public()
  @Get('google')
  @ApiOperation({ summary: 'Inicia fluxo SSO com Google Workspace (OAuth 2.0 / OIDC)' })
  googleLogin(@Query('redirect') redirect: string | undefined, @Res() res: Response) {
    const url = this.authService.getGoogleAuthUrl(redirect);
    return res.redirect(url);
  }

  @Public()
  @Get('google/callback')
  @ApiOperation({ summary: 'Callback OAuth 2.0 do Google Workspace' })
  async googleCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const { session, redirectAfter } = await this.authService.handleGoogleCallback(
      code,
      state,
      {
        ipAddress: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || 'unknown'),
        originSurface: extractRequestOriginSurface(req),
      },
    );
    this.setRefreshCookie(res, session.refreshToken);
    const target = new URL(redirectAfter);
    target.hash = `access_token=${encodeURIComponent(session.accessToken)}`;
    return res.redirect(target.toString());
  }
}
