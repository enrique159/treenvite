import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../events/events.module';
import { GuestGroup } from './entities/guest-group.entity';
import { GuestGroupsService } from './guest-groups.service';
import { Guest } from './entities/guest.entity';
import { RelationSuggestion } from './entities/relation-suggestion.entity';
import { GuestsController } from './guests.controller';
import { GuestsService } from './guests.service';
import { RelationSuggestionsService } from './relation-suggestions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Guest, GuestGroup, RelationSuggestion]),
    AuthModule,
    EventsModule,
  ],
  controllers: [GuestsController],
  providers: [GuestsService, GuestGroupsService, RelationSuggestionsService],
  exports: [GuestsService],
})
export class GuestsModule {}
