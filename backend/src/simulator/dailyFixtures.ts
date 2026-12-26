export interface DailyFixtureTemplate {
  slotId: string;
  title: string;
  description: string;
  teamA: string;
  teamB: string;
  teamAPlayers: string[];
  teamBPlayers: string[];
  venue: string;
  oversPerInnings: number;
}

const TEAM_SQUADS: Record<string, string[]> = {
  India: [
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
  ],
  Australia: [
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
  ],
  England: [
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
  'South Africa': [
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
  Pakistan: [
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
  'New Zealand': [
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
  'Sri Lanka': [
    'Pathum Nissanka',
    'Kusal Mendis',
    'Kamindu Mendis',
    'Charith Asalanka',
    'Sadeera Samarawickrama',
    'Dasun Shanaka',
    'Wanindu Hasaranga',
    'Maheesh Theekshana',
    'Matheesha Pathirana',
    'Dilshan Madushanka',
    'Nuwan Thushara',
  ],
  'West Indies': [
    'Brandon King',
    'Johnson Charles',
    'Nicholas Pooran',
    'Rovman Powell',
    'Shimron Hetmyer',
    'Andre Russell',
    'Romario Shepherd',
    'Akeal Hosein',
    'Alzarri Joseph',
    'Gudakesh Motie',
    'Shamar Joseph',
  ],
  'India Women': [
    'Smriti Mandhana',
    'Shafali Verma',
    'Jemimah Rodrigues',
    'Harmanpreet Kaur',
    'Richa Ghosh',
    'Deepti Sharma',
    'Pooja Vastrakar',
    'Radha Yadav',
    'Arundhati Reddy',
    'Renuka Singh',
    'Shreyanka Patil',
  ],
  'England Women': [
    'Maia Bouchier',
    'Danni Wyatt-Hodge',
    'Alice Capsey',
    'Nat Sciver-Brunt',
    'Heather Knight',
    'Amy Jones',
    'Sophia Dunkley',
    'Sophie Ecclestone',
    'Charlie Dean',
    'Sarah Glenn',
    'Lauren Bell',
  ],
  Bangladesh: [
    'Litton Das',
    'Tanzid Hasan',
    'Najmul Hossain Shanto',
    'Towhid Hridoy',
    'Shakib Al Hasan',
    'Mahmudullah',
    'Jaker Ali',
    'Mahedi Hasan',
    'Rishad Hossain',
    'Taskin Ahmed',
    'Mustafizur Rahman',
  ],
  Zimbabwe: [
    'Brian Bennett',
    'Tadiwanashe Marumani',
    'Dion Myers',
    'Craig Ervine',
    'Sean Williams',
    'Sikandar Raza',
    'Ryan Burl',
    'Clive Madande',
    'Wellington Masakadza',
    'Richard Ngarava',
    'Blessing Muzarabani',
  ],
};

export const EXTRA_SIMULATOR_SLOT_IDS = [
  'sim-eng-sa',
  'sim-pak-nz',
  'sim-slot-3',
  'sim-slot-4',
] as const;

interface BaseFixtureTemplate {
  seriesName: string;
  teamA: string;
  teamB: string;
  teamAPlayers: string[];
  teamBPlayers: string[];
  venue: string;
}

const MATCH_FORMAT_POOL: Array<{ label: string; oversPerInnings: number }> = [
  { label: '1st ODI', oversPerInnings: 50 },
  { label: '2nd ODI', oversPerInnings: 50 },
  { label: '3rd ODI', oversPerInnings: 50 },
  { label: '4th ODI', oversPerInnings: 50 },
  { label: '5th ODI', oversPerInnings: 50 },
  { label: '1st T20I', oversPerInnings: 20 },
  { label: '2nd T20I', oversPerInnings: 20 },
  { label: '3rd T20I', oversPerInnings: 20 },
  { label: '4th T20I', oversPerInnings: 20 },
  { label: '5th T20I', oversPerInnings: 20 },
  { label: '1st Test', oversPerInnings: 90 },
  { label: '2nd Test', oversPerInnings: 90 },
  { label: '3rd Test', oversPerInnings: 90 },
  { label: '4th Test', oversPerInnings: 90 },
];

export function pickRandomMatchFormat(
  oversPerInningsFilter?: number,
): { label: string; oversPerInnings: number } {
  const candidates =
    oversPerInningsFilter !== undefined
      ? MATCH_FORMAT_POOL.filter((f) => f.oversPerInnings === oversPerInningsFilter)
      : MATCH_FORMAT_POOL;
  const pool = candidates.length > 0 ? candidates : MATCH_FORMAT_POOL;
  const index = Math.floor(Math.random() * pool.length);
  return pool[index] ?? pool[0]!;
}

const FIXTURE_POOL: BaseFixtureTemplate[] = [
  {
    seriesName: 'South Africa tour of England 2026',
    teamA: 'England',
    teamB: 'South Africa',
    teamAPlayers: TEAM_SQUADS['England']!,
    teamBPlayers: TEAM_SQUADS['South Africa']!,
    venue: 'The Oval, London',
  },
  {
    seriesName: 'New Zealand tour of Pakistan 2026',
    teamA: 'Pakistan',
    teamB: 'New Zealand',
    teamAPlayers: TEAM_SQUADS['Pakistan']!,
    teamBPlayers: TEAM_SQUADS['New Zealand']!,
    venue: 'Gaddafi Stadium, Lahore',
  },
  {
    seriesName: 'England tour of India 2026',
    teamA: 'India',
    teamB: 'England',
    teamAPlayers: TEAM_SQUADS['India']!,
    teamBPlayers: TEAM_SQUADS['England']!,
    venue: 'Wankhede Stadium, Mumbai',
  },
  {
    seriesName: 'South Africa tour of Australia 2026',
    teamA: 'Australia',
    teamB: 'South Africa',
    teamAPlayers: TEAM_SQUADS['Australia']!,
    teamBPlayers: TEAM_SQUADS['South Africa']!,
    venue: 'MCG, Melbourne',
  },
  {
    seriesName: 'Sri Lanka tour of West Indies 2026',
    teamA: 'West Indies',
    teamB: 'Sri Lanka',
    teamAPlayers: TEAM_SQUADS['West Indies']!,
    teamBPlayers: TEAM_SQUADS['Sri Lanka']!,
    venue: 'Kensington Oval, Barbados',
  },
  {
    seriesName: 'England tour of New Zealand 2026',
    teamA: 'New Zealand',
    teamB: 'England',
    teamAPlayers: TEAM_SQUADS['New Zealand']!,
    teamBPlayers: TEAM_SQUADS['England']!,
    venue: 'Eden Park, Auckland',
  },
  {
    seriesName: 'Australia tour of West Indies 2026',
    teamA: 'West Indies',
    teamB: 'Australia',
    teamAPlayers: TEAM_SQUADS['West Indies']!,
    teamBPlayers: TEAM_SQUADS['Australia']!,
    venue: 'Daren Sammy Stadium, St Lucia',
  },
  {
    seriesName: 'South Africa tour of India 2026',
    teamA: 'India',
    teamB: 'South Africa',
    teamAPlayers: TEAM_SQUADS['India']!,
    teamBPlayers: TEAM_SQUADS['South Africa']!,
    venue: 'Narendra Modi Stadium, Ahmedabad',
  },
  {
    seriesName: 'England Women tour of India 2026',
    teamA: 'India Women',
    teamB: 'England Women',
    teamAPlayers: TEAM_SQUADS['India Women']!,
    teamBPlayers: TEAM_SQUADS['England Women']!,
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
  },
  {
    seriesName: 'Zimbabwe tour of Bangladesh 2026',
    teamA: 'Bangladesh',
    teamB: 'Zimbabwe',
    teamAPlayers: TEAM_SQUADS['Bangladesh']!,
    teamBPlayers: TEAM_SQUADS['Zimbabwe']!,
    venue: 'Shere Bangla National Stadium, Dhaka',
  },
];

export function getIstDateAndSessionKey(date: Date = new Date()): {
  dateKey: string;
  session: 'morning' | 'evening';
  sessionKey: string;
} {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).format(date);
  const hour = Number.parseInt(hourStr, 10) || 0;
  const session = hour >= 5 && hour < 16 ? 'morning' : 'evening';

  return {
    dateKey,
    session,
    sessionKey: `${dateKey}-${session}`,
  };
}

/**
 * Alternates daily & morning/evening match counts between 1 and 4 extra matches
 * (so total live matches with `demo` varies naturally between 2, 3, 4, and 5).
 */
export function getActiveDailyFixtures(date: Date = new Date()): DailyFixtureTemplate[] {
  const { dateKey, session } = getIstDateAndSessionKey(date);
  const epochDays = Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000);
  const counts = session === 'morning' ? [1, 2, 1, 3, 2] : [3, 2, 4, 1, 3];
  const count = counts[((epochDays % counts.length) + counts.length) % counts.length] ?? 2;

  const startOffset =
    ((epochDays * 2 + (session === 'evening' ? 1 : 0)) % FIXTURE_POOL.length +
      FIXTURE_POOL.length) %
    FIXTURE_POOL.length;

  // `demo` always hosts India vs Australia; never schedule another live match with either team
  // or with any team already selected for another concurrent live match.
  const occupiedTeams = new Set<string>(['India', 'Australia']);
  const selected: DailyFixtureTemplate[] = [];
  for (let offset = 0; offset < FIXTURE_POOL.length && selected.length < count; offset += 1) {
    const template = FIXTURE_POOL[(startOffset + offset) % FIXTURE_POOL.length]!;
    if (occupiedTeams.has(template.teamA) || occupiedTeams.has(template.teamB)) {
      continue;
    }
    occupiedTeams.add(template.teamA);
    occupiedTeams.add(template.teamB);
    const slotId = EXTRA_SIMULATOR_SLOT_IDS[selected.length]!;
    const format = pickRandomMatchFormat();
    selected.push({
      slotId,
      title: `${template.teamA} vs ${template.teamB} — ${format.label}`,
      description: `${template.seriesName} • ${format.label}`,
      teamA: template.teamA,
      teamB: template.teamB,
      teamAPlayers: template.teamAPlayers,
      teamBPlayers: template.teamBPlayers,
      venue: template.venue,
      oversPerInnings: format.oversPerInnings,
    });
  }
  return selected;
}
