import * as THREE from 'three';

export const TRACK_DEFS = {
  neon_circuit: {
    name: 'NEON CIRCUIT',
    difficulty: 'EASY',
    halfWidth: 9.5,
    points: [
      [0, 0, 0], [60, 0, -8], [120, 0, 0], [160, 0, 35], [172, 0, 95],
      [145, 0, 148], [85, 0, 172], [20, 0, 176], [-42, 0, 166],
      [-92, 0, 136], [-116, 0, 85], [-118, 0, 32], [-95, 0, -18],
      [-52, 0, -44], [-10, 0, -36],
    ],
  },
  skyline_loop: {
    name: 'SKYLINE LOOP',
    difficulty: 'MEDIUM',
    halfWidth: 9.0,
    points: [
      [0, 0, 0], [55, 0, 12], [95, 0, 50], [105, 0, 100], [80, 0, 140],
      [35, 0, 152], [-10, 0, 138], [-30, 0, 100], [-65, 0, 92],
      [-95, 0, 115], [-130, 0, 108], [-145, 0, 62], [-128, 0, 18],
      [-90, 0, -12], [-48, 0, -28], [-8, 0, -22],
    ],
  },
  orbital_ring: {
    name: 'ORBITAL RING',
    difficulty: 'HARD',
    halfWidth: 10.0,
    points: [
      [0, 0, 0], [70, 0, 5], [130, 0, 30], [165, 0, 80], [165, 0, 140],
      [130, 0, 185], [70, 0, 205], [0, 0, 210], [-70, 0, 205],
      [-130, 0, 185], [-165, 0, 140], [-165, 0, 80], [-130, 0, 30],
      [-70, 0, 5],
    ],
  },
};

export function buildTrack(trackId) {
  const def = TRACK_DEFS[trackId] || TRACK_DEFS.neon_circuit;
  const pts = def.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  const N = 700;
  const totalLength = curve.getLength();
  const samples = [];
  for (let i = 0; i < N; i++) {
    const t = i / N;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    tan.y = 0;
    tan.normalize();
    // horizontal side vector
    const side = new THREE.Vector3(tan.z, 0, -tan.x).normalize();
    samples.push({ p, tan, side, t, dist: t * totalLength });
  }
  return {
    id: trackId,
    def,
    samples,
    curve,
    totalLength,
    halfWidth: def.halfWidth,
    spacing: totalLength / N,
    N,
  };
}

export function sampleAt(track, idx) {
  const N = track.samples.length;
  const i = ((Math.floor(idx) % N) + N) % N;
  return track.samples[i];
}

export function sampleArrayAt(track, idx) {
  const N = track.samples.length;
  const i = ((idx % N) + N) % N;
  return track.samples[i];
}
