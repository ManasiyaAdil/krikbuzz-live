import 'dotenv/config';
import { PrismaClient, PlayerRole, MatchStatus, InningsStatus } from '@prisma/client';

const prisma = new PrismaClient();

interface SeedPlayer {
  name: string;
  role: PlayerRole;
  battingOrder: number;
  isCaptain?: boolean;
  isWicketkeeper?: boolean;
}

const DEMO_MATCH_ID = process.env.DEMO_MATCH_ID?.trim() || 'demo';

// Two original fictional cricket teams with original fictional players.
const TEAMS: Array<{
  name: string;
  shortName: string;
  primaryColor: string;
  players: SeedPlayer[];
}> = [
  {
    name: 'Deccan Volt',
    shortName: 'DVT',
    primaryColor: '#B9F227',
    players: [
      { name: 'Aarav Kulkarni', role: 'batter', battingOrder: 1 },
      { name: 'Rohan Deshmukh', role: 'wicketkeeper', battingOrder: 2, isWicketkeeper: true },
      { name: 'Kabir Menon', role: 'batter', battingOrder: 3, isCaptain: true },
      { name: 'Devansh Nair', role: 'all_rounder', battingOrder: 4 },
      { name: 'Tariq Siddiqui', role: 'batter', battingOrder: 5 },
      { name: 'Nikhil Verma', role: 'all_rounder', battingOrder: 6 },
      { name: 'Samarth Joshi', role: 'all_rounder', battingOrder: 7 },
      { name: 'Vikramaditya Rao', role: 'bowler', battingOrder: 8 },
      { name: 'Harshil Patel', role: 'bowler', battingOrder: 9 },
      { name: 'Pranav Reddy', role: 'bowler', battingOrder: 10 },
      { name: 'Imran Qureshi', role: 'bowler', battingOrder: 11 }
    ]
  },
  {
    name: 'Coastal Titans',
    shortName: 'CTN',
    primaryColor: '#38BDF8',
    players: [
      { name: 'Karan Malhotra', role: 'batter', battingOrder: 1 },
      { name: 'Siddharth Iyer', role: 'batter', battingOrder: 2 },
      { name: 'Zain Abbas', role: 'wicketkeeper', battingOrder: 3, isWicketkeeper: true },
      { name: 'Arjun Chatterjee', role: 'all_rounder', battingOrder: 4, isCaptain: true },
      { name: 'Yashwanth Shetty', role: 'batter', battingOrder: 5 },
      { name: 'Farhan Khan', role: 'all_rounder', battingOrder: 6 },
      { name: 'Raghav Bansal', role: 'all_rounder', battingOrder: 7 },
      { name: 'Mehtab Singh', role: 'bowler', battingOrder: 8 },
      { name: 'Deepak Krishnan', role: 'bowler', battingOrder: 9 },
      { name: 'Anirudh Pillai', role: 'bowler', battingOrder: 10 },
      { name: 'Sahil Gokhale', role: 'bowler', battingOrder: 11 }
    ]
  }
];

async function upsertTeamWithPlayers(teamData: (typeof TEAMS)[number]) {
  const team = await prisma.team.upsert({
    where: { shortName: teamData.shortName },
    update: {
      name: teamData.name,
      primaryColor: teamData.primaryColor,
      isFictional: true
    },
    create: {
      name: teamData.name,
      shortName: teamData.shortName,
      primaryColor: teamData.primaryColor,
      isFictional: true
    }
  });

  const players = [];
  for (const playerData of teamData.players) {
    const player = await prisma.player.upsert({
      where: {
        teamId_battingOrder: {
          teamId: team.id,
          battingOrder: playerData.battingOrder
        }
      },
      update: {
        name: playerData.name,
        role: playerData.role,
        isCaptain: playerData.isCaptain ?? false,
        isWicketkeeper: playerData.isWicketkeeper ?? false
      },
      create: {
        teamId: team.id,
        name: playerData.name,
        role: playerData.role,
        battingOrder: playerData.battingOrder,
        isCaptain: playerData.isCaptain ?? false,
        isWicketkeeper: playerData.isWicketkeeper ?? false
      }
    });
    players.push(player);
  }

  return { team, players };
}

async function main() {
  console.log('[seed] Seeding Krikbuzz Live base data (idempotent)...');

  const teamA = await upsertTeamWithPlayers(TEAMS[0]!);
  const teamB = await upsertTeamWithPlayers(TEAMS[1]!);

  // Upsert the mandatory demo match with exact ID "demo" without resetting currentSeq or status
  const existingMatch = await prisma.match.findUnique({ where: { id: DEMO_MATCH_ID } });

  const match = existingMatch
    ? existingMatch
    : await prisma.match.create({
        data: {
          id: DEMO_MATCH_ID,
          title: `${teamA.team.name} vs ${teamB.team.name}`,
          formatLabel: 'Simulated 5-Over Showcase',
          teamAId: teamA.team.id,
          teamBId: teamB.team.id,
          oversPerInnings: 5,
          status: MatchStatus.scheduled,
          isSimulated: true,
          currentSeq: 0
        }
      });

  // Ensure Cycle 1 exists with initial innings rows; never overwrite existing live cycles.
  const existingCycle = await prisma.matchCycle.findUnique({
    where: {
      matchId_cycleNumber: {
        matchId: match.id,
        cycleNumber: 1
      }
    }
  });

  if (!existingCycle) {
    const cycle = await prisma.matchCycle.create({
      data: {
        matchId: match.id,
        cycleNumber: 1,
        battingFirstTeamId: teamA.team.id,
        status: MatchStatus.scheduled
      }
    });

    await prisma.innings.createMany({
      data: [
        {
          matchCycleId: cycle.id,
          inningsNumber: 1,
          battingTeamId: teamA.team.id,
          bowlingTeamId: teamB.team.id,
          status: InningsStatus.pending,
          strikerId: teamA.players[0]?.id ?? null,
          nonStrikerId: teamA.players[1]?.id ?? null,
          currentBowlerId: teamB.players[10]?.id ?? null
        },
        {
          matchCycleId: cycle.id,
          inningsNumber: 2,
          battingTeamId: teamB.team.id,
          bowlingTeamId: teamA.team.id,
          status: InningsStatus.pending,
          strikerId: teamB.players[0]?.id ?? null,
          nonStrikerId: teamB.players[1]?.id ?? null,
          currentBowlerId: teamA.players[10]?.id ?? null
        }
      ],
      skipDuplicates: true
    });

    await prisma.match.update({
      where: { id: match.id },
      data: { activeCycleId: cycle.id }
    });
  }

  console.log(
    `[seed] Done. Match "${match.id}" (${teamA.team.shortName} vs ${teamB.team.shortName}) ready. No fake users, chat, or predictions seeded.`
  );
}

main()
  .catch((error: unknown) => {
    console.error('[seed] Failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
