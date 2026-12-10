import type { DialogueFile, LocalizedText, Npc, PlanetContentFile, PlanetId, Question } from '../contracts/content.ts';

export interface IndexedContent {
  readonly dialogue: DialogueFile;
  readonly planetsById: ReadonlyMap<PlanetId, PlanetContentFile>;
  readonly npcsById: ReadonlyMap<string, Npc>;
  readonly questionsById: ReadonlyMap<string, Question>;
  readonly questionsByNpcId: ReadonlyMap<string, Question>;
  greetingForNpc(npcId: string): LocalizedText | null;
  dialoguePoolsForNpc(npcId: string): { correct: LocalizedText[]; incorrect: LocalizedText[] };
}

function resolveGreeting(template: LocalizedText, npc: Npc): LocalizedText {
  const greeting: LocalizedText = { ...template };
  for (const locale of Object.keys(template) as (keyof LocalizedText)[]) {
    const localizedName = npc.name[locale] ?? npc.name.es;
    greeting[locale] = template[locale].replaceAll('{name}', localizedName);
  }
  return greeting;
}

export function indexContent(planets: PlanetContentFile[], dialogue: DialogueFile): IndexedContent {
  const planetsById = new Map<PlanetId, PlanetContentFile>();
  const npcsById = new Map<string, Npc>();
  const questionsById = new Map<string, Question>();
  const questionsByNpcId = new Map<string, Question>();
  const greetingsByNpcId = new Map<string, LocalizedText>();
  const poolsByNpcId = new Map<string, { correct: LocalizedText[]; incorrect: LocalizedText[] }>();

  for (const planetFile of planets) {
    planetsById.set(planetFile.planet.id, planetFile);

    for (const npc of planetFile.npcs) {
      npcsById.set(npc.id, npc);
      greetingsByNpcId.set(npc.id, resolveGreeting(dialogue.greetingTemplate, npc));
      poolsByNpcId.set(npc.id, {
        correct: [...dialogue.correct, ...(npc.extraLines?.correct ?? [])],
        incorrect: [...dialogue.incorrect, ...(npc.extraLines?.incorrect ?? [])],
      });
    }

    for (const question of planetFile.questions) {
      questionsById.set(question.id, question);
      questionsByNpcId.set(question.npcId, question);
    }
  }

  return {
    dialogue,
    planetsById,
    npcsById,
    questionsById,
    questionsByNpcId,
    greetingForNpc(npcId: string): LocalizedText | null {
      return greetingsByNpcId.get(npcId) ?? null;
    },
    dialoguePoolsForNpc(npcId: string): { correct: LocalizedText[]; incorrect: LocalizedText[] } {
      return poolsByNpcId.get(npcId) ?? { correct: [...dialogue.correct], incorrect: [...dialogue.incorrect] };
    },
  };
}
