import type { TouchControlSettings } from '../types/game';

export type TouchCameraMode =
  | 'idle'
  | 'one_finger_rotate'
  | 'two_finger_pinch_pan'
  | 'mouse_pan';

export interface PointerSample {
  pointerId: number;
  clientX: number;
  clientY: number;
  pointerType: string;
  button?: number;
  timeMs?: number;
}

export interface CameraVec3 {
  x: number;
  y: number;
  z: number;
}

export interface TouchCameraStateSnapshot {
  mode: TouchCameraMode;
  activePointerCount: number;
  azimuth: number;
  polar: number;
  distance: number;
  targetOffset: CameraVec3;
  velAzimuth: number;
  velPolar: number;
}

export interface TouchCameraBounds {
  minDistance: number;
  maxDistance: number;
  minPolar: number;
  maxPolar: number;
  maxPanOffset: number;
}

export interface TapCandidate {
  clientX: number;
  clientY: number;
}

export const DEFAULT_TOUCH_CAMERA_SETTINGS: TouchControlSettings = {
  rotateSensitivity: 1.0,
  zoomSensitivity: 1.0,
  panSensitivity: 1.0,
  inertiaEnabled: true,
};

export const DEFAULT_TOUCH_CAMERA_BOUNDS: TouchCameraBounds = {
  minDistance: 2.62,
  maxDistance: 11.5,
  minPolar: 0.16,
  maxPolar: Math.PI - 0.16,
  maxPanOffset: 0.85,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

interface TrackedPointer {
  id: number;
  x: number;
  y: number;
  pointerType: string;
  button: number;
}

/**
 * Pure, framework-independent planetary camera controller built for fluid Android landscape
 * multi-touch (1-finger inertial rotate, 2-finger proportional pinch zoom, 2-finger bounded pan,
 * simultaneous pinch+pan, jump-free 1<->2 finger transitions) alongside desktop mouse & wheel.
 */
export class TouchCameraController {
  public enabled = true;
  public azimuth = 0.11;
  public polar = 1.43;
  public distance = 7.45;
  public targetOffset: CameraVec3 = { x: 0, y: 0, z: 0 };

  private bounds: TouchCameraBounds;
  private settings: TouchControlSettings;
  private viewportWidth = 1280;
  private viewportHeight = 720;

  private readonly pointers = new Map<number, TrackedPointer>();
  private mode: TouchCameraMode = 'idle';

  // Single-pointer tracking & velocity inertia
  private lastSingleX = 0;
  private lastSingleY = 0;
  private lastMoveTimeMs = 0;
  private velAzimuth = 0;
  private velPolar = 0;

  // Multi-touch pinch & pan reference frame
  private prevPinchDist = 0;
  private prevMidX = 0;
  private prevMidY = 0;

  // Tap detection (strictly single-pointer, short travel, never after multi-touch)
  private tapDownX = 0;
  private tapDownY = 0;
  private tapDownTimeMs = 0;
  private tapInvalidated = false;

  // Interaction start callback (cancels programmatic flyTo / follow)
  private onUserInteractionStart?: () => void;

  constructor(
    bounds: Partial<TouchCameraBounds> = {},
    settings: Partial<TouchControlSettings> = {},
    onUserInteractionStart?: () => void,
  ) {
    this.bounds = { ...DEFAULT_TOUCH_CAMERA_BOUNDS, ...bounds };
    this.settings = { ...DEFAULT_TOUCH_CAMERA_SETTINGS, ...settings };
    this.onUserInteractionStart = onUserInteractionStart;
  }

  public setViewportSize(width: number, height: number): void {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
  }

  public setSettings(next: Partial<TouchControlSettings>): void {
    this.settings = {
      rotateSensitivity: clamp(
        next.rotateSensitivity ?? this.settings.rotateSensitivity,
        0.4,
        2.0,
      ),
      zoomSensitivity: clamp(
        next.zoomSensitivity ?? this.settings.zoomSensitivity,
        0.4,
        2.0,
      ),
      panSensitivity: clamp(
        next.panSensitivity ?? this.settings.panSensitivity,
        0.4,
        2.0,
      ),
      inertiaEnabled: next.inertiaEnabled ?? this.settings.inertiaEnabled,
    };
    if (!this.settings.inertiaEnabled) {
      this.velAzimuth = 0;
      this.velPolar = 0;
    }
  }

  public getSettings(): TouchControlSettings {
    return { ...this.settings };
  }

  public getBounds(): TouchCameraBounds {
    return { ...this.bounds };
  }

  public getActivePointerCount(): number {
    return this.pointers.size;
  }

  public getMode(): TouchCameraMode {
    return this.mode;
  }

  public isInteracting(): boolean {
    return this.pointers.size > 0;
  }

  public hasActiveInertia(): boolean {
    return Math.abs(this.velAzimuth) > 1e-4 || Math.abs(this.velPolar) > 1e-4;
  }

  public getSnapshot(): TouchCameraStateSnapshot {
    return {
      mode: this.mode,
      activePointerCount: this.pointers.size,
      azimuth: this.azimuth,
      polar: this.polar,
      distance: this.distance,
      targetOffset: { ...this.targetOffset },
      velAzimuth: this.velAzimuth,
      velPolar: this.velPolar,
    };
  }

  /**
   * Synchronizes internal spherical state from an external Cartesian camera position & target
   * (used during programmatic flyTo, Wildling follow, or screen transitions).
   */
  public syncFromCartesian(camPos: CameraVec3, target: CameraVec3): void {
    const dx = camPos.x - target.x;
    const dy = camPos.y - target.y;
    const dz = camPos.z - target.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 1e-5) {
      this.distance = clamp(dist, this.bounds.minDistance, this.bounds.maxDistance);
      this.polar = clamp(Math.acos(clamp(dy / dist, -1, 1)), this.bounds.minPolar, this.bounds.maxPolar);
      this.azimuth = Math.atan2(dx, dz);
    }
    this.targetOffset.x = target.x;
    this.targetOffset.y = target.y;
    this.targetOffset.z = target.z;
    this.velAzimuth = 0;
    this.velPolar = 0;
  }

  /**
   * Computes current world-space camera position from (azimuth, polar, distance, targetOffset).
   */
  public computeCameraPosition(out: CameraVec3 = { x: 0, y: 0, z: 0 }): CameraVec3 {
    const sinPhi = Math.sin(this.polar);
    out.x = this.targetOffset.x + this.distance * sinPhi * Math.sin(this.azimuth);
    out.y = this.targetOffset.y + this.distance * Math.cos(this.polar);
    out.z = this.targetOffset.z + this.distance * sinPhi * Math.cos(this.azimuth);
    return out;
  }

  public resetTargetOffset(): void {
    this.targetOffset.x = 0;
    this.targetOffset.y = 0;
    this.targetOffset.z = 0;
    this.velAzimuth = 0;
    this.velPolar = 0;
  }

  public stopInertia(): void {
    this.velAzimuth = 0;
    this.velPolar = 0;
  }

  /**
   * Safely cancels all active touch/mouse gestures (e.g. pointercancel, window blur,
   * visibilitychange, orientation/fullscreen transitions).
   */
  public cancelAll(): void {
    this.pointers.clear();
    this.mode = 'idle';
    this.velAzimuth = 0;
    this.velPolar = 0;
    this.prevPinchDist = 0;
    this.tapInvalidated = true;
  }

  public handlePointerDown(sample: PointerSample): boolean {
    if (!this.enabled) return false;
    const now = sample.timeMs ?? Date.now();
    const button = sample.button ?? 0;

    // Ignore extra pointers beyond 2 fingers to keep 2-finger pinch/pan rock-solid
    if (this.pointers.size >= 2 && !this.pointers.has(sample.pointerId)) {
      this.tapInvalidated = true;
      return false;
    }

    this.pointers.set(sample.pointerId, {
      id: sample.pointerId,
      x: sample.clientX,
      y: sample.clientY,
      pointerType: sample.pointerType,
      button,
    });

    // Always kill residual inertia the moment a finger or pointer touches the globe
    this.velAzimuth = 0;
    this.velPolar = 0;
    this.onUserInteractionStart?.();

    if (this.pointers.size === 1) {
      const isRightOrMiddleMouse =
        sample.pointerType === 'mouse' && (button === 1 || button === 2);
      this.mode = isRightOrMiddleMouse ? 'mouse_pan' : 'one_finger_rotate';
      this.lastSingleX = sample.clientX;
      this.lastSingleY = sample.clientY;
      this.lastMoveTimeMs = now;
      this.tapDownX = sample.clientX;
      this.tapDownY = sample.clientY;
      this.tapDownTimeMs = now;
      this.tapInvalidated = isRightOrMiddleMouse;
    } else if (this.pointers.size === 2) {
      // Seamless 1 -> 2 finger transition: re-anchor pinch & midpoint immediately with zero jump
      this.mode = 'two_finger_pinch_pan';
      this.tapInvalidated = true;
      this.reanchorTwoFingerReference();
    }

    return true;
  }

  public handlePointerMove(sample: PointerSample): boolean {
    if (!this.enabled) return false;
    const tracked = this.pointers.get(sample.pointerId);
    if (!tracked) return false;

    const now = sample.timeMs ?? Date.now();
    tracked.x = sample.clientX;
    tracked.y = sample.clientY;

    if (this.pointers.size === 1) {
      const dx = tracked.x - this.lastSingleX;
      const dy = tracked.y - this.lastSingleY;
      this.lastSingleX = tracked.x;
      this.lastSingleY = tracked.y;

      if (Math.hypot(tracked.x - this.tapDownX, tracked.y - this.tapDownY) > 10) {
        this.tapInvalidated = true;
      }

      if (this.mode === 'mouse_pan') {
        this.applyBoundedPanDelta(dx, dy);
        this.lastMoveTimeMs = now;
        return true;
      }

      if (this.mode === 'one_finger_rotate') {
        const dtSec = clamp((now - this.lastMoveTimeMs) / 1000, 0.004, 0.08);
        this.lastMoveTimeMs = now;

        const normScale = Math.max(260, Math.min(this.viewportWidth, this.viewportHeight));
        const zoomPrecision = clamp(0.45 + (this.distance - this.bounds.minDistance) / 9.5, 0.45, 1.15);
        const sens = this.settings.rotateSensitivity * zoomPrecision;

        const dAzimuth = -(dx / normScale) * 2.45 * sens;
        const dPolar = -(dy / normScale) * 2.1 * sens;

        this.azimuth += dAzimuth;
        this.polar = clamp(this.polar + dPolar, this.bounds.minPolar, this.bounds.maxPolar);

        if (this.settings.inertiaEnabled) {
          const instVelAz = clamp(dAzimuth / dtSec, -4.6, 4.6);
          const instVelPol = clamp(dPolar / dtSec, -3.6, 3.6);
          // Smooth EMA velocity estimator prevents single-frame touch spike jumps
          this.velAzimuth = this.velAzimuth * 0.55 + instVelAz * 0.45;
          this.velPolar = this.velPolar * 0.55 + instVelPol * 0.45;
        } else {
          this.velAzimuth = 0;
          this.velPolar = 0;
        }
        return true;
      }
    } else if (this.pointers.size === 2 && this.mode === 'two_finger_pinch_pan') {
      const [p1, p2] = Array.from(this.pointers.values());
      const curDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) * 0.5;
      const midY = (p1.y + p2.y) * 0.5;

      // 1. Continuous proportional pinch zoom (ratio-based, clamped against abrupt spikes)
      if (this.prevPinchDist > 12 && curDist > 12) {
        const rawRatio = clamp(this.prevPinchDist / curDist, 0.78, 1.28);
        const scaledRatio = Math.pow(rawRatio, this.settings.zoomSensitivity);
        this.distance = clamp(
          this.distance * scaledRatio,
          this.bounds.minDistance,
          this.bounds.maxDistance,
        );
      }

      // 2. Simultaneous bounded two-finger pan along camera tangent plane
      const midDx = midX - this.prevMidX;
      const midDy = midY - this.prevMidY;
      this.applyBoundedPanDelta(midDx, midDy);

      this.prevPinchDist = curDist;
      this.prevMidX = midX;
      this.prevMidY = midY;
      this.velAzimuth = 0;
      this.velPolar = 0;
      return true;
    }

    return false;
  }

  /**
   * Handles pointer release. Returns a TapCandidate if this gesture was a clean single tap,
   * or null if it was a drag, pan, pinch, or interrupted gesture.
   */
  public handlePointerUp(sample: PointerSample): TapCandidate | null {
    const tracked = this.pointers.get(sample.pointerId);
    if (!tracked) return null;

    const now = sample.timeMs ?? Date.now();
    const wasSingleRotate = this.pointers.size === 1 && this.mode === 'one_finger_rotate';
    this.pointers.delete(sample.pointerId);

    if (this.pointers.size === 0) {
      // Check clean single-pointer tap
      let tap: TapCandidate | null = null;
      if (wasSingleRotate && !this.tapInvalidated) {
        const travel = Math.hypot(sample.clientX - this.tapDownX, sample.clientY - this.tapDownY);
        const duration = now - this.tapDownTimeMs;
        if (travel <= 10 && duration <= 700) {
          tap = { clientX: sample.clientX, clientY: sample.clientY };
          this.velAzimuth = 0;
          this.velPolar = 0;
        }
      }
      // If user paused finger before lifting (> 95ms since last move), kill stale inertia
      if (now - this.lastMoveTimeMs > 95) {
        this.velAzimuth = 0;
        this.velPolar = 0;
      }
      this.mode = 'idle';
      this.prevPinchDist = 0;
      return tap;
    }

    if (this.pointers.size === 1) {
      // Seamless 2 -> 1 finger transition: re-anchor remaining pointer cleanly with ZERO jump
      const [remaining] = Array.from(this.pointers.values());
      this.mode = 'one_finger_rotate';
      this.lastSingleX = remaining.x;
      this.lastSingleY = remaining.y;
      this.lastMoveTimeMs = now;
      this.velAzimuth = 0;
      this.velPolar = 0;
      this.prevPinchDist = 0;
      this.tapInvalidated = true;
    }

    return null;
  }

  public handlePointerCancel(pointerId: number): void {
    if (!this.pointers.has(pointerId)) return;
    this.cancelAll();
  }

  public handleWheelZoom(deltaY: number): void {
    if (!this.enabled || !Number.isFinite(deltaY) || deltaY === 0) return;
    this.onUserInteractionStart?.();
    const clampedStep = clamp(deltaY / 120, -2.5, 2.5);
    const factor = Math.pow(1 + clampedStep * 0.11, this.settings.zoomSensitivity);
    this.distance = clamp(this.distance * factor, this.bounds.minDistance, this.bounds.maxDistance);
  }

  public zoomByFactor(factor: number): void {
    if (!this.enabled || !Number.isFinite(factor) || factor <= 0) return;
    this.onUserInteractionStart?.();
    this.distance = clamp(this.distance * factor, this.bounds.minDistance, this.bounds.maxDistance);
  }

  public applyKeyboardDelta(dYaw: number, dPitch: number, dZoomFactor: number): void {
    if (!this.enabled) return;
    this.velAzimuth = 0;
    this.velPolar = 0;
    this.azimuth += dYaw;
    this.polar = clamp(this.polar + dPitch, this.bounds.minPolar, this.bounds.maxPolar);
    if (dZoomFactor !== 1) {
      this.distance = clamp(
        this.distance * dZoomFactor,
        this.bounds.minDistance,
        this.bounds.maxDistance,
      );
    }
  }

  /**
   * Advances frame-rate-independent inertial momentum decay when idle.
   */
  public step(dtSec: number): void {
    if (!this.enabled || this.pointers.size > 0 || !this.settings.inertiaEnabled) {
      return;
    }
    const dt = clamp(dtSec, 0.001, 0.05);
    if (Math.abs(this.velAzimuth) < 1e-4 && Math.abs(this.velPolar) < 1e-4) {
      this.velAzimuth = 0;
      this.velPolar = 0;
      return;
    }

    this.azimuth += this.velAzimuth * dt;
    const nextPolar = this.polar + this.velPolar * dt;
    if (nextPolar <= this.bounds.minPolar || nextPolar >= this.bounds.maxPolar) {
      this.polar = clamp(nextPolar, this.bounds.minPolar, this.bounds.maxPolar);
      this.velPolar = 0; // Never bounce or flip at poles
    } else {
      this.polar = nextPolar;
    }

    // Frame-rate-independent exponential decay (zero jitter, zero overshoot)
    const decay = Math.exp(-6.4 * dt);
    this.velAzimuth *= decay;
    this.velPolar *= decay;

    if (Math.abs(this.velAzimuth) < 0.0015) this.velAzimuth = 0;
    if (Math.abs(this.velPolar) < 0.0015) this.velPolar = 0;
  }

  private reanchorTwoFingerReference(): void {
    const [p1, p2] = Array.from(this.pointers.values());
    if (!p1 || !p2) return;
    this.prevPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    this.prevMidX = (p1.x + p2.x) * 0.5;
    this.prevMidY = (p1.y + p2.y) * 0.5;
  }

  private applyBoundedPanDelta(screenDx: number, screenDy: number): void {
    if (screenDx === 0 && screenDy === 0) return;
    const normScale = Math.max(260, Math.min(this.viewportWidth, this.viewportHeight));
    const panScale = (this.distance / normScale) * 0.72 * this.settings.panSensitivity;

    // Camera-aligned tangent basis from spherical (azimuth, polar)
    const sinTheta = Math.sin(this.azimuth);
    const cosTheta = Math.cos(this.azimuth);
    const sinPhi = Math.sin(this.polar);
    const cosPhi = Math.cos(this.polar);

    // Right vector = (cosTheta, 0, -sinTheta)
    const rightX = cosTheta;
    const rightY = 0;
    const rightZ = -sinTheta;

    // Up vector in camera plane = (-cosPhi * sinTheta, sinPhi, -cosPhi * cosTheta)
    const upX = -cosPhi * sinTheta;
    const upY = sinPhi;
    const upZ = -cosPhi * cosTheta;

    // Dragging fingers right moves the camera target left so the globe tracks naturally beneath fingers
    this.targetOffset.x += (-rightX * screenDx + upX * screenDy) * panScale;
    this.targetOffset.y += (-rightY * screenDx + upY * screenDy) * panScale;
    this.targetOffset.z += (-rightZ * screenDx + upZ * screenDy) * panScale;

    // Clamp target offset radius so the globe can never drift off-screen
    const len = Math.hypot(this.targetOffset.x, this.targetOffset.y, this.targetOffset.z);
    if (len > this.bounds.maxPanOffset) {
      const s = this.bounds.maxPanOffset / len;
      this.targetOffset.x *= s;
      this.targetOffset.y *= s;
      this.targetOffset.z *= s;
    }
  }
}
