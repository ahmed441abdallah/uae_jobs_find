import { Module } from '@nestjs/common';
import { GulfJobSitesProvider } from './gulfjobsites.provider';
import { IndeedProvider } from './indeed.provider';
import { JOB_PROVIDERS } from './job-provider.interface';
import { LinkedInProvider } from './linkedin.provider';
import { NaukriGulfProvider } from './naukrigulf.provider';
import { ProvidersService } from './providers.service';

@Module({
  providers: [
    LinkedInProvider,
    IndeedProvider,
    NaukriGulfProvider,
    GulfJobSitesProvider,
    {
      provide: JOB_PROVIDERS,
      useFactory: (
        linkedin: LinkedInProvider,
        indeed: IndeedProvider,
        naukrigulf: NaukriGulfProvider,
        gulfjobsites: GulfJobSitesProvider,
      ) => [linkedin, indeed, naukrigulf, gulfjobsites],
      inject: [
        LinkedInProvider,
        IndeedProvider,
        NaukriGulfProvider,
        GulfJobSitesProvider,
      ],
    },
    ProvidersService,
  ],
  exports: [ProvidersService],
})
export class ProvidersModule {}
