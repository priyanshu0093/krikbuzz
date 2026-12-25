export type MatchStatus = 'LIVE' | 'SCHEDULED' | 'COMPLETED';

export interface TeamScoreSummary {
  name: string;
  shortName: string;
  score?: string;
  overs?: string;
}

export interface MatchCardData {
  id: string;
  title: string;
  tournament: string;
  venue: string;
  status: MatchStatus;
  teamA: TeamScoreSummary;
  teamB: TeamScoreSummary;
  situation: string;
  startTime?: string;
  source?: 'SIMULATOR' | 'EXTERNAL';
  provider?: string | null;
  lastSyncedAt?: string | null;
  isDemoContent?: boolean;
}

export interface PlayerCardData {
  id: string;
  name: string;
  country: string;
  role: string;
  battingStyle?: string;
  bowlingStyle?: string;
  imageUrl?: string;
  isDemoContent?: boolean;
}

export interface VenueCardData {
  id: string;
  name: string;
  city: string;
  country: string;
  imageUrl?: string;
  capacity?: number;
  pitchType?: string;
  isDemoContent?: boolean;
}

export interface NotificationItemData {
  id: string;
  type: 'WICKET' | 'MATCH_START' | 'MATCH_RESULT' | 'PREDICTION_RESULT' | 'SYSTEM';
  title: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  isDemoContent?: boolean;
}

export interface LeaderboardPreviewRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  correctPredictions: number;
  isDemoContent?: boolean;
}

export interface NewsHighlightItem {
  id: string;
  category: string;
  title: string;
  summary: string;
  publishedLabel: string;
  isDemoContent?: boolean;
}

export interface SeriesOverviewItem {
  id: string;
  name: string;
  format: string;
  teamsLabel: string;
  statusLabel: string;
  isDemoContent?: boolean;
}
