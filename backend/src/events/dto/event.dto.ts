import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsHexColor,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { EventStatus } from '../../common/domain.enums';

class OrganizersDto {
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((name: unknown) =>
          typeof name === 'string' ? name.trim() : name,
        )
      : value,
  )
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Length(1, 160, { each: true })
  organizadores?: string[] | null;
}

export class CreateEventDto extends OrganizersDto {
  @IsString()
  @Length(2, 160)
  name: string;

  @IsString()
  @Length(2, 60)
  type: string;

  @IsDateString()
  startsAt: string;

  @IsString()
  @Length(2, 255)
  location: string;

  @IsOptional()
  @IsHexColor()
  color?: string;
}

export class UpdateEventDto extends OrganizersDto {
  @IsOptional() @IsString() @Length(2, 160) name?: string;
  @IsOptional() @IsString() @Length(2, 60) type?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsString() @Length(2, 255) location?: string;
  @IsOptional() @IsEnum(EventStatus) status?: EventStatus;
  @IsOptional() @IsHexColor() color?: string;
  @IsOptional() @IsInt() @Min(1) version?: number;
  // Previous organizer indexes in the order of the submitted names. Null marks a new organizer.
  @IsOptional() @IsArray() organizerOrigins?: (number | null)[];
}

export class EventListQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
