import { randomUUID } from "node:crypto";
import type { NotificationDto, NotificationType } from "@homecollab/shared";
import { notFound } from "../domain/errors";
import type { Repo } from "../domain/repo";
import type { NotificationRecord } from "../domain/types";
import type { Actor, ServiceDeps } from "./context";

export function toNotificationDto(n: NotificationRecord): NotificationDto {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    link: n.link,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
  };
}

export class NotificationService {
  constructor(private readonly deps: ServiceDeps) {}

  async notifyUser(
    repo: Repo,
    input: {
      userId: string;
      type: NotificationType;
      title: string;
      body: string;
      link?: string | null;
      dedupKey?: string | null;
    },
  ): Promise<void> {
    await repo.createNotification({
      id: randomUUID(),
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link ?? null,
      dedupKey: input.dedupKey ?? null,
      readAt: null,
      createdAt: this.deps.clock(),
    });
  }

  async notifyEntrepreneur(
    repo: Repo,
    entrepreneurId: string,
    input: {
      type: NotificationType;
      title: string;
      body: string;
      link?: string | null;
      dedupKey?: string | null;
    },
  ): Promise<void> {
    const e = await repo.getEntrepreneur(entrepreneurId);
    if (!e) return;
    await this.notifyUser(repo, { userId: e.userId, ...input });
  }

  async list(actor: Actor): Promise<{ notifications: NotificationDto[]; unreadCount: number }> {
    const rows = await this.deps.repo.listNotifications(actor.userId, 50);
    return {
      notifications: rows.map(toNotificationDto),
      unreadCount: rows.filter((n) => n.readAt === null).length,
    };
  }

  async markRead(actor: Actor, id: string): Promise<NotificationDto> {
    const updated = await this.deps.repo.markNotificationRead(id, actor.userId, this.deps.clock());
    if (!updated) throw notFound("Notification not found");
    return toNotificationDto(updated);
  }

  async markAllRead(actor: Actor): Promise<{ markedRead: number }> {
    const markedRead = await this.deps.repo.markAllNotificationsRead(actor.userId, this.deps.clock());
    return { markedRead };
  }
}
