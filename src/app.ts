import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import argon2 from "argon2";
import { PrismaClient, EventCategory, EventStatus, ClubRole } from "@prisma/client";
import { z } from "zod";
import {
  registerForEvent,
  cancelRegistration,
  AppError,
} from "./modules/registrations/service.js";

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function buildApp(prisma = new PrismaClient()) {
  const app = Fastify({ logger: false });
  const domain = process.env.ALLOWED_EMAIL_DOMAIN || "vitstudent.ac.in";

  await app.register(cors, {
    origin: true,
  });
  await app.register(jwt, {
    secret: process.env.JWT_ACCESS_SECRET || "dev-secret",
  });
  await app.register(swagger, {
    openapi: { info: { title: "CampusFlow API", version: "1.0.0" } },
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({ error: err.message });
    }
    if (err instanceof z.ZodError) {
      return reply.code(400).send({ error: "Validation failed", issues: err.issues });
    }
    return reply.code(500).send({ error: "Internal server error" });
  });

  const requireUser = async (req: any) => {
    try {
      await req.jwtVerify();
    } catch {
      throw new AppError(401, "Unauthorized");
    }
  };

  const requireClubRole = async (
    userId: string,
    clubId: string,
    allowed: ClubRole[]
  ) => {
    const m = await prisma.clubMembership.findUnique({
      where: { userId_clubId: { userId, clubId } },
    });
    if (!m || !allowed.includes(m.role)) {
      throw new AppError(403, "Forbidden for this club");
    }
  };

  app.get("/", async (_req, reply) => {
    return reply.redirect("/docs");
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.post("/api/v1/auth/register", async (req, reply) => {
    const body = z
      .object({
        email: z
          .string()
          .email()
          .refine(
            (e) => e.toLowerCase().endsWith("@" + domain),
            "Must use @" + domain
          ),
        regNumber: z.string().min(5).max(20),
        fullName: z.string().min(2).max(100),
        branch: z.string().min(2).max(40),
        yearOfStudy: z.number().int().min(1).max(5),
        password: z.string().min(8),
      })
      .parse(req.body);

    const passwordHash = await argon2.hash(body.password);
    const user = await prisma.user.create({
      data: {
        email: body.email.toLowerCase(),
        regNumber: body.regNumber.toUpperCase(),
        fullName: body.fullName,
        branch: body.branch,
        yearOfStudy: body.yearOfStudy,
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        regNumber: true,
        fullName: true,
        branch: true,
        yearOfStudy: true,
      },
    });
    return reply.code(201).send({ user, token: app.jwt.sign({ sub: user.id }) });
  });

  app.post("/api/v1/auth/login", async (req) => {
    const body = z
      .object({ email: z.string().email(), password: z.string() })
      .parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: body.email.toLowerCase() },
    });
    if (!user || !(await argon2.verify(user.passwordHash, body.password))) {
      throw new AppError(401, "Invalid credentials");
    }
    return {
      token: app.jwt.sign({ sub: user.id }),
      user: { id: user.id, email: user.email, fullName: user.fullName },
    };
  });

  app.get("/api/v1/events", async (req) => {
    const q = z
      .object({
        category: z.nativeEnum(EventCategory).optional(),
        clubId: z.string().optional(),
        q: z.string().optional(),
      })
      .parse(req.query);
    return prisma.event.findMany({
      where: {
        status: EventStatus.PUBLISHED,
        ...(q.category ? { category: q.category } : {}),
        ...(q.clubId ? { clubId: q.clubId } : {}),
        ...(q.q ? { title: { contains: q.q, mode: "insensitive" } } : {}),
      },
      include: { club: { select: { id: true, name: true, slug: true } } },
      orderBy: { startsAt: "asc" },
    });
  });

  app.get("/api/v1/events/:eventId", async (req: any) => {
    const event = await prisma.event.findUnique({
      where: { id: req.params.eventId },
    });
    if (!event) throw new AppError(404, "Event not found");
    if (event.status === EventStatus.DRAFT) {
      await requireUser(req);
      await requireClubRole(req.user.sub, event.clubId, [
        ClubRole.OWNER,
        ClubRole.ORGANIZER,
        ClubRole.VOLUNTEER,
      ]);
    }
    return event;
  });

  app.post("/api/v1/events", async (req: any, reply) => {
    await requireUser(req);
    const body = z
      .object({
        clubId: z.string().uuid(),
        title: z.string().min(3),
        description: z.string().min(5),
        category: z.nativeEnum(EventCategory),
        tags: z.array(z.string()).default([]),
        venue: z.string().min(2),
        startsAt: z.coerce.date(),
        endsAt: z.coerce.date(),
        registrationOpens: z.coerce.date(),
        registrationClose: z.coerce.date(),
        capacity: z.number().int().positive(),
      })
      .parse(req.body);
    await requireClubRole(req.user.sub, body.clubId, [
      ClubRole.OWNER,
      ClubRole.ORGANIZER,
    ]);
    const created = await prisma.event.create({
      data: { ...body, createdById: req.user.sub, status: EventStatus.DRAFT },
    });
    return reply.code(201).send(created);
  });

  app.post("/api/v1/events/:eventId/publish", async (req: any) => {
    await requireUser(req);
    const event = await prisma.event.findUnique({
      where: { id: req.params.eventId },
    });
    if (!event) throw new AppError(404, "Event not found");
    await requireClubRole(req.user.sub, event.clubId, [
      ClubRole.OWNER,
      ClubRole.ORGANIZER,
    ]);
    return prisma.event.update({
      where: { id: event.id },
      data: { status: EventStatus.PUBLISHED, publishedAt: new Date() },
    });
  });

  app.put("/api/v1/me/bookmarks/:eventId", async (req: any) => {
    await requireUser(req);
    return prisma.bookmark.upsert({
      where: {
        userId_eventId: { userId: req.user.sub, eventId: req.params.eventId },
      },
      update: {},
      create: { userId: req.user.sub, eventId: req.params.eventId },
    });
  });

  app.delete("/api/v1/me/bookmarks/:eventId", async (req: any) => {
    await requireUser(req);
    await prisma.bookmark.deleteMany({
      where: { userId: req.user.sub, eventId: req.params.eventId },
    });
    return { removed: true };
  });

  app.get("/api/v1/me/bookmarks", async (req: any) => {
    await requireUser(req);
    return prisma.bookmark.findMany({
      where: { userId: req.user.sub },
      include: { event: true },
    });
  });

  app.post("/api/v1/events/:eventId/registrations", async (req: any, reply) => {
    await requireUser(req);
    const reg = await registerForEvent(prisma, req.params.eventId, req.user.sub);
    return reply.code(201).send(reg);
  });

  app.delete("/api/v1/events/:eventId/registrations/me", async (req: any) => {
    await requireUser(req);
    return cancelRegistration(prisma, req.params.eventId, req.user.sub);
  });

  app.get("/api/v1/events/:eventId/registrations", async (req: any) => {
    await requireUser(req);
    const event = await prisma.event.findUnique({
      where: { id: req.params.eventId },
    });
    if (!event) throw new AppError(404, "Event not found");
    await requireClubRole(req.user.sub, event.clubId, [
      ClubRole.OWNER,
      ClubRole.ORGANIZER,
    ]);
    return prisma.registration.findMany({
      where: { eventId: event.id },
      include: {
        user: {
          select: {
            fullName: true,
            regNumber: true,
            email: true,
            branch: true,
            yearOfStudy: true,
          },
        },
      },
      orderBy: { registeredAt: "asc" },
    });
  });

  app.get("/api/v1/events/:eventId/registrations/export", async (req: any, reply) => {
    await requireUser(req);
    const event = await prisma.event.findUnique({
      where: { id: req.params.eventId },
    });
    if (!event) throw new AppError(404, "Event not found");
    await requireClubRole(req.user.sub, event.clubId, [
      ClubRole.OWNER,
      ClubRole.ORGANIZER,
    ]);
    const rows = await prisma.registration.findMany({
      where: { eventId: event.id },
      include: { user: true },
      orderBy: { registeredAt: "asc" },
    });
    const lines = [
      "ticketCode,status,regNumber,fullName,email,branch,yearOfStudy",
      ...rows.map((r) =>
        [
          r.ticketCode,
          r.status,
          r.user.regNumber,
          r.user.fullName,
          r.user.email,
          r.user.branch,
          r.user.yearOfStudy,
        ]
          .map(csvCell)
          .join(",")
      ),
    ];
    return reply
      .type("text/csv; charset=utf-8")
      .header("Content-Disposition", 'attachment; filename="registrations.csv"')
      .send(lines.join("\n") + "\n");
  });

  return app;
}
