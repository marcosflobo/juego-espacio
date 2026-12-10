export interface MoveIntent {
  /** -1 backward … 1 forward. */
  forward: number;
  /** -1 turn right … 1 turn left. */
  turn: number;
}

const FORWARD = new Set(['ArrowUp', 'KeyW']);
const BACKWARD = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);

export const NO_MOVE_INTENT: MoveIntent = Object.freeze({ forward: 0, turn: 0 });

export class KeyboardInput {
  private readonly pressed = new Set<string>();

  private readonly onDown = (event: KeyboardEvent): void => {
    if (!this.handles(event.code)) return;
    event.preventDefault();
    this.pressed.add(event.code);
  };

  private readonly onUp = (event: KeyboardEvent): void => {
    this.pressed.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.pressed.clear();
  };

  constructor(private readonly target: Window = window) {
    target.addEventListener('keydown', this.onDown);
    target.addEventListener('keyup', this.onUp);
    target.addEventListener('blur', this.onBlur);
  }

  intent(): MoveIntent {
    const any = (keys: ReadonlySet<string>): boolean => {
      for (const key of keys) {
        if (this.pressed.has(key)) return true;
      }
      return false;
    };

    return {
      forward: (any(FORWARD) ? 1 : 0) - (any(BACKWARD) ? 1 : 0),
      turn: (any(LEFT) ? 1 : 0) - (any(RIGHT) ? 1 : 0),
    };
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onDown);
    this.target.removeEventListener('keyup', this.onUp);
    this.target.removeEventListener('blur', this.onBlur);
  }

  private handles(code: string): boolean {
    return FORWARD.has(code) || BACKWARD.has(code) || LEFT.has(code) || RIGHT.has(code);
  }
}
