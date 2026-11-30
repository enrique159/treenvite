import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateGuestDto, UpdateGuestDto } from './guest.dto';
import { GuestSide } from '../../common/domain.enums';

describe('Guest contact DTOs', () => {
  it('accepts omitted or blank contact details and normalizes blanks to null', async () => {
    const omitted = plainToInstance(CreateGuestDto, { name: 'Ana Pérez' });
    const blank = plainToInstance(CreateGuestDto, {
      name: 'Ana Pérez',
      email: '   ',
      phone: '',
    });

    await expect(validate(omitted)).resolves.toHaveLength(0);
    await expect(validate(blank)).resolves.toHaveLength(0);
    expect(blank.email).toBeNull();
    expect(blank.phone).toBeNull();
  });

  it('accepts and trims valid non-empty contact details', async () => {
    const dto = plainToInstance(CreateGuestDto, {
      name: 'Ana Pérez',
      email: '  ana@example.com  ',
      phone: '  6691234567  ',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.email).toBe('ana@example.com');
    expect(dto.phone).toBe('6691234567');
  });

  it.each([
    ['un correo inválido', { email: 'correo-invalido' }, 'email'],
    ['letras en el teléfono', { phone: '669ABC4567' }, 'phone'],
    ['un teléfono demasiado corto', { phone: '123456' }, 'phone'],
    ['un teléfono demasiado largo', { phone: '1234567890123456' }, 'phone'],
  ])('rejects %s', async (_case, contact, property) => {
    const dto = plainToInstance(CreateGuestDto, {
      name: 'Ana Pérez',
      ...contact,
    });

    const errors = await validate(dto);

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ property })]),
    );
  });

  it('accepts null contact details when updating a guest', async () => {
    const dto = plainToInstance(UpdateGuestDto, {
      email: null,
      phone: null,
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('accepts a guest side and normalizes whitespace in a relation', async () => {
    const dto = plainToInstance(CreateGuestDto, {
      name: 'Ana Pérez',
      invitedBySide: GuestSide.BRIDE,
      relationLabel: '  amistad   de universidad  ',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.relationLabel).toBe('amistad de universidad');
  });

  it.each(['grooms', 'Amigo/a', 'Amigo 1'])(
    'rejects invalid side or relation input: %s',
    async (value) => {
      const dto = plainToInstance(CreateGuestDto, {
        name: 'Ana Pérez',
        invitedBySide: value,
        relationLabel: value,
      });

      await expect(validate(dto)).resolves.not.toHaveLength(0);
    },
  );
});

describe('Guest avatar DTOs', () => {
  it('normalizes an avatar color and custom text', async () => {
    const dto = plainToInstance(UpdateGuestDto, {
      avatar: { color: '#21a0f0', mode: 'text', text: '  🍰MX  ' },
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.avatar).toMatchObject({
      color: '#21A0F0',
      mode: 'text',
      text: '🍰MX',
    });
  });

  it.each([
    null,
    [{ color: '#FFFFFF', mode: 'initials' }],
    { color: 'red', mode: 'initials' },
    { color: '#FFFFFF', mode: 'text' },
    { color: '#FFFFFF', mode: 'text', text: 'Cinco' },
    { color: '#FFFFFF', mode: 'icon', icon: 'unknown' },
  ])('rejects an invalid avatar: %j', async (avatar) => {
    const dto = plainToInstance(CreateGuestDto, { name: 'Ana Pérez', avatar });

    expect(await validate(dto)).toEqual([
      expect.objectContaining({ property: 'avatar' }),
    ]);
  });
});

describe('Guest companion names', () => {
  it('accepts names and empty slots in create and update requests', async () => {
    const fields = { companions: 2, companionNames: ['', 'María López'] };
    await expect(
      validate(
        plainToInstance(CreateGuestDto, { name: 'Ana Pérez', ...fields }),
      ),
    ).resolves.toHaveLength(0);
    await expect(
      validate(plainToInstance(UpdateGuestDto, fields)),
    ).resolves.toHaveLength(0);
  });

  it.each([
    ['María López'],
    [[null]],
    [['a'.repeat(161)]],
    [Array(21).fill('María López')],
  ])('rejects invalid companion names: %j', async (companionNames) => {
    const dto = plainToInstance(UpdateGuestDto, { companionNames });

    expect(await validate(dto)).toEqual([
      expect.objectContaining({ property: 'companionNames' }),
    ]);
  });
});
