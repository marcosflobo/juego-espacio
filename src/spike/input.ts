export interface MoveIntent {
  /** -1 backward … 1 forward. */
  forward: number;
  /** -1 turn right … 1 turn left (positive yaw is counter-clockwise from above). */
  turn: number;
}

const FORWARD = new Set(['ArrowUp', 'KeyW']);
const BACKWARD = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);

/** Keyboard state tracker using physical key codes (layout independent). */
export class KeyboardInput {
  private readonly pressed = new Set<string>();
  private readonly onDown = (e: KeyboardEvent): void => {
    if (!this.handles(e.code)) return;
    e.preventDefault();
    this.pressed.add(e.code);
  };
  private readonly onUp = (e: KeyboardEvent): void => {
    this.pressed.delete(e.code);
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
    const any = (keys: Set<string>): boolean => [...keys].some((k) => this.pressed.has(k));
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
