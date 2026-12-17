import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepo } from "../src/domain/memoryRepo";
import { createServices } from "../src/services";
import { DEMO_ACCOUNTS, DEMO_EMAIL_DOMAIN, DEMO_PASSWORD, nextWindow, seedSyntheticData } from "../src/seed/synthetic";
import { localWeekday } from "../src/domain/availability";

const NOW = new Date("2026-12-04T10:00:00Z"); // Friday

async function seeded() {
  const repo = new MemoryRepo();
  const summary = await seedSyntheticData(repo, { now: NOW, seed: 2026 });
  const services = createServices({ repo, clock: () => NOW, jwtSecret: "test-secret-test-secret-test-secret-123", tokenTtlSeconds: 3600 });
  return { repo, services, summary };
}

describe("synthetic seed data", () => {
  it("nextWindow returns the next Tuesday 09:00-19:00 IST", () => {
    const w = nextWindow(NOW);
    assert.equal(w.start.toISOString(), "2026-12-08T03:30:00.000Z");
    assert.equal(w.end.toISOString(), "2026-12-08T13:30:00.000Z");
    assert.equal(localWeekday(w.start.getTime(), 330), 1);
    // On a Tuesday it must pick the following Tuesday, never "today".
    assert.equal(nextWindow(new Date("2026-12-08T10:00:00Z")).start.toISOString(), "2026-12-15T03:30:00.000Z");
  });

  it("everything is labeled synthetic and uses the reserved .test domain", async () => {
    const { repo, summary } = await seeded();
    assert.ok(summary.entrepreneurs >= 30);
    assert.equal(summary.demoPassword, DEMO_PASSWORD);
    for (const email of Object.values(DEMO_ACCOUNTS)) assert.ok(email.endsWith(`@${DEMO_EMAIL_DOMAIN}`));
    const bundles = await repo.listCandidateBundles({ excludeId: "", bbox: { minLat: -90, maxLat: 90, minLng: -180, maxLng: 180 } });
    assert.ok(bundles.length > 0);
    for (const b of bundles) {
      assert.equal(b.entrepreneur.isSynthetic, true);
      assert.match(b.entrepreneur.bio, /^SYNTHETIC/);
    }
    const user = await repo.findUserByEmail("synthetic.01@" + DEMO_EMAIL_DOMAIN);
    assert.ok(user);
  });

  it("is deterministic for a seed and idempotent when re-run", async () => {
    const repo = new MemoryRepo();
    const all = { minLat: -90, maxLat: 90, minLng: -180, maxLng: 180 };
    const a = await seedSyntheticData(repo, { now: NOW, seed: 7 });
    const afterFirst = (await repo.listCandidateBundles({ excludeId: "", bbox: all })).length;
    const b = await seedSyntheticData(repo, { now: NOW, seed: 7 });
    const afterSecond = (await repo.listCandidateBundles({ excludeId: "", bbox: all })).length;
    assert.deepEqual({ ...a }, { ...b });
    assert.equal(afterSecond, afterFirst); // re-seeding replaced the data instead of duplicating it
    assert.ok(afterFirst > 0 && afterFirst <= a.entrepreneurs); // opted-out entrepreneurs are not listed as candidates
  });

  it("demo accounts can sign in", async () => {
    const { services } = await seeded();
    for (const email of Object.values(DEMO_ACCOUNTS)) {
      const { me } = await services.auth.login(email, DEMO_PASSWORD);
      assert.equal(me.isSynthetic, true);
    }
  });

  it("demo walkthrough: scenario 1 recommends several partners including the demo partners; 2 finds none; 3 finds many", async () => {
    const { services } = await seeded();
    const { me } = await services.auth.login(DEMO_ACCOUNTS.requester, DEMO_PASSWORD);
    const actor = { userId: me.userId, entrepreneurId: me.entrepreneurId };
    const orders = await services.orders.list(actor);
    assert.equal(orders.length, 3);
    const byTitle = (t: string) => orders.find((o) => o.title.startsWith(t))!;

    const wedding = await services.recommendations.run(actor, byTitle("Wedding").id);
    assert.equal(wedding.status, "RECOMMENDED");
    assert.ok(wedding.recommendations.length >= 2, `got ${wedding.recommendations.length}`);
    const names = wedding.recommendations.map((r) => r.businessName);
    assert.ok(names.includes("Lakshmi's Home Kitchen"), names.join(", "));
    const lakshmiRank = wedding.recommendations.find((r) => r.businessName === "Lakshmi's Home Kitchen")!.rank;
    assert.ok(lakshmiRank <= 3, `Lakshmi ranked ${lakshmiRank}`);
    assert.ok(wedding.recommendations.every((r) => r.isSynthetic));

    const festival = await services.recommendations.run(actor, byTitle("Festival").id);
    assert.equal(festival.status, "NO_SUITABLE_COLLABORATOR");
    assert.ok(festival.diagnostics.rejectedByReason.CAPACITY > 0);

    const cupcakes = await services.recommendations.run(actor, byTitle("Birthday").id);
    assert.equal(cupcakes.status, "RECOMMENDED");
    assert.ok(cupcakes.recommendations.length > wedding.recommendations.length - 1);
  });
});
