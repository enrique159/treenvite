import {
  Column,
  Entity,
  Index,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  JoinColumn,
} from 'typeorm';
import { Event } from '../events/entities/event.entity';
import { Guest } from '../guests/entities/guest.entity';
import type { BackgroundSettings, ObjectDto } from './seating.dto';

@Entity('seating_revisions')
export class SeatingRevision {
  @PrimaryColumn({ type: 'varchar', length: 36 }) eventId: string;
  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'eventId' })
  event: Event;
  @Column({ type: 'int', unsigned: true }) version: number;
}
@Entity('seating_spaces')
export class SeatingSpace {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column() eventId: string;
  @ManyToOne(() => Event, { onDelete: 'CASCADE' }) event: Event;
  @Column({ length: 100 }) name: string;
  @Column('double') width: number;
  @Column('double') height: number;
  @Column({ type: 'boolean', default: true }) showSeats: boolean;
  @Column('json') background: BackgroundSettings;
  @Column({ type: 'varchar', length: 20, nullable: true }) imageType:
    string | null;
  @Column({ type: 'varchar', length: 36, nullable: true }) imageKey:
    string | null;
  @Column({ type: 'mediumblob', nullable: true, select: false })
  image: Buffer | null;
}
@Entity('seating_objects')
export class SeatingObject {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column() spaceId: string;
  @ManyToOne(() => SeatingSpace, { onDelete: 'CASCADE' }) space: SeatingSpace;
  @Column({ type: 'varchar', length: 16 }) kind: ObjectDto['kind'];
  @Column({ type: 'varchar', length: 16 }) shape: ObjectDto['shape'];
  @Column({ length: 100 }) name: string;
  @Column('double') x: number;
  @Column('double') y: number;
  @Column('double') width: number;
  @Column('double') height: number;
  @Column('double') rotation: number;
  @Column({ type: 'int', unsigned: true }) capacity: number;
}
@Entity('seating_assignments')
@Index(['tableId', 'seat'], { unique: true })
export class SeatingAssignment {
  @PrimaryColumn({ type: 'varchar', length: 36 }) guestId: string;
  @ManyToOne(() => Guest, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'guestId' })
  guest: Guest;
  @Column() tableId: string;
  @ManyToOne(() => SeatingObject, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tableId' })
  table: SeatingObject;
  @Column({ type: 'int', unsigned: true, nullable: true }) seat: number | null;
}
