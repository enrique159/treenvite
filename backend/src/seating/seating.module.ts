import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../events/events.module';
import {
  SeatingAssignment,
  SeatingObject,
  SeatingRevision,
  SeatingSpace,
} from './seating.entities';
import { SeatingService } from './seating.service';
import { SeatingController } from './seating.controller';
import { SeatingGateway } from './seating.gateway';

@Module({
  imports: [
    AuthModule,
    EventsModule,
    TypeOrmModule.forFeature([
      SeatingAssignment,
      SeatingObject,
      SeatingRevision,
      SeatingSpace,
    ]),
  ],
  providers: [SeatingService, SeatingGateway],
  controllers: [SeatingController],
  exports: [SeatingService],
})
export class SeatingModule {}
