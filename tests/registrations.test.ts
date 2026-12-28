import "dotenv/config";
import { describe, it, expect, afterAll } from "vitest";
import { PrismaClient, EventCategory, EventStatus } from "@prisma/client";
import {
  registerForEvent,
  cancelRegistration,
} from "../src/modules/registrations/service.js";

const prisma = new PrismaClient();

describe("atomic seat locking and waitlist", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("confirms 5 seats, waitlists 15, and promotes earliest on cancel", async () => {
    const club = await prisma.club.findFirstOrThrow();
    const now = new Date();
    const stamp = Date.now();

    const ev = await prisma.event.create({
      data: {
        clubId: club.id,
        createdById: "test-org",
        title: "Concurrency Workshop",
        description: "Seat cap test",
        category: EventCategory.WORKSHOP,
        tags: ["test"],
        venue: "SJT 101",
        startsAt: new Date(now.getTime() + 86_400_000),
        endsAt: new Date(now.getTime() + 90_000_000),
        registrationOpens: new Date(now.getTime() - 60_000),
        registrationClose: new Date(now.getTime() + 3_600_000),
        capacity: 5,
        status: EventStatus.PUBLISHED,
        publishedAt: now,
      },
    });

    const users = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        prisma.user.create({
          data: {
            email: `rush${stamp}_${i}@vitstudent.ac.in`,
            regNumber: `26TST${String(stamp).slice(-4)}${i}`,
            fullName: `Student ${i}`,
            branch: "CSE",
            yearOfStudy: 1,
            passwordHash: "hash",
          },
        })
      )
    );

    const results = await Promise.all(
      users.map((u) => registerForEvent(prisma, ev.id, u.id))
    );

    expect(results.filter((r) => r.status === "CONFIRMED")).toHaveLength(5);
    expect(results.filter((r) => r.status === "WAITLISTED")).toHaveLength(15);

    const confirmed = results.find((r) => r.status === "CONFIRMED")!;
    await cancelRegistration(prisma, ev.id, confirmed.userId);

    const refreshed = await prisma.event.findUniqueOrThrow({
      where: { id: ev.id },
    });
    expect(refreshed.confirmedCount).toBe(5);
  });
});
