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
  providers: [SeatingService],
  controllers: [SeatingController],
  exports: [SeatingService],
})
export class SeatingModule {}
