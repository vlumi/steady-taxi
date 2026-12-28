const SEMI_MAJOR_AXIS = 6378137;
const FLATTENING = 1 / 298.257223563;
const SCALE = 0.9996;
const FALSE_EASTING = 500000;
const MGRS_SQUARE = 100000;

export type Projector = (latitude: number, longitude: number) => { x: number; y: number };

/**
 * Autoware's MGRS projector: metres within the 100 km MGRS square, which is
 * the UTM coordinate modulo 100 km. Northern hemisphere only.
 */
export function mgrsProjector(mgrsGrid: string): Projector {
  const zone = Number.parseInt(mgrsGrid, 10);
  if (!Number.isInteger(zone) || zone < 1 || zone > 60) {
    throw new Error(`not an MGRS grid: ${mgrsGrid}`);
  }
  return (latitude, longitude) => {
    const { easting, northing } = utm(latitude, longitude, zone);
    return { x: easting % MGRS_SQUARE, y: northing % MGRS_SQUARE };
  };
}

function utm(latitude: number, longitude: number, zone: number) {
  const e2 = FLATTENING * (2 - FLATTENING);
  const ep2 = e2 / (1 - e2);
  const phi = radians(latitude);
  const centralMeridian = radians((zone - 1) * 6 - 180 + 3);

  const n = SEMI_MAJOR_AXIS / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const t = Math.tan(phi) ** 2;
  const c = ep2 * Math.cos(phi) ** 2;
  const a = Math.cos(phi) * (radians(longitude) - centralMeridian);
  const m =
    SEMI_MAJOR_AXIS *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));

  const easting =
    SCALE *
      n *
      (a +
        ((1 - t + c) * a ** 3) / 6 +
        ((5 - 18 * t + t ** 2 + 72 * c - 58 * ep2) * a ** 5) / 120) +
    FALSE_EASTING;
  const northing =
    SCALE *
    (m +
      n *
        Math.tan(phi) *
        (a ** 2 / 2 +
          ((5 - t + 9 * c + 4 * c ** 2) * a ** 4) / 24 +
          ((61 - 58 * t + t ** 2 + 600 * c - 330 * ep2) * a ** 6) / 720));
  return { easting, northing };
}

function radians(degrees: number) {
  return (degrees * Math.PI) / 180;
}

export type Unprojector = (x: number, y: number) => { latitude: number; longitude: number };

const METRES_PER_DEGREE = (Math.PI / 180) * SEMI_MAJOR_AXIS;

/**
 * The inverse of a projector near a known coordinate, by stepping towards the
 * target with the rough size of a degree there until the projection agrees.
 */
export function unprojectorNear(
  project: Projector,
  near: { latitude: number; longitude: number },
): Unprojector {
  return (x, y) => {
    let { latitude, longitude } = near;
    for (let step = 0; step < 20; step++) {
      const reached = project(latitude, longitude);
      latitude += (y - reached.y) / METRES_PER_DEGREE;
      longitude += (x - reached.x) / (METRES_PER_DEGREE * Math.cos(radians(latitude)));
    }
    return { latitude, longitude };
  };
}
