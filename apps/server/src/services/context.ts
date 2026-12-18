import type { EmailSender } from "../auth/mailer";
import type { Repo } from "../domain/repo";

export interface ServiceDeps {
  repo: Repo;
  clock: () => Date;
  jwtSecret: string;
  tokenTtlSeconds: number;
  mailer?: EmailSender;
  appUrl?: string;
}

/** The authenticated caller. Every service method that touches user data takes one. */
export interface Actor {
  userId: string;
  entrepreneurId: string;
}
