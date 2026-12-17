import { randomUUID } from "node:crypto";
import type { MeDto } from "@homecollab/shared";
import { hashPassword, verifyPassword } from "../auth/password";
import { signToken } from "../auth/token";
import { conflict, unauthenticated } from "../domain/errors";
import { UniqueViolationError } from "../domain/repo";
import type { EntrepreneurRecord, UserRecord } from "../domain/types";
import type { ServiceDeps } from "./context";

export interface RegisterInput {
  email: string;
  password: string;
  businessName: string;
  ownerName: string;
  city: string;
  lat: number;
  lng: number;
  capacityUnits: number;
}

let dummyHash: Promise<string> | undefined;

export class AuthService {
  constructor(private readonly deps: ServiceDeps) {}

  async register(input: RegisterInput): Promise<{ token: string; me: MeDto }> {
    const { repo, clock } = this.deps;
    const now = clock();
    const email = input.email.trim().toLowerCase();
    if (await repo.findUserByEmail(email)) throw conflict("An account with this email already exists");

    const user: UserRecord = { id: randomUUID(), email, passwordHash: await hashPassword(input.password), createdAt: now };
    const entrepreneur: EntrepreneurRecord = {
      id: randomUUID(),
      userId: user.id,
      businessName: input.businessName.trim(),
      ownerName: input.ownerName.trim(),
      bio: "",
      city: input.city.trim(),
      lat: input.lat,
      lng: input.lng,
      utcOffsetMinutes: 330,
      capacityUnits: input.capacityUnits,
      committedUnits: 0,
      openToCollab: true,
      declaredExperienceOrders: 0,
      isSynthetic: false,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await repo.createUserWithProfile(user, entrepreneur);
    } catch (err) {
      if (err instanceof UniqueViolationError && err.constraint === "email") throw conflict("An account with this email already exists");
      throw err;
    }
    return { token: this.issueToken(user, entrepreneur), me: this.toMe(user, entrepreneur) };
  }

  async login(emailRaw: string, password: string): Promise<{ token: string; me: MeDto }> {
    const { repo } = this.deps;
    const user = await repo.findUserByEmail(emailRaw.trim().toLowerCase());
    // Always do one hash verification so that unknown emails and wrong passwords take similar time.
    dummyHash ??= hashPassword("not-a-real-password");
    const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
    if (!user || !ok) throw unauthenticated("Invalid email or password");
    const entrepreneur = await this.entrepreneurOfUser(user.id);
    return { token: this.issueToken(user, entrepreneur), me: this.toMe(user, entrepreneur) };
  }

  async me(userId: string, entrepreneurId: string): Promise<MeDto> {
    const user = await this.deps.repo.getUserById(userId);
    const entrepreneur = await this.deps.repo.getEntrepreneur(entrepreneurId);
    if (!user || !entrepreneur || entrepreneur.userId !== user.id) throw unauthenticated("Your session is no longer valid");
    return this.toMe(user, entrepreneur);
  }

  private async entrepreneurOfUser(userId: string): Promise<EntrepreneurRecord> {
    // Profiles are created together with users, so a missing profile is a data-integrity problem.
    const e = await this.deps.repo.getEntrepreneurByUserId(userId);
    if (!e) throw new Error(`user ${userId} has no entrepreneur profile`);
    return e;
  }

  private issueToken(user: UserRecord, e: EntrepreneurRecord): string {
    return signToken({ sub: user.id, eid: e.id }, this.deps.jwtSecret, this.deps.tokenTtlSeconds, this.deps.clock().getTime());
  }

  private toMe(user: UserRecord, e: EntrepreneurRecord): MeDto {
    return { userId: user.id, entrepreneurId: e.id, email: user.email, businessName: e.businessName, ownerName: e.ownerName, isSynthetic: e.isSynthetic };
  }
}
