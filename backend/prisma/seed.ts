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
        title: 'India vs Australia — 1st T20I',
        description: 'Australia tour of India 2026 • 1st T20I',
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
        title: 'India vs Australia — 1st T20I',
        description: 'Australia tour of India 2026 • 1st T20I',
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

    const extraSimMatches = [
      {
        id: 'sim-eng-sa',
        title: 'England vs South Africa — 2nd T20I',
        description: 'Live simulated international T20I stream.',
        teamA: 'England',
        teamB: 'South Africa',
        teamAPlayers: [
          'Phil Salt',
          'Jos Buttler',
          'Will Jacks',
          'Jonny Bairstow',
          'Harry Brook',
          'Liam Livingstone',
          'Moeen Ali',
          'Sam Curran',
          'Jofra Archer',
          'Adil Rashid',
          'Mark Wood',
        ],
        teamBPlayers: [
          'Quinton de Kock',
          'Reeza Hendricks',
          'Aiden Markram',
          'Tristan Stubbs',
          'Heinrich Klaasen',
          'David Miller',
          'Marco Jansen',
          'Keshav Maharaj',
          'Kagiso Rabada',
          'Anrich Nortje',
          'Tabraiz Shamsi',
        ],
        venue: 'The Oval, London',
        startTime: new Date('2026-12-24T17:30:00.000Z'),
      },
      {
        id: 'sim-pak-nz',
        title: 'Pakistan vs New Zealand — 3rd T20I',
        description: 'Live simulated international T20I stream.',
        teamA: 'Pakistan',
        teamB: 'New Zealand',
        teamAPlayers: [
          'Saim Ayub',
          'Mohammad Rizwan',
          'Babar Azam',
          'Fakhar Zaman',
          'Iftikhar Ahmed',
          'Shadab Khan',
          'Imad Wasim',
          'Shaheen Afridi',
          'Naseem Shah',
          'Haris Rauf',
          'Abrar Ahmed',
        ],
        teamBPlayers: [
          'Finn Allen',
          'Devon Conway',
          'Kane Williamson',
          'Daryl Mitchell',
          'Glenn Phillips',
          'Mark Chapman',
          'Mitchell Santner',
          'Ish Sodhi',
          'Tim Southee',
          'Lockie Ferguson',
          'Trent Boult',
        ],
        venue: 'Gaddafi Stadium, Lahore',
        startTime: new Date('2026-12-24T18:00:00.000Z'),
      },
    ];

    for (const sim of extraSimMatches) {
      await tx.match.upsert({
        where: { id: sim.id },
        create: {
          id: sim.id,
          title: sim.title,
          description: sim.description,
          teamA: sim.teamA,
          teamB: sim.teamB,
          teamAPlayers: sim.teamAPlayers,
          teamBPlayers: sim.teamBPlayers,
          status: 'LIVE',
          source: 'SIMULATOR',
          currentInnings: 1,
          venue: sim.venue,
          startTime: sim.startTime,
          oversPerInnings: 20,
        },
        update: {
          title: sim.title,
          description: sim.description,
          teamA: sim.teamA,
          teamB: sim.teamB,
          teamAPlayers: sim.teamAPlayers,
          teamBPlayers: sim.teamBPlayers,
          venue: sim.venue,
          oversPerInnings: 20,
        },
      });

      await tx.innings.upsert({
        where: { matchId_inningsNumber: { matchId: sim.id, inningsNumber: 1 } },
        create: {
          matchId: sim.id,
          inningsNumber: 1,
          battingTeam: sim.teamA,
          bowlingTeam: sim.teamB,
          status: 'IN_PROGRESS',
        },
        update: { battingTeam: sim.teamA, bowlingTeam: sim.teamB },
      });

      await tx.innings.upsert({
        where: { matchId_inningsNumber: { matchId: sim.id, inningsNumber: 2 } },
        create: {
          matchId: sim.id,
          inningsNumber: 2,
          battingTeam: sim.teamB,
          bowlingTeam: sim.teamA,
          status: 'NOT_STARTED',
        },
        update: { battingTeam: sim.teamB, bowlingTeam: sim.teamA },
      });
    }

    const upcomingTours = [
      {
        id: 'sched-wi-sl-3t20',
        title: 'West Indies vs Sri Lanka — 3rd T20I',
        description: 'Sri Lanka tour of West Indies 2026',
        teamA: 'West Indies',
        teamB: 'Sri Lanka',
        venue: 'Brian Lara Stadium, Tarouba',
        startTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
      {
        id: 'sched-ind-eng-2t20',
        title: 'India vs England — 2nd T20I',
        description: 'England tour of India 2026',
        teamA: 'India',
        teamB: 'England',
        venue: 'MA Chidambaram Stadium, Chennai',
        startTime: new Date(Date.now() + 48 * 60 * 60 * 1000),
      },
      {
        id: 'sched-aus-sa-3t20',
        title: 'Australia vs South Africa — 3rd T20I',
        description: 'South Africa tour of Australia 2026',
        teamA: 'Australia',
        teamB: 'South Africa',
        venue: 'Adelaide Oval, Adelaide',
        startTime: new Date(Date.now() + 72 * 60 * 60 * 1000),
      },
    ];

    for (const sched of upcomingTours) {
      await tx.match.upsert({
        where: { id: sched.id },
        create: {
          id: sched.id,
          title: sched.title,
          description: sched.description,
          teamA: sched.teamA,
          teamB: sched.teamB,
          status: 'SCHEDULED',
          source: 'SIMULATOR',
          currentInnings: 1,
          venue: sched.venue,
          startTime: sched.startTime,
          oversPerInnings: 20,
        },
        update: {
          title: sched.title,
          description: sched.description,
          venue: sched.venue,
          startTime: sched.startTime,
        },
      });
    }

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
