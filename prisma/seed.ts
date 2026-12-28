import argon2 from "argon2";
import { PrismaClient, ClubRole, EventCategory, EventStatus } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await argon2.hash("CampusFlow123!");

  const aiden = await prisma.user.upsert({
    where: { email: "aiden.organizer@vitstudent.ac.in" },
    update: {},
    create: {
      email: "aiden.organizer@vitstudent.ac.in",
      regNumber: "23BCE0101",
      fullName: "Aiden Nair",
      branch: "CSE",
      yearOfStudy: 4,
      passwordHash,
    },
  });

  await prisma.user.upsert({
    where: { email: "harshil.2026@vitstudent.ac.in" },
    update: {},
    create: {
      email: "harshil.2026@vitstudent.ac.in",
      regNumber: "26BCE0142",
      fullName: "Harshil Verma",
      branch: "CSE",
      yearOfStudy: 1,
      passwordHash,
    },
  });

  const ieee = await prisma.club.upsert({
    where: { slug: "ieee-vit" },
    update: {},
    create: {
      slug: "ieee-vit",
      name: "IEEE VIT Student Chapter",
      description: "Technical workshops and hardware sprints.",
    },
  });

  await prisma.club.upsert({
    where: { slug: "gdg-vit" },
    update: {},
    create: {
      slug: "gdg-vit",
      name: "GDG on Campus VIT",
      description: "Cloud, Android, and AI community events.",
    },
  });

  await prisma.clubMembership.upsert({
    where: { userId_clubId: { userId: aiden.id, clubId: ieee.id } },
    update: { role: ClubRole.ORGANIZER },
    create: { userId: aiden.id, clubId: ieee.id, role: ClubRole.ORGANIZER },
  });

  const now = new Date();
  const day = 86_400_000;

  await prisma.event.createMany({
    data: [
      {
        clubId: ieee.id,
        createdById: aiden.id,
        title: "Backend APIs with Fastify and Postgres",
        description: "Hands-on workshop for first-year builders.",
        category: EventCategory.WORKSHOP,
        tags: ["backend", "postgres"],
        venue: "SJT 308",
        startsAt: new Date(now.getTime() + 3 * day),
        endsAt: new Date(now.getTime() + 3 * day + 7_200_000),
        registrationOpens: new Date(now.getTime() - day),
        registrationClose: new Date(now.getTime() + 2 * day),
        capacity: 40,
        status: EventStatus.PUBLISHED,
        publishedAt: now,
      },
      {
        clubId: ieee.id,
        createdById: aiden.id,
        title: "Docker and Linux Crash Course",
        description: "Containerize student projects cleanly.",
        category: EventCategory.WORKSHOP,
        tags: ["docker", "linux"],
        venue: "TT 412",
        startsAt: new Date(now.getTime() + 5 * day),
        endsAt: new Date(now.getTime() + 5 * day + 7_200_000),
        registrationOpens: new Date(now.getTime() - day),
        registrationClose: new Date(now.getTime() + 4 * day),
        capacity: 50,
        status: EventStatus.PUBLISHED,
        publishedAt: now,
      },
      {
        clubId: ieee.id,
        createdById: aiden.id,
        title: "Embedded Rust Lab (Draft)",
        description: "Unpublished workshop draft.",
        category: EventCategory.WORKSHOP,
        tags: ["rust", "iot"],
        venue: "PRP 210",
        startsAt: new Date(now.getTime() + 7 * day),
        endsAt: new Date(now.getTime() + 7 * day + 7_200_000),
        registrationOpens: now,
        registrationClose: new Date(now.getTime() + 6 * day),
        capacity: 25,
        status: EventStatus.DRAFT,
      },
    ],
    skipDuplicates: true,
  });
}

main().finally(() => prisma.$disconnect());
