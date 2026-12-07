import { EventRole, InvitationStatus } from '../common/domain.enums';
import { sha256 } from '../common/hash.util';
import { InvitationsService } from './invitations.service';

describe('InvitationsService', () => {
  it('sends the invitation before saving the matching token', async () => {
    const invitations = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
    };
    const mail = { sendInvitation: jest.fn().mockResolvedValue(undefined) };
    const service = new InvitationsService(
      invitations as never,
      {} as never,
      { findOne: jest.fn().mockResolvedValue({ name: 'Celebración' }) } as never,
      {} as never,
      { requireRole: jest.fn().mockResolvedValue(undefined) } as never,
      mail as never,
    );

    await service.create('owner-1', 'event-1', {
      email: ' Invitada@Example.com ',
      role: EventRole.EDITOR,
    });

    expect(mail.sendInvitation).toHaveBeenCalledWith(
      'invitada@example.com',
      'Celebración',
      expect.any(String),
      EventRole.EDITOR,
    );
    expect(mail.sendInvitation.mock.invocationCallOrder[0]).toBeLessThan(
      invitations.save.mock.invocationCallOrder[0],
    );
    const token = mail.sendInvitation.mock.calls[0][2] as string;
    expect(invitations.save).toHaveBeenCalledWith(
      expect.objectContaining({ tokenHash: sha256(token) }),
    );
  });

  it('does not save an invitation when sending the email fails', async () => {
    const invitations = { create: jest.fn(), save: jest.fn() };
    const service = new InvitationsService(
      invitations as never,
      {} as never,
      { findOne: jest.fn().mockResolvedValue({ name: 'Celebración' }) } as never,
      {} as never,
      { requireRole: jest.fn().mockResolvedValue(undefined) } as never,
      { sendInvitation: jest.fn().mockRejectedValue(new Error('SMTP')) } as never,
    );

    await expect(
      service.create('owner-1', 'event-1', {
        email: 'invitada@example.com',
        role: EventRole.EDITOR,
      }),
    ).rejects.toThrow('SMTP');
    expect(invitations.save).not.toHaveBeenCalled();
  });

  it('accepts an invitation only for the exact account email', async () => {
    const invitations = {
      findOne: jest.fn().mockResolvedValue({
        id: 'invite-1',
        eventId: 'event-1',
        email: 'invitada@example.com',
        role: EventRole.EDITOR,
        status: InvitationStatus.PENDING,
      }),
    };
    const users = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'user-1', email: 'otra@example.com' }),
    };
    const service = new InvitationsService(
      invitations as never,
      {} as never,
      {} as never,
      users as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.accept('user-1', { token: 'invitation-token' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVITATION_EMAIL_MISMATCH' }),
    });
  });
});
