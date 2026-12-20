import { describe, expect, it } from 'vitest';
import { ignite, seededGrid, step, summary, SIZE, RESOLUTION_M, STEP_MIN } from './simulation';

describe('local wildfire grid demonstration', () => {
  it('uses the mandatory grid and time configuration', () => {
    expect([SIZE, RESOLUTION_M, STEP_MIN]).toEqual([64, 100, 10]);
    expect(seededGrid(7)).toHaveLength(4096);
  });

  it('generates the same seeded landscape on repeat runs', () => {
    expect(seededGrid(19)).toEqual(seededGrid(19));
    expect(seededGrid(19)).not.toEqual(seededGrid(20));
  });

  it('places a fire and advances only computed cell states', () => {
    const before = ignite(seededGrid(), 30, 31);
    expect(before[31 * SIZE + 30].state).toBe(1);
    const after = step(before);
    expect(after).toHaveLength(4096);
    expect(after.some(cell => cell.state === 2)).toBe(true);
    expect(after.every(cell => [0,1,2,3].includes(cell.state))).toBe(true);
  });

  it('reports area from cell counts at one hectare per cell', () => {
    const grid = ignite(seededGrid());
    const result = summary(grid);
    expect(result.burning).toBe(1);
    expect(result.burned).toBe(0);
    expect(result.areaHa).toBe(1);
    expect(result.contained).toBe(false);
  });
});
