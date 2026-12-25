import type {
  LeaderboardPreviewRow,
  MatchCardData,
  NewsHighlightItem,
  PlayerCardData,
  SeriesOverviewItem,
} from '@/types/cricket';

export interface DemoBattingRow {
  batter: string;
  dismissal: string;
  r: number;
  b: number;
  fours: number;
  sixes: number;
  sr: string;
  isNotOut?: boolean;
  isStriker?: boolean;
}

export interface DemoBowlingRow {
  bowler: string;
  o: string;
  m: number;
  r: number;
  w: number;
  eco: string;
}

export interface DemoCommentaryItem {
  seq: number;
  overBall: string;
  outcome: string;
  runs: number;
  isBoundary: boolean;
  isWicket: boolean;
  isExtra?: boolean;
  title: string;
  text: string;
  aiCommentary?: string;
}

export interface DemoLiveSituation {
  target: number;
  runsRequired: number;
  ballsRemaining: number;
  crr: string;
  rrr: string;
  partnership: string;
  currentOverLabel: string;
  recentBalls: Array<{ label: string; kind: 'dot' | 'run' | 'boundary' | 'wicket' | 'extra' }>;
  striker: { name: string; r: number; b: number; fours: number; sixes: number; sr: string };
  nonStriker: { name: string; r: number; b: number; fours: number; sixes: number; sr: string };
  bowler: { name: string; o: string; m: number; r: number; w: number; eco: string };
}

export interface DemoSquadPlayer {
  name: string;
  role: string;
  shortRole: string;
  initials: string;
  isCaptain?: boolean;
  isKeeper?: boolean;
}

/**
 * Realistic demonstration content for Krikbuzz Live UI.
 * Connects to the real `/api/matches/demo` and `/api/matches/:id` endpoints when available.
 */
export const DEMO_FEATURED_MATCH: MatchCardData = {
  id: 'demo',
  title: 'IND vs AUS — 2nd T20I',
  tournament: 'India vs Australia T20I Series',
  venue: 'M. Chinnaswamy Stadium, Bengaluru',
  status: 'LIVE',
  teamA: { name: 'India', shortName: 'IND', score: '186/4', overs: '18.2' },
  teamB: { name: 'Australia', shortName: 'AUS', score: '174/7', overs: '20.0' },
  situation: 'IND need 13 runs in 10 balls',
  isDemoContent: true,
};

export const DEMO_UPCOMING_MATCHES: MatchCardData[] = [
  {
    id: 'demo-upcoming-1',
    title: 'WI vs ENG — 3rd ODI',
    tournament: '3rd ODI • Kensington Oval',
    venue: 'Bridgetown, Barbados',
    status: 'SCHEDULED',
    teamA: { name: 'West Indies', shortName: 'WI' },
    teamB: { name: 'England', shortName: 'ENG' },
    situation: 'Starts Today • 7:00 PM IST',
    startTime: 'Today • 7:00 PM',
    isDemoContent: true,
  },
  {
    id: 'demo-upcoming-2',
    title: 'IND vs SA — 1st T20I',
    tournament: '1st T20I • Durban',
    venue: 'Kingsmead, Durban',
    status: 'SCHEDULED',
    teamA: { name: 'India', shortName: 'IND' },
    teamB: { name: 'South Africa', shortName: 'SA' },
    situation: 'Tomorrow • 8:30 PM IST',
    startTime: 'Tomorrow • 8:30 PM',
    isDemoContent: true,
  },
  {
    id: 'demo-upcoming-3',
    title: 'AUS vs NZ — 2nd T20I',
    tournament: '2nd T20I • Melbourne',
    venue: 'MCG, Melbourne',
    status: 'SCHEDULED',
    teamA: { name: 'Australia', shortName: 'AUS' },
    teamB: { name: 'New Zealand', shortName: 'NZ' },
    situation: 'Sat • 1:45 PM IST',
    startTime: 'Sat • 1:45 PM',
    isDemoContent: true,
  },
];

export const DEMO_RECENT_RESULTS: MatchCardData[] = [
  {
    id: 'demo-result-1',
    title: 'IND vs SL — 1st T20I',
    tournament: 'Asia T20 Cup',
    venue: 'Wankhede Stadium, Mumbai',
    status: 'COMPLETED',
    teamA: { name: 'India', shortName: 'IND', score: '160-6', overs: '20.0' },
    teamB: { name: 'Sri Lanka', shortName: 'SRL', score: '159-8', overs: '20.0' },
    situation: 'India won by 1 run',
    isDemoContent: true,
  },
];

export type PlayerRoleCategory = 'Batter' | 'Bowler' | 'All-rounder' | 'Wicketkeeper';
export type CricketFormat = 'Test' | 'ODI' | 'T20';

export interface FormatStats {
  matches: number;
  runs: number;
  battingAvg: string;
  strikeRate: string;
  hundreds: number;
  fifties: number;
  wickets: number;
  economy: string;
  bestBowling: string;
}

export interface PlayerRecentPerformance {
  opponent: string;
  format: CricketFormat;
  summary: string;
  venue: string;
}

export interface PlayerMatchHistoryRow {
  match: string;
  format: CricketFormat;
  date: string;
  performance: string;
}

export interface DemoPlayerProfile extends PlayerCardData {
  team: string;
  roleCategory: PlayerRoleCategory;
  dateOfBirth: string;
  birthPlace: string;
  formats: Record<CricketFormat, FormatStats>;
  recentPerformances: PlayerRecentPerformance[];
  matchHistory: PlayerMatchHistoryRow[];
}

export const DEMO_PLAYER_PROFILES: DemoPlayerProfile[] = [
  {
    id: 'virat-kohli',
    name: 'Virat Kohli',
    country: 'India',
    team: 'India',
    role: 'Batter',
    roleCategory: 'Batter',
    imageUrl: '/images/player-portrait-blue.jpg',
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm medium',
    dateOfBirth: '5 Nov 1988',
    birthPlace: 'Delhi, India',
    isDemoContent: true,
    formats: {
      Test: { matches: 118, runs: 9040, battingAvg: '47.8', strikeRate: '55.6', hundreds: 29, fifties: 31, wickets: 0, economy: '—', bestBowling: '—' },
      ODI: { matches: 295, runs: 13906, battingAvg: '58.1', strikeRate: '93.5', hundreds: 50, fifties: 72, wickets: 5, economy: '6.22', bestBowling: '1/13' },
      T20: { matches: 125, runs: 4188, battingAvg: '48.7', strikeRate: '137.0', hundreds: 1, fifties: 38, wickets: 4, economy: '8.05', bestBowling: '1/13' },
    },
    recentPerformances: [
      { opponent: 'vs Australia', format: 'T20', summary: '58* (34b, 6x4, 2x6)', venue: 'Bengaluru' },
      { opponent: 'vs South Africa', format: 'T20', summary: '76 (59b, 6x4, 2x6)', venue: 'Bridgetown' },
      { opponent: 'vs New Zealand', format: 'Test', summary: '70 (102b, 8x4, 1x6)', venue: 'Bengaluru' },
    ],
    matchHistory: [
      { match: 'IND vs AUS, 2nd T20I', format: 'T20', date: 'Sample', performance: '58* (34)' },
      { match: 'IND vs SA, Final', format: 'T20', date: 'Sample', performance: '76 (59)' },
      { match: 'IND vs ENG, 2nd ODI', format: 'ODI', date: 'Sample', performance: '52 (55)' },
    ],
  },
  {
    id: 'rohit-sharma',
    name: 'Rohit Sharma',
    country: 'India',
    team: 'India',
    role: 'Batter',
    roleCategory: 'Batter',
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm offbreak',
    dateOfBirth: '30 Apr 1987',
    birthPlace: 'Nagpur, India',
    isDemoContent: true,
    formats: {
      Test: { matches: 64, runs: 4270, battingAvg: '42.3', strikeRate: '57.1', hundreds: 12, fifties: 18, wickets: 2, economy: '3.60', bestBowling: '1/26' },
      ODI: { matches: 265, runs: 10866, battingAvg: '49.1', strikeRate: '92.4', hundreds: 31, fifties: 57, wickets: 9, economy: '5.23', bestBowling: '2/27' },
      T20: { matches: 159, runs: 4231, battingAvg: '32.0', strikeRate: '140.9', hundreds: 5, fifties: 32, wickets: 1, economy: '9.10', bestBowling: '1/22' },
    },
    recentPerformances: [
      { opponent: 'vs Australia', format: 'T20', summary: '46 (28b, 5x4, 2x6)', venue: 'Bengaluru' },
      { opponent: 'vs England', format: 'T20', summary: '57 (39b, 6x4, 2x6)', venue: 'Providence' },
      { opponent: 'vs Sri Lanka', format: 'ODI', summary: '64 (44b, 5x4, 4x6)', venue: 'Colombo' },
    ],
    matchHistory: [
      { match: 'IND vs AUS, 2nd T20I', format: 'T20', date: 'Sample', performance: '46 (28)' },
      { match: 'IND vs ENG, Semi-Final', format: 'T20', date: 'Sample', performance: '57 (39)' },
      { match: 'IND vs SL, 2nd ODI', format: 'ODI', date: 'Sample', performance: '64 (44)' },
    ],
  },
  {
    id: 'jasprit-bumrah',
    name: 'Jasprit Bumrah',
    country: 'India',
    team: 'India',
    role: 'Bowler',
    roleCategory: 'Bowler',
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm fast',
    dateOfBirth: '6 Dec 1993',
    birthPlace: 'Ahmedabad, India',
    isDemoContent: true,
    formats: {
      Test: { matches: 40, runs: 256, battingAvg: '7.1', strikeRate: '44.5', hundreds: 0, fifties: 0, wickets: 181, economy: '2.76', bestBowling: '6/27' },
      ODI: { matches: 89, runs: 91, battingAvg: '7.5', strikeRate: '68.4', hundreds: 0, fifties: 0, wickets: 149, economy: '4.59', bestBowling: '6/19' },
      T20: { matches: 70, runs: 8, battingAvg: '2.6', strikeRate: '61.5', hundreds: 0, fifties: 0, wickets: 89, economy: '6.27', bestBowling: '3/7' },
    },
    recentPerformances: [
      { opponent: 'vs South Africa', format: 'T20', summary: '2/18 (4.0 ov)', venue: 'Bridgetown' },
      { opponent: 'vs Australia', format: 'Test', summary: '5/30 (18.0 ov)', venue: 'Perth' },
      { opponent: 'vs England', format: 'T20', summary: '2/12 (2.4 ov)', venue: 'Providence' },
    ],
    matchHistory: [
      { match: 'IND vs SA, Final', format: 'T20', date: 'Sample', performance: '2/18 (4.0)' },
      { match: 'AUS vs IND, 1st Test', format: 'Test', date: 'Sample', performance: '8/72 Match' },
      { match: 'IND vs ENG, Semi-Final', format: 'T20', date: 'Sample', performance: '2/12 (2.4)' },
    ],
  },
  {
    id: 'hardik-pandya',
    name: 'Hardik Pandya',
    country: 'India',
    team: 'India',
    role: 'All-rounder',
    roleCategory: 'All-rounder',
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm fast-medium',
    dateOfBirth: '11 Oct 1993',
    birthPlace: 'Surat, India',
    isDemoContent: true,
    formats: {
      Test: { matches: 11, runs: 532, battingAvg: '31.3', strikeRate: '73.9', hundreds: 1, fifties: 4, wickets: 17, economy: '3.38', bestBowling: '5/28' },
      ODI: { matches: 86, runs: 1769, battingAvg: '34.0', strikeRate: '110.3', hundreds: 0, fifties: 11, wickets: 84, economy: '5.55', bestBowling: '4/24' },
      T20: { matches: 109, runs: 1700, battingAvg: '27.8', strikeRate: '146.9', hundreds: 0, fifties: 4, wickets: 89, economy: '8.18', bestBowling: '4/16' },
    },
    recentPerformances: [
      { opponent: 'vs South Africa', format: 'T20', summary: '3/20 & 5*', venue: 'Bridgetown' },
      { opponent: 'vs Bangladesh', format: 'T20', summary: '50* (27) & 1/32', venue: 'North Sound' },
      { opponent: 'vs Australia', format: 'T20', summary: '16 (8b, 1x4, 1x6)', venue: 'Bengaluru' },
    ],
    matchHistory: [
      { match: 'IND vs AUS, 2nd T20I', format: 'T20', date: 'Sample', performance: '16 (8)' },
      { match: 'IND vs SA, Final', format: 'T20', date: 'Sample', performance: '3/20 (3.0)' },
      { match: 'IND vs BAN, Super 8', format: 'T20', date: 'Sample', performance: '50* & 1/32' },
    ],
  },
  {
    id: 'pat-cummins',
    name: 'Pat Cummins',
    country: 'Australia',
    team: 'Australia',
    role: 'Bowler',
    roleCategory: 'Bowler',
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm fast',
    dateOfBirth: '8 May 1993',
    birthPlace: 'Westmead, Australia',
    isDemoContent: true,
    formats: {
      Test: { matches: 63, runs: 1300, battingAvg: '16.8', strikeRate: '53.2', hundreds: 0, fifties: 3, wickets: 274, economy: '2.91', bestBowling: '6/23' },
      ODI: { matches: 90, runs: 515, battingAvg: '15.1', strikeRate: '84.4', hundreds: 0, fifties: 0, wickets: 143, economy: '5.26', bestBowling: '5/70' },
      T20: { matches: 57, runs: 158, battingAvg: '11.2', strikeRate: '119.7', hundreds: 0, fifties: 0, wickets: 66, economy: '7.42', bestBowling: '3/15' },
    },
    recentPerformances: [
      { opponent: 'vs India', format: 'T20', summary: '1/38 (4.0 ov)', venue: 'Bengaluru' },
      { opponent: 'vs Afghanistan', format: 'T20', summary: '3/28 (4.0 ov)', venue: 'Kingstown' },
      { opponent: 'vs Bangladesh', format: 'T20', summary: '3/29 (4.0 ov)', venue: 'North Sound' },
    ],
    matchHistory: [
      { match: 'IND vs AUS, 2nd T20I', format: 'T20', date: 'Sample', performance: '1/38 (4.0)' },
      { match: 'AUS vs AFG, Super 8', format: 'T20', date: 'Sample', performance: '3/28 (4.0)' },
      { match: 'AUS vs BAN, Super 8', format: 'T20', date: 'Sample', performance: '3/29 (4.0)' },
    ],
  },
  {
    id: 'jos-buttler',
    name: 'Jos Buttler',
    country: 'England',
    team: 'England',
    role: 'Wicketkeeper',
    roleCategory: 'Wicketkeeper',
    battingStyle: 'Right-hand bat',
    bowlingStyle: '—',
    dateOfBirth: '8 Sep 1990',
    birthPlace: 'Taunton, England',
    isDemoContent: true,
    formats: {
      Test: { matches: 57, runs: 2907, battingAvg: '31.9', strikeRate: '53.5', hundreds: 2, fifties: 18, wickets: 0, economy: '—', bestBowling: '—' },
      ODI: { matches: 181, runs: 5022, battingAvg: '39.5', strikeRate: '117.1', hundreds: 11, fifties: 26, wickets: 0, economy: '—', bestBowling: '—' },
      T20: { matches: 129, runs: 3389, battingAvg: '35.3', strikeRate: '146.5', hundreds: 1, fifties: 25, wickets: 0, economy: '—', bestBowling: '—' },
    },
    recentPerformances: [
      { opponent: 'vs West Indies', format: 'T20', summary: '83 (45b, 8x4, 6x6)', venue: 'Bridgetown' },
      { opponent: 'vs USA', format: 'T20', summary: '83* (38b, 6x4, 7x6)', venue: 'Bridgetown' },
      { opponent: 'vs India', format: 'T20', summary: '23 (15b, 4x4)', venue: 'Providence' },
    ],
    matchHistory: [
      { match: 'WI vs ENG, 2nd T20I', format: 'T20', date: 'Sample', performance: '83 (45)' },
      { match: 'ENG vs USA, Super 8', format: 'T20', date: 'Sample', performance: '83* (38)' },
      { match: 'IND vs ENG, Semi-Final', format: 'T20', date: 'Sample', performance: '23 (15)' },
    ],
  },
  {
    id: 'rashid-khan',
    name: 'Rashid Khan',
    country: 'Afghanistan',
    team: 'Afghanistan',
    role: 'All-rounder',
    roleCategory: 'All-rounder',
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm legbreak',
    dateOfBirth: '20 Sep 1998',
    birthPlace: 'Nangarhar, Afghanistan',
    isDemoContent: true,
    formats: {
      Test: { matches: 5, runs: 106, battingAvg: '15.1', strikeRate: '70.2', hundreds: 0, fifties: 0, wickets: 34, economy: '3.01', bestBowling: '7/137' },
      ODI: { matches: 105, runs: 1322, battingAvg: '19.7', strikeRate: '104.5', hundreds: 0, fifties: 5, wickets: 190, economy: '4.17', bestBowling: '7/18' },
      T20: { matches: 96, runs: 468, battingAvg: '14.6', strikeRate: '129.6', hundreds: 0, fifties: 0, wickets: 161, economy: '6.08', bestBowling: '5/3' },
    },
    recentPerformances: [
      { opponent: 'vs Bangladesh', format: 'T20', summary: '4/23 (4.0 ov) & 19*', venue: 'Kingstown' },
      { opponent: 'vs Australia', format: 'T20', summary: '1/23 (4.0 ov)', venue: 'Kingstown' },
      { opponent: 'vs South Africa', format: 'ODI', summary: '5/19 (9.0 ov)', venue: 'Sharjah' },
    ],
    matchHistory: [
      { match: 'AFG vs BAN, Super 8', format: 'T20', date: 'Sample', performance: '4/23 & 19*' },
      { match: 'AFG vs AUS, Super 8', format: 'T20', date: 'Sample', performance: '1/23 (4.0)' },
      { match: 'AFG vs SA, 2nd ODI', format: 'ODI', date: 'Sample', performance: '5/19 (9.0)' },
    ],
  },
];

export const DEMO_FEATURED_PLAYERS: PlayerCardData[] = DEMO_PLAYER_PROFILES.slice(0, 4);

export const DEMO_BATTING_SCORECARD: DemoBattingRow[] = [
  { batter: 'R Sharma (c)', dismissal: 'b Starc', r: 46, b: 28, fours: 5, sixes: 2, sr: '164.28' },
  { batter: 'S Gill', dismissal: 'c Inglis b Hazlewood', r: 32, b: 24, fours: 4, sixes: 1, sr: '133.33' },
  { batter: 'V Kohli', dismissal: 'not out', r: 58, b: 34, fours: 6, sixes: 2, sr: '170.58', isNotOut: true, isStriker: true },
  { batter: 'S Yadav', dismissal: 'c Maxwell b Zampa', r: 24, b: 14, fours: 2, sixes: 1, sr: '171.42' },
  { batter: 'H Pandya', dismissal: 'b Cummins', r: 16, b: 8, fours: 1, sixes: 1, sr: '200.00' },
  { batter: 'R Jadeja', dismissal: 'not out', r: 6, b: 2, fours: 1, sixes: 0, sr: '300.00', isNotOut: true },
];

export const DEMO_BOWLING_SCORECARD: DemoBowlingRow[] = [
  { bowler: 'M Starc', o: '3.2', m: 0, r: 34, w: 1, eco: '10.20' },
  { bowler: 'J Hazlewood', o: '4.0', m: 0, r: 31, w: 1, eco: '7.75' },
  { bowler: 'P Cummins (c)', o: '4.0', m: 0, r: 38, w: 1, eco: '9.50' },
  { bowler: 'A Zampa', o: '4.0', m: 0, r: 42, w: 1, eco: '10.50' },
  { bowler: 'G Maxwell', o: '3.0', m: 0, r: 37, w: 0, eco: '12.33' },
];

export const DEMO_LIVE_SITUATION: DemoLiveSituation = {
  target: 175,
  runsRequired: 13,
  ballsRemaining: 10,
  crr: '10.14',
  rrr: '7.80',
  partnership: '22* (11)',
  currentOverLabel: 'Over 19',
  recentBalls: [
    { label: '1', kind: 'run' },
    { label: '4', kind: 'boundary' },
    { label: '0', kind: 'dot' },
    { label: 'W', kind: 'wicket' },
    { label: '2', kind: 'run' },
    { label: '6', kind: 'boundary' },
  ],
  striker: { name: 'V Kohli', r: 58, b: 34, fours: 6, sixes: 2, sr: '170.58' },
  nonStriker: { name: 'R Jadeja', r: 6, b: 2, fours: 1, sixes: 0, sr: '300.00' },
  bowler: { name: 'M Starc', o: '3.2', m: 0, r: 34, w: 1, eco: '10.20' },
};

export const DEMO_COMMENTARY_FEED: DemoCommentaryItem[] = [
  {
    seq: 112,
    overBall: '18.2',
    outcome: '4',
    runs: 4,
    isBoundary: true,
    isWicket: false,
    title: 'Starc to Kohli, FOUR',
    text: 'Full outside off, Kohli opens the face of the bat and threads it cleanly past backward point for four.',
    aiCommentary: 'Precision placement through the gap keeps the chase firmly in India’s control.',
  },
  {
    seq: 111,
    overBall: '18.1',
    outcome: '1',
    runs: 1,
    isBoundary: false,
    isWicket: false,
    title: 'Starc to Jadeja, 1 run',
    text: 'Length ball angled into the pads, tucked neatly behind square leg for a brisk single.',
  },
  {
    seq: 110,
    overBall: '17.6',
    outcome: '6',
    runs: 6,
    isBoundary: true,
    isWicket: false,
    title: 'Cummins to Kohli, SIX',
    text: 'Short of a length on middle, Kohli swivels and pulls it high over deep square leg into the second tier.',
    aiCommentary: 'Clean pickup off the hip swings momentum decisively at the end of the 18th over.',
  },
  {
    seq: 109,
    overBall: '17.5',
    outcome: 'W',
    runs: 0,
    isBoundary: false,
    isWicket: true,
    title: 'Cummins to Pandya, OUT',
    text: 'Hardik Pandya b Cummins 16 (8b 1x4 1x6). Sharp off-cutter nips back and clips the top of off stump.',
    aiCommentary: 'Crucial breakthrough from Cummins right as the partnership looked to accelerate.',
  },
  {
    seq: 108,
    overBall: '17.4',
    outcome: '1wd',
    runs: 1,
    isBoundary: false,
    isWicket: false,
    isExtra: true,
    title: 'Cummins to Pandya, Wide',
    text: 'Slower bouncer pushed down the leg side, called wide by the square-leg umpire.',
  },
  {
    seq: 107,
    overBall: '17.3',
    outcome: '0',
    runs: 0,
    isBoundary: false,
    isWicket: false,
    title: 'Cummins to Pandya, no run',
    text: 'Yorker-length delivery wide of off stump, dug out back toward the bowler.',
  },
];

export const DEMO_SQUADS: Record<'teamA' | 'teamB', { name: string; players: DemoSquadPlayer[] }> = {
  teamA: {
    name: 'India',
    players: [
      { name: 'R Sharma', role: 'Batter', shortRole: 'Batter', initials: 'RS', isCaptain: true },
      { name: 'S Gill', role: 'Batter', shortRole: 'Batter', initials: 'SG' },
      { name: 'V Kohli', role: 'Batter', shortRole: 'Batter', initials: 'VK' },
      { name: 'KL Rahul', role: 'Wicketkeeper', shortRole: 'Batter', initials: 'KL', isKeeper: true },
      { name: 'S Yadav', role: 'Batter', shortRole: 'Batter', initials: 'SY' },
      { name: 'H Pandya', role: 'All Rounder', shortRole: 'All Rounder', initials: 'HP' },
      { name: 'R Jadeja', role: 'All Rounder', shortRole: 'All Rounder', initials: 'RJ' },
      { name: 'A Patel', role: 'All Rounder', shortRole: 'All Rounder', initials: 'AP' },
      { name: 'K Yadav', role: 'Bowler', shortRole: 'Bowler', initials: 'KY' },
      { name: 'M Siraj', role: 'Bowler', shortRole: 'Bowler', initials: 'MS' },
      { name: 'J Bumrah', role: 'Bowler', shortRole: 'Bowler', initials: 'JB' },
    ],
  },
  teamB: {
    name: 'Australia',
    players: [
      { name: 'T Head', role: 'Batter', shortRole: 'Batter', initials: 'TH' },
      { name: 'M Marsh', role: 'All Rounder', shortRole: 'All Rounder', initials: 'MM', isCaptain: true },
      { name: 'S Smith', role: 'Batter', shortRole: 'Batter', initials: 'SS' },
      { name: 'G Maxwell', role: 'All Rounder', shortRole: 'All Rounder', initials: 'GM' },
      { name: 'J Inglis', role: 'Wicketkeeper', shortRole: 'Keeper', initials: 'JI', isKeeper: true },
      { name: 'M Stoinis', role: 'All Rounder', shortRole: 'All Rounder', initials: 'MS' },
      { name: 'T David', role: 'Batter', shortRole: 'Batter', initials: 'TD' },
      { name: 'P Cummins', role: 'Bowler', shortRole: 'Bowler', initials: 'PC' },
      { name: 'M Starc', role: 'Bowler', shortRole: 'Bowler', initials: 'MS' },
      { name: 'A Zampa', role: 'Bowler', shortRole: 'Bowler', initials: 'AZ' },
      { name: 'J Hazlewood', role: 'Bowler', shortRole: 'Bowler', initials: 'JH' },
    ],
  },
};

export const DEMO_NEWS_HIGHLIGHTS: NewsHighlightItem[] = [
  {
    id: 'demo-news-1',
    category: 'Live Stream',
    title: 'Real-Time Ball-by-Ball & AI Match Centre',
    summary:
      'Follow every delivery over WebSockets with live AI commentary and match Q&A.',
    publishedLabel: 'Krikbuzz Live',
    isDemoContent: true,
  },
  {
    id: 'demo-news-2',
    category: 'Predictions',
    title: 'Over-by-Over Run Bucket Predictions',
    summary:
      'Pick 0–5, 6–10, or 11+ runs before an over begins to climb the fan leaderboard.',
    publishedLabel: 'Live Contest',
    isDemoContent: true,
  },
];

export const DEMO_SERIES_OVERVIEW: SeriesOverviewItem[] = [
  {
    id: 'demo-series-1',
    name: 'India vs Australia T20I Series',
    format: 'T20I',
    teamsLabel: 'India vs Australia',
    statusLabel: 'Live',
    isDemoContent: true,
  },
];

export const DEMO_LEADERBOARD_PREVIEW: LeaderboardPreviewRow[] = [
  { rank: 1, userId: 'demo-u1', name: 'Aarav Sharma', points: 42, correctPredictions: 4, isDemoContent: true },
  { rank: 2, userId: 'demo-u2', name: 'Meera Patel', points: 36, correctPredictions: 3, isDemoContent: true },
  { rank: 3, userId: 'demo-u3', name: 'Rohan Verma', points: 29, correctPredictions: 2, isDemoContent: true },
];
