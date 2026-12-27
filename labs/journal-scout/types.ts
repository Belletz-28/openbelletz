// Shapes shared by the scout stages. The digest is what collect writes and redact rewrites;
// candidates are what extract writes and draft reads.

export interface CommitInfo {
  sha: string;
  time: string;
  subject: string;
  body: string;
  files: number;
  insertions: number;
  deletions: number;
  areas: string[];
}

export interface RepoActivity {
  name: string;
  /** GitHub owner/repo, when the repo has a GitHub remote. */
  remote?: string;
  /** Only true when GitHub reports the repo as public. Unknown counts as private. */
  public: boolean;
  branches: string[];
  commits: CommitInfo[];
  truncated: number;
}

export interface GithubItem {
  kind: "pr" | "issue" | "release";
  repo: string;
  public: boolean;
  number?: number;
  title: string;
  state: string;
  url: string;
  body: string;
}

export interface SessionTurn {
  prompt: string;
  /** Last assistant text of the turn: usually the summary of what was done. */
  outcome: string;
}

export interface SessionInfo {
  project: string;
  title?: string;
  turns: SessionTurn[];
  /** Test counts and similar lines lifted from tool results, deduplicated. */
  signals: string[];
  prLinks: string[];
  toolCalls: number;
}

export interface Digest {
  date: string;
  generatedAt: string;
  redacted: boolean;
  repos: RepoActivity[];
  github: GithubItem[];
  sessions: SessionInfo[];
  errors: string[];
}

export const SECTIONS = ["posts", "research", "lab"] as const;
export type Section = (typeof SECTIONS)[number];

export interface CardNumber {
  value: string;
  what: string;
  source: string;
  /** Set by validation: the value occurs in the redacted digest. */
  verified?: boolean;
}

export interface ChartSpec {
  title: string;
  unit: string;
  bars: { label: string; value: number }[];
}

export interface Candidate {
  id: string;
  date: string;
  title: string;
  section: Section;
  why: string;
  project: string;
  numbers: CardNumber[];
  tags: string[];
  newTags: string[];
  chart: ChartSpec | null;
  image: string;
  score: number;
  flags: string[];
}

export interface CandidateFile {
  date: string;
  model: string;
  seconds: number;
  trivial: boolean;
  summary: string;
  candidates: Candidate[];
  dropped: { title: string; score: number; reason: string }[];
}
