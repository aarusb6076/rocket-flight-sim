/**
 * ATMOSPHERE: air density (kg/m^3) at height h (m) above the launch site.
 * siteAltitude: launch site height above mean sea level (m). groundTempC: ground temperature (°C).
 */
export function density(h: number, siteAltitude: number, groundTempC: number): number {
  const T = groundTempC + 273.15 - 0.0065 * h; // ATMOSPHERE: T = T_ground - 0.0065*h_above_ground, in kelvin
  const hMsl = siteAltitude + h; // ATMOSPHERE: h_msl = site_altitude + h
  const p = 101325 * ((288.15 - 0.0065 * hMsl) / 288.15) ** 5.256; // ATMOSPHERE: p
  return p / (287.05 * T); // ATMOSPHERE: rho = p / (287.05 * T)
}
