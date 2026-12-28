import crypto from "node:crypto";
import { PrismaClient, RegistrationStatus } from "@prisma/client";

export class AppError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
  }
}

export async function registerForEvent(
  prisma: PrismaClient,
  eventId: string,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        status: string;
        capacity: number;
        confirmedCount: number;
        registrationOpens: Date;
        registrationClose: Date;
      }>
    >`
      SELECT id, status, capacity, "confirmedCount",
             "registrationOpens", "registrationClose"
      FROM "Event"
      WHERE id = ${eventId}
      FOR UPDATE
    `;

    const event = locked[0];
    if (!event || event.status !== "PUBLISHED") {
      throw new AppError(404, "Published event not found");
    }

    const now = new Date();
    if (now < event.registrationOpens || now > event.registrationClose) {
      throw new AppError(409, "Registration window is closed");
    }

    const existing = await tx.registration.findUnique({
      where: { eventId_userId: { eventId, userId } },
    });

    if (
      existing &&
      (existing.status === RegistrationStatus.CONFIRMED ||
        existing.status === RegistrationStatus.WAITLISTED ||
        existing.status === RegistrationStatus.CHECKED_IN)
    ) {
      return existing;
    }

    const hasSeat = event.confirmedCount < event.capacity;
    const nextStatus = hasSeat
      ? RegistrationStatus.CONFIRMED
      : RegistrationStatus.WAITLISTED;

    if (hasSeat) {
      await tx.event.update({
        where: { id: eventId },
        data: { confirmedCount: { increment: 1 } },
      });
    }

    const ticketCode = `CF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    if (existing) {
      return tx.registration.update({
        where: { id: existing.id },
        data: { status: nextStatus, registeredAt: now, checkedInAt: null },
      });
    }

    return tx.registration.create({
      data: { eventId, userId, status: nextStatus, ticketCode },
    });
  });
}

export async function cancelRegistration(
  prisma: PrismaClient,
  eventId: string,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;

    const existing = await tx.registration.findUnique({
      where: { eventId_userId: { eventId, userId } },
    });
    if (!existing || existing.status === RegistrationStatus.CANCELLED) {
      throw new AppError(404, "Active registration not found");
    }
    if (existing.status === RegistrationStatus.CHECKED_IN) {
      throw new AppError(409, "Cannot cancel after check-in");
    }

    const wasConfirmed = existing.status === RegistrationStatus.CONFIRMED;

    await tx.registration.update({
      where: { id: existing.id },
      data: { status: RegistrationStatus.CANCELLED },
    });

    if (wasConfirmed) {
      const nextInLine = await tx.registration.findFirst({
        where: { eventId, status: RegistrationStatus.WAITLISTED },
        orderBy: { registeredAt: "asc" },
      });

      if (nextInLine) {
        await tx.registration.update({
          where: { id: nextInLine.id },
          data: { status: RegistrationStatus.CONFIRMED },
        });
      } else {
        await tx.event.update({
          where: { id: eventId },
          data: { confirmedCount: { decrement: 1 } },
        });
      }
    }

    return { cancelled: true };
  });
}
