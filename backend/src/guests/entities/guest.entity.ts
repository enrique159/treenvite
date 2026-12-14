import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { GuestSide, RsvpStatus } from '../../common/domain.enums';
import { Event } from '../../events/entities/event.entity';
import type { GuestAvatar } from '../guest-avatar';

export interface GuestTreePosition {
  x: number;
  y: number;
}

@Entity('guests')
@Index(['eventId', 'parentId'])
@Index(['eventId', 'weddingPartner'], { unique: true })
export class Guest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  eventId: string;

  @ManyToOne(() => Event, (event) => event.guests, { onDelete: 'CASCADE' })
  event: Event;

  @Column({ type: 'varchar', length: 36, nullable: true })
  parentId: string | null;

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  weddingPartner: 1 | 2 | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  organizerOrder: number | null;

  @Column({ type: 'json', nullable: true })
  treePosition: GuestTreePosition | null;

  @Column({ type: 'json', nullable: true })
  avatar: GuestAvatar | null;

  @ManyToOne(() => Guest, (guest) => guest.children, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  parent: Guest | null;

  @OneToMany(() => Guest, (guest) => guest.parent)
  children: Guest[];

  @Index()
  @Column({ length: 160 })
  name: string;

  @Column({ type: 'varchar', length: 190, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone: string | null;

  @Index()
  @Column({ length: 100, default: 'Sin grupo' })
  groupName: string;

  @Column({ length: 80, default: 'Invitado' })
  relationLabel: string;

  @Index()
  @Column({ type: 'varchar', length: 20, nullable: true })
  invitedBySide: GuestSide | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  invitedByOrganizerId: string | null;

  @ManyToOne(() => Guest, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'invitedByOrganizerId' })
  invitedByOrganizer: Guest | null;

  @Column({ type: 'boolean', default: false })
  invitationSent: boolean;

  @Index()
  @Column({ type: 'varchar', length: 20, default: RsvpStatus.PENDING })
  rsvp: RsvpStatus;

  @Column({ type: 'int', unsigned: true, default: 0 })
  companions: number;

  @Column({ type: 'json', nullable: true })
  companionNames: string[] | null;

  @Column({ type: 'json', nullable: true })
  companionRsvps: RsvpStatus[] | null;

  @Column({ type: 'text', nullable: true })
  dietary: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @VersionColumn()
  version: number;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', precision: 6 })
  updatedAt: Date;
}
