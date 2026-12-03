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
import { User } from '../users/entities/user.entity';

@Module({
  imports: [
    AuthModule,
    EventsModule,
    TypeOrmModule.forFeature([
      SeatingAssignment,
      SeatingObject,
      SeatingRevision,
      SeatingSpace,
      User,
    ]),
  ],
  providers: [SeatingService, SeatingGateway],
  controllers: [SeatingController],
  exports: [SeatingService],
})
export class SeatingModule {}
