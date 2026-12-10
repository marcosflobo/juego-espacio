/**
 * Content contract: planets, NPCs and questions loaded from `data/`.
 * The JSON Schema in `data/schema/content.schema.json` must stay in sync with these types.
 */

export type Locale = 'es';
export const DEFAULT_LOCALE: Locale = 'es';

/** Player-visible text, one entry per supported locale. */
export type LocalizedText = Record<Locale, string>;

export type PlanetId =
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export const PLANET_IDS: readonly PlanetId[] = [
  'mercury',
  'venus',
  'earth',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
];

export type PlanetClassification = 'terrestrial' | 'gas-giant' | 'ice-giant';

/** Solid planets are walkable; giants use the shared atmospheric observation platform. */
export type EnvironmentType = 'surface' | 'atmospheric-platform';

export type QuestionCategory =
  | 'physical'
  | 'atmosphere-temperature'
  | 'geology-composition'
  | 'moons-rings'
  | 'phenomena'
  | 'exploration';

export type Difficulty = 1 | 2 | 3;

export type ReviewStatus = 'pending' | 'approved' | 'changes-requested' | 'rejected';

export interface Source {
  title: string;
  publisher: string;
  url: string;
  /** ISO date (YYYY-MM-DD) when the source was consulted. */
  accessed: string;
}

export interface Fact {
  label: LocalizedText;
  value: LocalizedText;
}

export interface Planet {
  id: PlanetId;
  /** Position from the Sun, 1..8. */
  order: number;
  name: LocalizedText;
  classification: PlanetClassification;
  /** One or two sentences shown on the solar system map. */
  summary: LocalizedText;
  description: LocalizedText;
  physicalFacts: Fact[];
  atmosphere: LocalizedText;
  /** Short learning topics shown on the results screen. */
  topics: LocalizedText[];
  environment: {
    type: EnvironmentType;
    /** Scene module id registered by the environment artist (usually equal to the planet id). */
    sceneModule: string;
  };
  audio: {
    music: string;
    ambience: string[];
  };
  npcIds: string[];
}

export interface Npc {
  id: string;
  planetId: PlanetId;
  name: LocalizedText;
  description: LocalizedText;
  personality: LocalizedText;
  /** Robot variant id from the character manifest. */
  appearanceVariant: string;
  /** Spawn point id defined by the planet scene module. */
  spawnId: string;
  /** Greeting bubble, e.g. "Hola, soy X, y tengo una pregunta para ti". */
  greeting: LocalizedText;
  questionId: string;
  /** Optional personality-specific lines that extend the shared dialogue pools. */
  extraLines?: {
    correct?: LocalizedText[];
    incorrect?: LocalizedText[];
  };
}

export type AnswerId = 'a' | 'b' | 'c';

export interface Answer {
  id: AnswerId;
  text: LocalizedText;
}

export interface Question {
  id: string;
  planetId: PlanetId;
  npcId: string;
  category: QuestionCategory;
  difficulty: Difficulty;
  text: LocalizedText;
  /** Exactly three answers. Display order is shuffled at runtime. */
  answers: [Answer, Answer, Answer];
  correctAnswerId: AnswerId;
  explanation: LocalizedText;
  sources: Source[];
  /** ISO date when the scientific content was last verified. */
  verifiedAt: string;
  /** Present when the fact can change over time (e.g., moon counts). */
  timeContext?: {
    asOf: string;
    note: LocalizedText;
  };
  review: {
    status: ReviewStatus;
    reviewer?: string;
    date?: string;
    notes?: string;
  };
}

/** Content status: 'draft' allows partial content; 'complete' enforces 5 NPCs/5 approved questions. */
export type ContentStatus = 'draft' | 'complete';

/** One file per planet: `data/content/<planetId>/content.json`. */
export interface PlanetContentFile {
  $schema?: string;
  status: ContentStatus;
  planet: Planet;
  npcs: Npc[];
  questions: Question[];
}

/** Shared dialogue pools: `data/common/dialogue.json`. */
export interface DialogueFile {
  $schema?: string;
  correct: LocalizedText[];
  incorrect: LocalizedText[];
  /** Shown when the player meets an NPC already solved. */
  alreadySolved: LocalizedText;
  /** Greeting template; `{name}` is replaced with the NPC name. */
  greetingTemplate: LocalizedText;
}

export const NPCS_PER_PLANET = 5;
export const ANSWERS_PER_QUESTION = 3;
