import { describe, expect, it } from 'vitest';
import { density } from '../src/physics/atmosphere.ts';
import { need } from '../src/physics/types.ts';
import { fixture, r1 } from './inputs.ts';

describe('ATMOSPHERE row', () => {
  it('T5 checkpoint: density(0, 0, 15) is 1.225 within 0.001', () => {
    expect(Math.abs(density(0, 0, 15) - 1.225)).toBeLessThan(0.001);
  });
  it('1000 m above a sea-level site at 15 °C', () => {
    // T = 281.65 K, p = 101325 * (281.65/288.15)^5.256 = 89875 Pa, rho = p / (287.05 * T)
    expect(density(1000, 0, 15)).toBeCloseTo(1.1117, 4);
  });
  it('R01 ground density matches rho_ground in fixtures/r1_hand.json within 0.001', () => {
    const { site_altitude, ground_temp_c } = r1.launch;
    const rho = density(0, need(site_altitude, 'launch.site_altitude'), need(ground_temp_c, 'launch.ground_temp_c'));
    expect(Math.abs(rho - fixture('rho_ground'))).toBeLessThan(0.001);
  });
});
