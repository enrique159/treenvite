import { Module } from '@nestjs/common';
import { ApiTokensModule } from '../api-tokens/api-tokens.module';
import { GuestsModule } from '../guests/guests.module';
import { IntegrationsGuestsController } from './integrations-guests.controller';

import { SeatingModule } from '../seating/seating.module';
import { IntegrationsTablesController } from './integrations-tables.controller';

@Module({
  imports: [ApiTokensModule, GuestsModule, SeatingModule],
  controllers: [IntegrationsGuestsController, IntegrationsTablesController],
})
export class IntegrationsModule {}
