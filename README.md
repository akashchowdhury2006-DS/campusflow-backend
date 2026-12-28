# CampusFlow Backend

Fastify + TypeScript + PostgreSQL (Prisma) backend for VIT Vellore event discovery, bookmarks, and atomic seat registrations.

## Tech Stack
- Node.js, TypeScript, Fastify
- PostgreSQL with Prisma 6 ORM
- Zod validation, Argon2 password hashing, JWT auth
- Swagger/OpenAPI UI at `/docs`
- Vitest integration tests

## Environment Variables
Copy `.env.example` to `.env`:
- `DATABASE_URL` - PostgreSQL connection string
- `JWT_ACCESS_SECRET` - secret used to sign JWT access tokens
- `JWT_REFRESH_SECRET` - secret reserved for refresh token signing
- `ALLOWED_EMAIL_DOMAIN` - defaults to `vitstudent.ac.in`
- `PORT` - defaults to `3000`

## Run Locally
1. `copy .env.example .env`
2. `npm install`
3. `npx prisma generate`
4. `npx prisma migrate dev --name init`
5. `npx tsx prisma/seed.ts`
6. `npx tsx watch src/server.ts`
7. Open `http://localhost:3000/docs`

## Run Tests
`npx vitest run`

## Live Deployment
- Base URL: https://onrender.com
- Swagger UI: https://onrender.com/docs
- Health Check: https://onrender.com/health
- Note: Hosted on Render Free tier (spins down after inactivity and takes ~50 seconds to wake).
 
Live API: https://onrender.com 
