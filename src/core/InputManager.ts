import type { InputSnapshot } from '../types/game';

const DRAG_YAW_SENSITIVITY = 0.0045;
const DRAG_PITCH_SENSITIVITY = 0.0036;
const LOCK_YAW_SENSITIVITY = 0.0028;
const LOCK_PITCH_SENSITIVITY = 0.0022;
const WHEEL_ZOOM_SENSITIVITY = 0.0025;
const MAX_POINTER_STEP = 120;
const ESCAPE_UNLOCK_GRACE_MS = 100;

/**
 * Handles keyboard, trackpad/mouse drag orbit, wheel zoom, and optional pointer lock.
 *
 * Movement axis convention in `InputSnapshot`:
 * - `moveX`: -1 (left / A / ArrowLeft) .. +1 (right / D / ArrowRight)
 * - `moveZ`: -1 (backward / S / ArrowDown) .. +1 (forward / W / ArrowUp)
 */
export class InputManager {
  private readonly canvas: HTMLElement;
  private readonly heldKeys = new Set<string>();

  private jumpPressed = false;
  private meowPressed = false;
  private trustPressed = false;
  private pausePressed = false;

  private cameraDeltaYaw = 0;
  private cameraDeltaPitch = 0;
  private cameraZoomDelta = 0;

  private pointerLockEnabled = false;
  private pointerLocked = false;
  private lastPointerUnlockTime = -Infinity;

  private isDragging = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private disposed = false;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onWindowBlur);
      window.addEventListener('pointermove', this.onPointerMove);
      window.addEventListener('pointerup', this.onPointerUp);
      window.addEventListener('pointercancel', this.onPointerUp);
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('pointerlockchange', this.onPointerLockChange);
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      this.pointerLocked = document.pointerLockElement === this.canvas;
    }

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  public setPointerLockEnabled(enabled: boolean): void {
    this.pointerLockEnabled = enabled;
    if (!enabled && this.pointerLocked && typeof document !== 'undefined') {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore browser pointer lock exit errors.
      }
    }
  }

  public isPointerLockEnabled(): boolean {
    return this.pointerLockEnabled;
  }

  public poll(): InputSnapshot {
    const forward =
      (this.isAnyKeyHeld('KeyW', 'ArrowUp') ? 1 : 0) -
      (this.isAnyKeyHeld('KeyS', 'ArrowDown') ? 1 : 0);
    const strafe =
      (this.isAnyKeyHeld('KeyD', 'ArrowRight') ? 1 : 0) -
      (this.isAnyKeyHeld('KeyA', 'ArrowLeft') ? 1 : 0);

    let moveX = strafe;
    let moveZ = forward;
    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const snapshot: InputSnapshot = {
      moveX,
      moveZ,
      jumpPressed: this.jumpPressed,
      jumpHeld: this.heldKeys.has('Space'),
      crouchHeld: this.isAnyKeyHeld('KeyC', 'ControlLeft', 'ControlRight'),
      meowPressed: this.meowPressed,
      trustPressed: this.trustPressed,
      sniffHeld: this.isAnyKeyHeld('ShiftLeft', 'ShiftRight'),
      pausePressed: this.pausePressed,
      cameraDeltaYaw: this.cameraDeltaYaw,
      cameraDeltaPitch: this.cameraDeltaPitch,
      cameraZoomDelta: this.cameraZoomDelta,
      pointerLocked: this.pointerLocked,
    };

    this.jumpPressed = false;
    this.meowPressed = false;
    this.trustPressed = false;
    this.pausePressed = false;
    this.cameraDeltaYaw = 0;
    this.cameraDeltaPitch = 0;
    this.cameraZoomDelta = 0;

    return snapshot;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onWindowBlur);
      window.removeEventListener('pointermove', this.onPointerMove);
      window.removeEventListener('pointerup', this.onPointerUp);
      window.removeEventListener('pointercancel', this.onPointerUp);
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerlockchange', this.onPointerLockChange);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      if (document.pointerLockElement === this.canvas) {
        try {
          document.exitPointerLock?.();
        } catch {
          // Ignore browser pointer lock exit errors.
        }
      }
    }

    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);

    this.clearHeldState();
  }

  private isAnyKeyHeld(...codes: string[]): boolean {
    for (const code of codes) {
      if (this.heldKeys.has(code)) return true;
    }
    return false;
  }

  private clearHeldState(): void {
    this.heldKeys.clear();
    this.isDragging = false;
    this.activePointerId = null;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    const { code } = e;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    const wasHeld = this.heldKeys.has(code);
    this.heldKeys.add(code);

    if (e.repeat || wasHeld) {
      return;
    }

    if (code === 'Space') {
      this.jumpPressed = true;
    } else if (code === 'KeyE') {
      this.meowPressed = true;
    } else if (code === 'KeyF') {
      this.trustPressed = true;
    } else if (code === 'KeyP') {
      this.pausePressed = true;
    } else if (code === 'Escape') {
      const now = performance.now();
      const justUnlocked = now - this.lastPointerUnlockTime < ESCAPE_UNLOCK_GRACE_MS;
      if (!this.pointerLocked && !justUnlocked) {
        this.pausePressed = true;
      }
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private readonly onWindowBlur = (): void => {
    this.clearHeldState();
  };

  private readonly onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.clearHeldState();
    }
  };

  private readonly onPointerLockChange = (): void => {
    if (typeof document === 'undefined') return;
    const nowLocked = document.pointerLockElement === this.canvas;
    if (this.pointerLocked && !nowLocked) {
      this.lastPointerUnlockTime = performance.now();
    }
    this.pointerLocked = nowLocked;
    if (nowLocked) {
      this.isDragging = false;
      this.activePointerId = null;
    }
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.pointerLockEnabled && !this.pointerLocked && e.button === 0) {
      try {
        const result = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (result && typeof result.catch === 'function') {
          result.catch(() => {
            // Ignore rejected pointer lock promises (e.g. rapid Escape re-entry).
          });
        }
      } catch {
        // Ignore synchronous pointer lock errors.
      }
    }

    if (e.button === 0 || e.button === 2) {
      this.isDragging = true;
      this.activePointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.pointerLocked) {
      const dx = clamp(e.movementX || 0, -MAX_POINTER_STEP, MAX_POINTER_STEP);
      const dy = clamp(e.movementY || 0, -MAX_POINTER_STEP, MAX_POINTER_STEP);
      this.cameraDeltaYaw += dx * LOCK_YAW_SENSITIVITY;
      this.cameraDeltaPitch += dy * LOCK_PITCH_SENSITIVITY;
      return;
    }

    if (!this.isDragging || e.pointerId !== this.activePointerId) {
      return;
    }

    const dx = clamp(e.clientX - this.lastPointerX, -MAX_POINTER_STEP, MAX_POINTER_STEP);
    const dy = clamp(e.clientY - this.lastPointerY, -MAX_POINTER_STEP, MAX_POINTER_STEP);
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.cameraDeltaYaw += dx * DRAG_YAW_SENSITIVITY;
    this.cameraDeltaPitch += dy * DRAG_PITCH_SENSITIVITY;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.activePointerId) {
      this.isDragging = false;
      this.activePointerId = null;
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rawDelta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const clamped = clamp(rawDelta, -180, 180);
    this.cameraZoomDelta += clamped * WHEEL_ZOOM_SENSITIVITY;
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
