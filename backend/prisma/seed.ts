import type { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { pathToFileURL } from 'node:url';
import { createManagedPrismaClient } from '../src/database/prisma.js';
import { logger } from '../src/utils/logger.js';

const DEMO_TEAM_A_PLAYERS = [
  'Rohit Sharma',
  'Yashasvi Jaiswal',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Rishabh Pant',
  'Hardik Pandya',
  'Ravindra Jadeja',
  'Axar Patel',
  'Kuldeep Yadav',
  'Jasprit Bumrah',
  'Arshdeep Singh',
];

const DEMO_TEAM_B_PLAYERS = [
  'Travis Head',
  'Mitchell Marsh',
  'David Warner',
  'Glenn Maxwell',
  'Marcus Stoinis',
  'Tim David',
  'Matthew Wade',
  'Pat Cummins',
  'Mitchell Starc',
  'Adam Zampa',
  'Josh Hazlewood',
];

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.match.upsert({
      where: { id: 'demo' },
      create: {
        id: 'demo',
        title: 'India vs Australia — T20 Live Demo',
        description: 'Official continuously running Krikbuzz Live demo match.',
        teamA: 'India',
        teamB: 'Australia',
        teamAPlayers: DEMO_TEAM_A_PLAYERS,
        teamBPlayers: DEMO_TEAM_B_PLAYERS,
        status: 'LIVE',
        currentInnings: 1,
        venue: 'M. Chinnaswamy Stadium, Bengaluru',
        startTime: new Date('2026-12-22T14:00:00.000Z'),
        oversPerInnings: 20,
      },
      update: {
        title: 'India vs Australia — T20 Live Demo',
        description: 'Official continuously running Krikbuzz Live demo match.',
        teamA: 'India',
        teamB: 'Australia',
        teamAPlayers: DEMO_TEAM_A_PLAYERS,
        teamBPlayers: DEMO_TEAM_B_PLAYERS,
        venue: 'M. Chinnaswamy Stadium, Bengaluru',
        oversPerInnings: 20,
      },
    });

    await tx.innings.upsert({
      where: {
        matchId_inningsNumber: {
          matchId: 'demo',
          inningsNumber: 1,
        },
      },
      create: {
        matchId: 'demo',
        inningsNumber: 1,
        battingTeam: 'India',
        bowlingTeam: 'Australia',
        status: 'IN_PROGRESS',
      },
      update: {
        battingTeam: 'India',
        bowlingTeam: 'Australia',
      },
    });

    await tx.innings.upsert({
      where: {
        matchId_inningsNumber: {
          matchId: 'demo',
          inningsNumber: 2,
        },
      },
      create: {
        matchId: 'demo',
        inningsNumber: 2,
        battingTeam: 'Australia',
        bowlingTeam: 'India',
        status: 'NOT_STARTED',
      },
      update: {
        battingTeam: 'Australia',
        bowlingTeam: 'India',
      },
    });

    const adminEmail = process.env['SEED_ADMIN_EMAIL']?.trim().toLowerCase();
    const adminPassword = process.env['SEED_ADMIN_PASSWORD'];
    const adminName = process.env['SEED_ADMIN_NAME']?.trim() || 'Krikbuzz Admin';

    if (adminEmail && adminPassword) {
      if (adminPassword.length < 12) {
        throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters long');
      }

      const passwordHash = await argon2.hash(adminPassword, {
        type: argon2.argon2id,
      });

      await tx.user.upsert({
        where: { email: adminEmail },
        create: {
          name: adminName,
          email: adminEmail,
          passwordHash,
          role: 'ADMIN',
          isActive: true,
        },
        update: {
          name: adminName,
          role: 'ADMIN',
          isActive: true,
        },
      });
    } else {
      logger.info(
        'SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set; skipping admin user creation',
      );
    }
  });
}

async function main(): Promise<void> {
  const managed = createManagedPrismaClient();
  try {
    await seedDatabase(managed.prisma);
    logger.info('Database seed completed successfully');
  } finally {
    await managed.disconnect();
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  main().catch((err) => {
    logger.error({ err }, 'Database seed failed');
    process.exit(1);
  });
}
