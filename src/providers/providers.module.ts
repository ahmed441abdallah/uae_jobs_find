import { Module } from '@nestjs/common';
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
    {
      provide: JOB_PROVIDERS,
      useFactory: (
        linkedin: LinkedInProvider,
        indeed: IndeedProvider,
        naukrigulf: NaukriGulfProvider,
      ) => [linkedin, indeed, naukrigulf],
      inject: [LinkedInProvider, IndeedProvider, NaukriGulfProvider],
    },
    ProvidersService,
  ],
  exports: [ProvidersService],
})
export class ProvidersModule {}
