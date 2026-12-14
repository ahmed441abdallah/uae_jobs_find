import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { AppConfig } from '../config/configuration';

/**
 * Protects /admin/* endpoints. Requests must send:
 *   x-admin-api-key: <ADMIN_API_KEY from the environment>
 * If ADMIN_API_KEY is not configured, admin endpoints deny everything.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly configService: ConfigService<AppConfig, true>,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.configService.get('adminApiKey', { infer: true });
    const request = context.switchToHttp().getRequest<Request>();
    const provided = request.header('x-admin-api-key');
    if (!expected || !provided || provided !== expected) {
      throw new UnauthorizedException('Invalid or missing admin API key');
    }
    return true;
  }
}
