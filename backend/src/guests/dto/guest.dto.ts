import { Transform, TransformFnParams, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { GuestSide, RsvpStatus } from '../../common/domain.enums';
import {
  GuestAvatar,
  guestAvatarIcons,
  guestAvatarModes,
} from '../guest-avatar';

function emptyContactToNull({ value }: TransformFnParams): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeWords({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

export class WeddingCoupleDto {
  @ValidateIf((_, value: unknown) => value !== null)
  @IsUUID()
  firstGuestId: string | null;

  @ValidateIf((_, value: unknown) => value !== null)
  @IsUUID()
  secondGuestId: string | null;
}

export class UpdateGuestTreePositionDto {
  @IsInt() @Min(-16_777_216) @Max(16_777_216) x: number;
  @IsInt() @Min(-16_777_216) @Max(16_777_216) y: number;
}

export class GuestAvatarDto implements GuestAvatar {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toUpperCase() : value,
  )
  @Matches(/^#[\dA-F]{6}$/, { message: 'Elige un color hexadecimal válido' })
  color: string;

  @IsIn(guestAvatarModes)
  mode: GuestAvatar['mode'];

  @ValidateIf(
    (avatar: GuestAvatarDto) =>
      avatar.mode === 'text' || avatar.text !== undefined,
  )
  @Transform(emptyContactToNull)
  @Matches(/^[^\p{Cc}\p{Zl}\p{Zp}]{1,4}$/u, {
    message: 'Escribe entre 1 y 4 caracteres para el avatar',
  })
  text?: string;

  @ValidateIf(
    (avatar: GuestAvatarDto) =>
      avatar.mode === 'icon' || avatar.icon !== undefined,
  )
  @IsIn(guestAvatarIcons)
  icon?: GuestAvatar['icon'];
}

class GuestCompanionsDto {
  @IsOptional() @IsInt() @Min(0) @Max(20) companions?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(160, { each: true })
  companionNames?: string[];

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsEnum(RsvpStatus, { each: true })
  companionRsvps?: RsvpStatus[];
}

export class CreateGuestDto extends GuestCompanionsDto {
  @IsString() @Length(2, 160) name: string;
  @Transform(emptyContactToNull)
  @IsOptional()
  @IsEmail()
  email?: string | null;

  @Transform(emptyContactToNull)
  @IsOptional()
  @IsString()
  @Matches(/^\d{7,15}$/, {
    message: 'El teléfono debe contener entre 7 y 15 dígitos',
  })
  phone?: string | null;
  @IsOptional() @IsString() @Length(1, 100) groupName?: string;
  @Transform(normalizeWords)
  @IsOptional()
  @IsString()
  @Length(1, 80)
  @Matches(/^\p{L}+(?: \p{L}+)*$/u, {
    message: 'La relación sólo puede contener letras y espacios',
  })
  relationLabel?: string;
  @IsOptional() @IsEnum(GuestSide) invitedBySide?: GuestSide | null;
  @IsOptional() @IsUUID() invitedByOrganizerId?: string | null;
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  invitationSent?: boolean;
  @IsOptional() @IsEnum(RsvpStatus) rsvp?: RsvpStatus;
  @IsOptional() @IsString() dietary?: string | null;
  @IsOptional() @IsString() notes?: string | null;
  @IsOptional() @IsUUID() parentId?: string | null;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => GuestAvatarDto)
  avatar?: GuestAvatarDto;
}

export class UpdateGuestDto extends GuestCompanionsDto {
  @IsOptional() @IsString() @Length(2, 160) name?: string;
  @Transform(emptyContactToNull)
  @IsOptional()
  @IsEmail()
  email?: string | null;

  @Transform(emptyContactToNull)
  @IsOptional()
  @IsString()
  @Matches(/^\d{7,15}$/, {
    message: 'El teléfono debe contener entre 7 y 15 dígitos',
  })
  phone?: string | null;
  @IsOptional() @IsString() @Length(1, 100) groupName?: string;
  @Transform(normalizeWords)
  @IsOptional()
  @IsString()
  @Length(1, 80)
  @Matches(/^\p{L}+(?: \p{L}+)*$/u, {
    message: 'La relación sólo puede contener letras y espacios',
  })
  relationLabel?: string;
  @IsOptional() @IsEnum(GuestSide) invitedBySide?: GuestSide | null;
  @IsOptional() @IsUUID() invitedByOrganizerId?: string | null;
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  invitationSent?: boolean;
  @IsOptional() @IsEnum(RsvpStatus) rsvp?: RsvpStatus;
  @IsOptional() @IsString() dietary?: string | null;
  @IsOptional() @IsString() notes?: string | null;
  @IsOptional() @IsUUID() parentId?: string | null;
  @IsOptional() @IsInt() @Min(1) version?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => GuestAvatarDto)
  avatar?: GuestAvatarDto;
}

export class GuestLinksQueryDto {
  @IsString({ message: 'Escribe la URL final de los enlaces' })
  @Length(10, 2048, { message: 'La URL debe tener entre 10 y 2048 caracteres' })
  @Matches(/^https?:\/\/.+/u, {
    message: 'La URL debe empezar por http:// o https://',
  })
  baseUrl: string;
}

export class GuestListQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit = 50;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsEnum(RsvpStatus) rsvp?: RsvpStatus;
  @IsOptional() @IsString() group?: string;
  @IsOptional() @IsString() sort = 'name';
  @IsOptional() @IsString() direction = 'ASC';
}
