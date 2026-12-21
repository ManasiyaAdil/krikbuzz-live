import { ModerationStatus, type PrismaClient } from '@prisma/client';
import { Errors } from '../utils/errors';

export interface PublicChatMessageDTO {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: string;
}

export interface ChatRepository {
  matchExists(matchId: string): Promise<boolean>;
  createApprovedMessage(params: {
    matchId: string;
    userId: string;
    text: string;
  }): Promise<PublicChatMessageDTO>;
  listApprovedMessages(params: {
    matchId: string;
    limit: number;
    before?: string;
  }): Promise<{ messages: PublicChatMessageDTO[]; nextCursor: string | null }>;
}

export class PrismaChatRepository implements ChatRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async matchExists(matchId: string): Promise<boolean> {
    const row = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true }
    });
    return Boolean(row);
  }

  async createApprovedMessage(params: {
    matchId: string;
    userId: string;
    text: string;
  }): Promise<PublicChatMessageDTO> {
    // Only approved messages are EVER inserted into public chat history.
    const created = await this.prisma.chatMessage.create({
      data: {
        matchId: params.matchId,
        userId: params.userId,
        text: params.text,
        moderationStatus: ModerationStatus.approved
      },
      select: {
        id: true,
        matchId: true,
        userId: true,
        text: true,
        createdAt: true,
        user: {
          select: { name: true }
        }
      }
    });

    return {
      id: created.id,
      matchId: created.matchId,
      userId: created.userId,
      name: created.user.name,
      text: created.text,
      createdAt: created.createdAt.toISOString()
    };
  }

  async listApprovedMessages(params: {
    matchId: string;
    limit: number;
    before?: string;
  }): Promise<{ messages: PublicChatMessageDTO[]; nextCursor: string | null }> {
    const exists = await this.matchExists(params.matchId);
    if (!exists) {
      throw Errors.notFound(`Match "${params.matchId}" not found`);
    }

    let beforeFilter: { createdAt: { lt: Date } } | { OR: Array<{ createdAt: { lt: Date } } | { createdAt: Date; id: { lt: string } }> } | undefined;
    if (params.before) {
      const anchor = await this.prisma.chatMessage.findFirst({
        where: { id: params.before, matchId: params.matchId },
        select: { id: true, createdAt: true }
      });
      if (!anchor) {
        throw Errors.badRequest('Invalid chat pagination cursor');
      }
      beforeFilter = {
        OR: [
          { createdAt: { lt: anchor.createdAt } },
          { createdAt: anchor.createdAt, id: { lt: anchor.id } }
        ]
      };
    }

    // Fetch newest first with +1 sentinel to determine nextCursor, then reverse into ascending chat order.
    const rows = await this.prisma.chatMessage.findMany({
      where: {
        matchId: params.matchId,
        moderationStatus: ModerationStatus.approved,
        ...(beforeFilter ?? {})
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: params.limit + 1,
      select: {
        id: true,
        matchId: true,
        userId: true,
        text: true,
        createdAt: true,
        user: {
          select: { name: true }
        }
      }
    });

    const hasMore = rows.length > params.limit;
    const page = hasMore ? rows.slice(0, params.limit) : rows;
    const nextCursor = hasMore ? page[page.length - 1]!.id : null;

    const messages: PublicChatMessageDTO[] = page.reverse().map((r) => ({
      id: r.id,
      matchId: r.matchId,
      userId: r.userId,
      name: r.user.name,
      text: r.text,
      createdAt: r.createdAt.toISOString()
    }));

    return { messages, nextCursor };
  }
}
