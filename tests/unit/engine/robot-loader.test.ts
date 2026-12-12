import { describe, expect, it } from 'vitest';
import type { RobotClip } from '../../../src/contracts/assets.ts';
import { resolveRobotClip } from '../../../src/engine/robotLoader.ts';
import type { AnimationAction } from 'three';

function actions(clips: readonly RobotClip[]): ReadonlyMap<RobotClip, AnimationAction> {
  const map = new Map<RobotClip, AnimationAction>();
  for (const clip of clips) map.set(clip, {} as AnimationAction);
  return map;
}

describe('resolveRobotClip', () => {
  it('prefers turn over talk while the npc is rotating to face the player', () => {
    const clip = resolveRobotClip({ talking: true, turning: true }, actions(['idle', 'turn', 'talk']));
    expect(clip).toBe('turn');
  });

  it('plays talk once the npc is already facing the player', () => {
    const clip = resolveRobotClip({ talking: true, turning: false }, actions(['idle', 'turn', 'talk']));
    expect(clip).toBe('talk');
  });

  it('falls back to idle outside conversations', () => {
    const clip = resolveRobotClip({ talking: false, turning: false }, actions(['idle', 'turn', 'talk']));
    expect(clip).toBe('idle');
  });
});
