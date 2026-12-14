import { Controller, Get } from '@nestjs/common';
import { SourceStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  private readonly startedAt = Date.now();

  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async health() {
    let database: 'ok' | 'error' = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'error';
    }

    const sources = await this.prisma.jobSource
      .findMany({ select: { name: true, status: true } })
      .catch(() => [] as { name: string; status: SourceStatus }[]);

    return {
      status: database === 'ok' ? 'ok' : 'degraded',
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      database,
      sources: sources.map((s) => ({
        name: s.name,
        status: s.status,
        temporarilyUnavailable: s.status !== SourceStatus.AVAILABLE,
      })),
      timestamp: new Date().toISOString(),
    };
  }
}
