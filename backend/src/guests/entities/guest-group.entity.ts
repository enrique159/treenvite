import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity';

@Entity('guest_groups')
@Index(['eventId', 'nameKey'], { unique: true })
@Index(['eventId', 'color'], { unique: true })
export class GuestGroup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  eventId: string;

  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'eventId' })
  event: Event;

  @Column({ length: 100 })
  name: string;

  @Column({ length: 64 })
  nameKey: string;

  @Column({ length: 24 })
  color: string;
}
