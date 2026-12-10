import { describe, expect, it } from 'vitest';
import { indexContent } from '../../../src/core/content.ts';
import { dialogueFixture, marsFixture } from './fixtures.ts';

describe('indexContent', () => {
  it('indexes planets, npcs and questions by id', () => {
    const indexed = indexContent([marsFixture], dialogueFixture);

    expect(indexed.planetsById.get('mars')).toBe(marsFixture);
    expect(indexed.npcsById.get('mars-npc-01')?.name.es).toBe('Óxido');
    expect(indexed.questionsByNpcId.get('mars-npc-01')?.id).toBe('mars-q-01');
  });

  it('resolves greeting from dialogue template', () => {
    const indexed = indexContent([marsFixture], dialogueFixture);
    expect(indexed.greetingForNpc('mars-npc-01')).toEqual({
      es: 'Hola, soy Óxido, y tengo una pregunta para ti.',
    });
  });

  it('merges npc extra lines into shared dialogue pools', () => {
    const indexed = indexContent([marsFixture], dialogueFixture);
    const pools = indexed.dialoguePoolsForNpc('mars-npc-01');

    expect(pools.correct.map((line) => line.es)).toEqual(['correct-1', 'correct-2', 'npc-correct']);
    expect(pools.incorrect.map((line) => line.es)).toEqual(['incorrect-1', 'incorrect-2', 'npc-incorrect']);
  });
});
