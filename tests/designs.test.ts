import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadDesign, ROOT } from '../scripts/load.ts';
import { checkSections } from '../src/predict.ts';

describe('designs/', () => {
  const ids = Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, '0'));
  it('holds one file for each of R01 to R10', () => {
    const files = readdirSync(`${ROOT}/designs`).filter((f) => f.endsWith('.json'));
    expect(files.sort()).toEqual(ids.map((n) => `r${n}.json`));
  });
  it.each(ids)('R%s is named after its file and has every section and no unknown key', (n) => {
    const design = loadDesign(`designs/r${n}.json`);
    expect(design.name).toBe(`R${n}`);
    expect(() => checkSections(design)).not.toThrow();
  });
});
