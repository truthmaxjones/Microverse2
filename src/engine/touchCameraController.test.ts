import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TOUCH_CAMERA_BOUNDS,
  TouchCameraController,
} from './touchCameraController';

test('1-finger drag rotates globe smoothly, clamps polar angle safely, and glides with decaying inertia', () => {
  const ctrl = new TouchCameraController();
  ctrl.setViewportSize(844, 390);
  const startAz = ctrl.azimuth;
  const startPol = ctrl.polar;

  ctrl.handlePointerDown({ pointerId: 1, clientX: 400, clientY: 200, pointerType: 'touch', timeMs: 1000 });
  ctrl.handlePointerMove({ pointerId: 1, clientX: 460, clientY: 170, pointerType: 'touch', timeMs: 1016 });
  ctrl.handlePointerMove({ pointerId: 1, clientX: 520, clientY: 145, pointerType: 'touch', timeMs: 1032 });

  assert.notEqual(ctrl.azimuth, startAz);
  assert.notEqual(ctrl.polar, startPol);
  assert.ok(ctrl.polar >= DEFAULT_TOUCH_CAMERA_BOUNDS.minPolar);
  assert.ok(ctrl.polar <= DEFAULT_TOUCH_CAMERA_BOUNDS.maxPolar);

  // Release promptly after flick -> inertia carries smoothly and decays to rest
  const tap = ctrl.handlePointerUp({ pointerId: 1, clientX: 520, clientY: 145, pointerType: 'touch', timeMs: 1040 });
  assert.equal(tap, null, 'Drag gesture must never trigger a tap');
  assert.equal(ctrl.hasActiveInertia(), true);

  const azAfterRelease = ctrl.azimuth;
  for (let i = 0; i < 60; i++) {
    ctrl.step(1 / 60);
  }
  assert.notEqual(ctrl.azimuth, azAfterRelease, 'Inertia should continue gliding after flick release');
  assert.ok(Math.abs(ctrl.getSnapshot().velAzimuth) < 0.05, 'Inertia should smoothly decay toward rest');

  // Extreme vertical drag must never flip past poles
  ctrl.handlePointerDown({ pointerId: 2, clientX: 400, clientY: 350, pointerType: 'touch', timeMs: 2000 });
  ctrl.handlePointerMove({ pointerId: 2, clientX: 400, clientY: -2000, pointerType: 'touch', timeMs: 2020 });
  assert.ok(ctrl.polar <= DEFAULT_TOUCH_CAMERA_BOUNDS.maxPolar);
  assert.ok(ctrl.polar >= DEFAULT_TOUCH_CAMERA_BOUNDS.minPolar);
  ctrl.handlePointerUp({ pointerId: 2, clientX: 400, clientY: -2000, pointerType: 'touch', timeMs: 2030 });
});

test('2-finger pinch zoom scales distance continuously within safe bounds', () => {
  const ctrl = new TouchCameraController();
  ctrl.setViewportSize(844, 390);
  const initialDist = ctrl.distance;

  // Two fingers start 120px apart
  ctrl.handlePointerDown({ pointerId: 1, clientX: 360, clientY: 195, pointerType: 'touch', timeMs: 100 });
  ctrl.handlePointerDown({ pointerId: 2, clientX: 480, clientY: 195, pointerType: 'touch', timeMs: 110 });
  assert.equal(ctrl.getMode(), 'two_finger_pinch_pan');

  // Spread apart to 240px -> zooms IN (smaller distance)
  ctrl.handlePointerMove({ pointerId: 1, clientX: 300, clientY: 195, pointerType: 'touch', timeMs: 126 });
  ctrl.handlePointerMove({ pointerId: 2, clientX: 540, clientY: 195, pointerType: 'touch', timeMs: 126 });
  const zoomedInDist = ctrl.distance;
  assert.ok(zoomedInDist < initialDist, `Expected spread pinch to zoom in (${zoomedInDist} < ${initialDist})`);
  assert.ok(zoomedInDist >= DEFAULT_TOUCH_CAMERA_BOUNDS.minDistance);

  // Pinch inward to 80px -> zooms OUT (larger distance)
  ctrl.handlePointerMove({ pointerId: 1, clientX: 380, clientY: 195, pointerType: 'touch', timeMs: 142 });
  ctrl.handlePointerMove({ pointerId: 2, clientX: 460, clientY: 195, pointerType: 'touch', timeMs: 142 });
  assert.ok(ctrl.distance > zoomedInDist, 'Expected inward pinch to zoom out');
  assert.ok(ctrl.distance <= DEFAULT_TOUCH_CAMERA_BOUNDS.maxDistance);
});

test('2-finger pan offsets camera target smoothly and clamps within maxPanOffset', () => {
  const ctrl = new TouchCameraController();
  ctrl.setViewportSize(844, 390);

  ctrl.handlePointerDown({ pointerId: 1, clientX: 360, clientY: 180, pointerType: 'touch', timeMs: 100 });
  ctrl.handlePointerDown({ pointerId: 2, clientX: 460, clientY: 180, pointerType: 'touch', timeMs: 105 });

  // Move both fingers together by +100px right and +60px down (constant separation -> pure pan)
  for (let step = 1; step <= 8; step++) {
    ctrl.handlePointerMove({ pointerId: 1, clientX: 360 + step * 40, clientY: 180 + step * 25, pointerType: 'touch', timeMs: 105 + step * 16 });
    ctrl.handlePointerMove({ pointerId: 2, clientX: 460 + step * 40, clientY: 180 + step * 25, pointerType: 'touch', timeMs: 105 + step * 16 });
  }

  const offsetLen = Math.hypot(ctrl.targetOffset.x, ctrl.targetOffset.y, ctrl.targetOffset.z);
  assert.ok(offsetLen > 0.05, 'Two-finger pan should move targetOffset');
  assert.ok(
    offsetLen <= DEFAULT_TOUCH_CAMERA_BOUNDS.maxPanOffset + 1e-6,
    `Two-finger pan must remain bounded (${offsetLen} <= ${DEFAULT_TOUCH_CAMERA_BOUNDS.maxPanOffset})`,
  );

  ctrl.resetTargetOffset();
  assert.deepEqual(ctrl.targetOffset, { x: 0, y: 0, z: 0 });
});

test('Simultaneous pinch + pan and jump-free 1 <-> 2 finger transitions never jump or emit false taps', () => {
  const ctrl = new TouchCameraController();
  ctrl.setViewportSize(844, 390);

  // Start with 1 finger rotating
  ctrl.handlePointerDown({ pointerId: 10, clientX: 350, clientY: 200, pointerType: 'touch', timeMs: 100 });
  ctrl.handlePointerMove({ pointerId: 10, clientX: 390, clientY: 200, pointerType: 'touch', timeMs: 116 });
  const distBeforeSecond = ctrl.distance;
  const azBeforeSecond = ctrl.azimuth;

  // Add second finger -> mode transitions cleanly with ZERO immediate jump
  ctrl.handlePointerDown({ pointerId: 20, clientX: 510, clientY: 200, pointerType: 'touch', timeMs: 124 });
  assert.equal(ctrl.getMode(), 'two_finger_pinch_pan');
  assert.equal(ctrl.distance, distBeforeSecond);
  assert.equal(ctrl.azimuth, azBeforeSecond);

  // Simultaneous spread (zoom in) + rightward midpoint shift (pan)
  ctrl.handlePointerMove({ pointerId: 10, clientX: 370, clientY: 215, pointerType: 'touch', timeMs: 140 });
  ctrl.handlePointerMove({ pointerId: 20, clientX: 570, clientY: 215, pointerType: 'touch', timeMs: 140 });
  assert.ok(ctrl.distance < distBeforeSecond, 'Simultaneous gesture should zoom');
  assert.ok(
    Math.hypot(ctrl.targetOffset.x, ctrl.targetOffset.y, ctrl.targetOffset.z) > 0.01,
    'Simultaneous gesture should pan',
  );

  // Lift second finger (2 -> 1 transition) -> zero jump on remaining finger and no false tap
  const azBeforeLift = ctrl.azimuth;
  const polBeforeLift = ctrl.polar;
  const tapOnSecondLift = ctrl.handlePointerUp({ pointerId: 20, clientX: 570, clientY: 215, pointerType: 'touch', timeMs: 160 });
  assert.equal(tapOnSecondLift, null);
  assert.equal(ctrl.getMode(), 'one_finger_rotate');
  assert.equal(ctrl.azimuth, azBeforeLift);
  assert.equal(ctrl.polar, polBeforeLift);

  // Small move on remaining finger rotates smoothly without snapping to old single-finger coordinate
  ctrl.handlePointerMove({ pointerId: 10, clientX: 374, clientY: 215, pointerType: 'touch', timeMs: 176 });
  assert.ok(
    Math.abs(ctrl.azimuth - azBeforeLift) < 0.08,
    `Expected tiny smooth rotation after 2->1 lift, got delta ${Math.abs(ctrl.azimuth - azBeforeLift)}`,
  );

  // Lifting remaining finger after multi-touch must NOT fire a tap
  const tapAfterMulti = ctrl.handlePointerUp({ pointerId: 10, clientX: 374, clientY: 215, pointerType: 'touch', timeMs: 190 });
  assert.equal(tapAfterMulti, null);
  assert.equal(ctrl.getMode(), 'idle');
});

test('Clean single tap, pointer cancel recovery, wheel zoom, and keyboard controls', () => {
  const ctrl = new TouchCameraController();
  ctrl.setViewportSize(844, 390);

  // Clean quick tap within 10px returns TapCandidate
  ctrl.handlePointerDown({ pointerId: 5, clientX: 410, clientY: 195, pointerType: 'touch', timeMs: 500 });
  const tap = ctrl.handlePointerUp({ pointerId: 5, clientX: 413, clientY: 197, pointerType: 'touch', timeMs: 590 });
  assert.deepEqual(tap, { clientX: 413, clientY: 197 });

  // Pointer cancel cleanly resets active pointers and stops inertia
  ctrl.handlePointerDown({ pointerId: 6, clientX: 300, clientY: 200, pointerType: 'touch', timeMs: 700 });
  ctrl.handlePointerDown({ pointerId: 7, clientX: 450, clientY: 200, pointerType: 'touch', timeMs: 710 });
  ctrl.handlePointerCancel(6);
  assert.equal(ctrl.getActivePointerCount(), 0);
  assert.equal(ctrl.getMode(), 'idle');
  assert.equal(ctrl.hasActiveInertia(), false);

  // Desktop wheel zoom and keyboard delta
  const d0 = ctrl.distance;
  ctrl.handleWheelZoom(-120);
  assert.ok(ctrl.distance < d0);
  const az0 = ctrl.azimuth;
  ctrl.applyKeyboardDelta(0.2, 0.1, 1.05);
  assert.ok(ctrl.azimuth > az0);
});
