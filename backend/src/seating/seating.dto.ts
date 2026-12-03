import { Type, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
  IsDefined,
  IsObject,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const kinds = [
  'table',
  'couple',
  'zone',
  'dance',
  'bar',
  'gifts',
  'label',
] as const;
export const shapes = ['round', 'oval', 'square', 'rectangle'] as const;
export const isTable = (kind: string) => kind === 'table' || kind === 'couple';

export class RevisionDto {
  @Type(() => Number) @IsInt() @Min(0) version: number;
}
export class BackgroundSettings {
  @IsNumber() @Min(-500) @Max(500) x: number;
  @IsNumber() @Min(-500) @Max(500) y: number;
  @IsNumber() @Min(0.05) @Max(20) scale: number;
  @IsInt() @Min(0) @Max(100) opacity: number;
  @IsBoolean() locked: boolean;
}
export class SpaceDto extends RevisionDto {
  @IsString()
  @Transform(({ value }): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Length(1, 100)
  name: string;
  @IsNumber() @Min(2) @Max(500) width: number;
  @IsNumber() @Min(2) @Max(500) height: number;
  @IsBoolean() showSeats: boolean;
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => BackgroundSettings)
  background: BackgroundSettings;
}
export class ObjectDto extends RevisionDto {
  @IsIn(kinds) kind: (typeof kinds)[number];
  @IsIn(shapes) shape: (typeof shapes)[number];
  @IsString()
  @Transform(({ value }): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Length(1, 100)
  name: string;
  @IsNumber() @Min(0) @Max(500) x: number;
  @IsNumber() @Min(0) @Max(500) y: number;
  @IsNumber() @Min(0.25) @Max(500) width: number;
  @IsNumber() @Min(0.25) @Max(500) height: number;
  @IsNumber() @Min(-360) @Max(360) rotation: number;
  @IsInt() @Min(0) @Max(100) capacity: number;
}
export class AssignmentDto extends RevisionDto {
  @ValidateIf((_, v) => v !== null) @IsUUID() tableId: string | null;
  @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) @Max(100) seat:
    number | null;
}
export class TablesQuery {
  @ApiPropertyOptional() @IsOptional() @IsUUID() spaceId?: string;
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
  @ApiPropertyOptional({ default: 50, maximum: 200 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 50;
}
export class GuestSeating {
  @ApiProperty() spaceId: string;
  @ApiProperty() spaceName: string;
  @ApiProperty() tableId: string;
  @ApiProperty() tableName: string;
  @ApiProperty({ type: Number, nullable: true }) seat: number | null;
}
