import { describe, expect, test } from 'bun:test';
import {
  ASSEMBLY_STEPS,
  assemblyStepBounds,
  assemblyStepStartProgress,
  demoFrameAt,
  fillDemoDetail,
} from '../src/utils/demoTimeline';

describe('demo timeline', () => {
  test('assembly steps accumulate layers monotonically', () => {
    const bounds = assemblyStepBounds();
    expect(bounds[0].start).toBe(0);
    expect(bounds[bounds.length - 1].end).toBeCloseTo(1);
    let prevCount = 0;
    for (let i = 0; i < ASSEMBLY_STEPS.length; i++) {
      const frame = demoFrameAt(bounds[i].start + 0.001, 'assembly');
      expect(frame.stepIndex).toBe(i);
      expect(frame.visibleLayers.length).toBeGreaterThanOrEqual(prevCount);
      prevCount = frame.visibleLayers.length;
    }
    const end = demoFrameAt(1, 'assembly');
    expect(end.visibleLayers).toContain('lid');
    expect(end.visibleLayers).toContain('components');
    expect(end.enclosureMode).toBe('solid');
    expect(end.cellReveal).toBe(1);
  });

  test('cells reveal only during cells step, grouped progress', () => {
    const bounds = assemblyStepBounds();
    const cellsIdx = ASSEMBLY_STEPS.findIndex((s) => s.id === 'cells');
    const before = demoFrameAt(bounds[cellsIdx].start - 0.001, 'assembly');
    expect(before.cellReveal).toBe(0);
    expect(before.visibleLayers).not.toContain('cells');
    const mid = demoFrameAt((bounds[cellsIdx].start + bounds[cellsIdx].end) / 2, 'assembly');
    expect(mid.cellReveal).toBeGreaterThan(0.2);
    expect(mid.cellReveal).toBeLessThan(1);
    expect(mid.highlight).toBe('cells');
  });

  test('camera moves smoothly between steps (no jumps)', () => {
    let prev = demoFrameAt(0, 'assembly').camera.azimuthDeg;
    for (let p = 0.01; p <= 1; p += 0.01) {
      const az = demoFrameAt(p, 'assembly').camera.azimuthDeg;
      expect(Math.abs(az - prev)).toBeLessThan(14);
      prev = az;
    }
  });

  test('orbit is solid full pack rotating 360', () => {
    const a = demoFrameAt(0, 'orbit');
    const b = demoFrameAt(1, 'orbit');
    expect(a.enclosureMode).toBe('solid');
    expect(a.visibleLayers.length).toBe(8);
    expect(Math.abs(b.camera.azimuthDeg - a.camera.azimuthDeg)).toBe(360);
  });

  test('explode wave peaks mid-way with axis guides', () => {
    expect(demoFrameAt(0, 'explode').explode).toBe(0);
    const mid = demoFrameAt(0.5, 'explode');
    expect(mid.explode).toBeGreaterThan(0.95);
    expect(mid.axisGuides).toBe(true);
    expect(demoFrameAt(1, 'explode').explode).toBeLessThan(0.01);
  });

  test('step jump progress lands inside the step', () => {
    for (let i = 0; i < ASSEMBLY_STEPS.length; i++) {
      expect(demoFrameAt(assemblyStepStartProgress(i), 'assembly').stepIndex).toBe(i);
    }
  });

  test('detail template fill', () => {
    expect(
      fillDemoDetail('{sp} · {voltage}V · {dims}', {
        sp: '12S4P',
        voltage: '38.4',
        capacity: '60',
        energy: '2.3',
        dims: '466×194×172',
      }),
    ).toBe('12S4P · 38.4V · 466×194×172');
  });
});
