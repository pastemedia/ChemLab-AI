export type Shape = [number, number][];

export const VERTEX_SHADER =
  "varying vec3 N;varying float h;void main(){N=normalMatrix*normal;h=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";

export const FRAGMENT_SHADER = `
varying vec3 N;varying vec3 P; varying float h;
uniform vec3 dye;uniform float liquid;
void main(){
vec3 n=normalize(N);float x=n.x;float f=pow(1.-abs(n.z),2.);
float light=pow(max(0.,1.-abs(x+.61)*4.),2.)*.62+pow(max(0.,1.-abs(x+.34)*50.),2.)*.75+pow(max(0.,1.-abs(x-.78)*8.),2.)*.75;
float edge=smoothstep(.68,1.,f);
if(liquid>0.){
vec3 col=mix(dye,vec3(.96,1.,1.),.055+.054*cos(x*4.+1.)+.054*h);
col*=.83+.18*smoothstep(0.,.25,h)-.17*f;
col+=vec3(.09)*light;
gl_FragColor=vec4(col,.96);
}else{
vec3 col=mix(vec3(.91,.97,1.),vec3(.26,.38,.6),smoothstep(.10,.99,f));
gl_FragColor=vec4(mix(col,vec3(1.),light),.085+f*.75+light*.97);
}
}`;

export type GlassGeometry = {
  path: Shape;
  radiusBase: number;
  neckRadius: number;
  height: number;
  levelFor: (fraction: number) => number;
  showMarks: boolean;
  isFlaskMarks: boolean;
  hasStopcock: boolean;
  stopcockY?: number;
  hasCalibrationMark: boolean;
  calibrationY?: number;
  hasBaseRing: boolean;
  hasSideArm?: boolean;
  hasSchlenkValve?: boolean;
  hasFrit?: boolean;
  hasCondenserJacket?: boolean;
  liquidBottomY?: number;
  isCeramic: boolean;
};

export function interpolateRadius(path: Shape, y: number) {
  if (y <= path[0][1]) return Math.max(0.06, path[0][0] - 0.045);
  for (let i = 1; i < path.length; i++) {
    const [r0, y0] = path[i - 1];
    const [r1, y1] = path[i];
    if (y <= y1) {
      const t = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
      return Math.max(0.06, r0 + (r1 - r0) * t - 0.045);
    }
  }
  return Math.max(0.06, path[path.length - 1][0] - 0.045);
}

export function buildSphereBulb(
  centerY: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  segments = 16,
): Shape {
  const points: Shape = [];
  for (let i = 0; i <= segments; i++) {
    const theta = startAngle + ((endAngle - startAngle) * i) / segments;
    points.push([
      Math.max(0.08, Math.sin(theta) * radius),
      centerY - Math.cos(theta) * radius,
    ]);
  }
  return points;
}

export function getGlassGeometry(type: string, cap: number): GlassGeometry {
  if (type === "Flask") {
    const height = 3.25;
    return {
      path: [
        [0.84, 0.08],
        [0.98, 0.12],
        [1.05, 0.23],
        [1.045, 0.36],
        [1, 0.5],
        [0.42, 1.97],
        [0.37, 2.17],
        [0.37, height],
      ],
      radiusBase: 1.05,
      neckRadius: 0.37,
      height,
      levelFor: (fraction) => 0.14 + 1.91 * (1 - Math.pow(1 - fraction, 0.58)),
      showMarks: false,
      isFlaskMarks: true,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Large beaker") {
    const radiusBase = 1.18;
    const height = 2.65;
    return {
      path: [
        [radiusBase - 0.13, 0.07],
        [radiusBase - 0.04, 0.11],
        [radiusBase, 0.2],
        [radiusBase, height - 0.05],
        [radiusBase + 0.03, height],
      ],
      radiusBase,
      neckRadius: radiusBase,
      height,
      levelFor: (fraction) => 0.14 + (height - 0.26) * 0.9 * fraction,
      showMarks: true,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Round-bottom flask") {
    const bulb = buildSphereBulb(1.06, 0.96, 0.36, 2.83, 18);
    const height = 3.15;
    return {
      path: [
        [0.34, 0.14],
        ...bulb.slice(1),
        [0.3, 2.04],
        [0.3, height - 0.04],
        [0.33, height],
      ],
      radiusBase: 0.98,
      neckRadius: 0.3,
      height,
      levelFor: (fraction) => 0.18 + 1.78 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: true,
      isCeramic: false,
    };
  }

  if (type === "Volumetric flask") {
    const height = 3.55;
    return {
      path: [
        [0.62, 0.08],
        [0.86, 0.14],
        [0.96, 0.34],
        [0.95, 0.62],
        [0.84, 0.96],
        [0.58, 1.38],
        [0.24, 1.84],
        [0.21, 2.05],
        [0.21, height - 0.04],
        [0.24, height],
      ],
      radiusBase: 0.96,
      neckRadius: 0.21,
      height,
      levelFor: (fraction) => 0.14 + 2.48 * Math.pow(fraction, 0.85),
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: true,
      calibrationY: 2.68,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Florence flask") {
    const bulb = buildSphereBulb(1.16, 1.12, 0.62, 2.81, 18);
    const height = 3.35;
    return {
      path: [
        [0.64, 0.08],
        [0.78, 0.14],
        ...bulb.slice(2),
        [0.36, 2.28],
        [0.36, height - 0.04],
        [0.39, height],
      ],
      radiusBase: 1.12,
      neckRadius: 0.36,
      height,
      levelFor: (fraction) => 0.15 + 2.05 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Burette") {
    const radiusBase = 0.24;
    const height = 3.65;
    return {
      path: [
        [0.12, 0.08],
        [0.24, 0.3],
        [radiusBase, 0.56],
        [radiusBase, height - 0.05],
        [radiusBase + 0.025, height],
      ],
      radiusBase,
      neckRadius: radiusBase,
      height,
      levelFor: (fraction) => 0.58 + (height - 0.72) * 0.9 * fraction,
      showMarks: true,
      isFlaskMarks: false,
      hasStopcock: true,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Reagent bottle") {
    const height = 2.68;
    return {
      path: [
        [0.88, 0.08],
        [0.98, 0.13],
        [1.02, 0.22],
        [1.02, 1.9],
        [0.94, 2.08],
        [0.68, 2.24],
        [0.42, 2.34],
        [0.42, height - 0.04],
        [0.45, height],
      ],
      radiusBase: 1.02,
      neckRadius: 0.42,
      height,
      levelFor: (fraction) => 0.14 + 1.95 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Evaporating dish") {
    const height = 0.92;
    return {
      path: [
        [0.54, 0.08],
        [0.72, 0.14],
        [0.9, 0.34],
        [1.04, 0.62],
        [1.12, height - 0.04],
        [1.16, height],
      ],
      radiusBase: 1.12,
      neckRadius: 1.12,
      height,
      levelFor: (fraction) => 0.14 + (height - 0.22) * 0.85 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: true,
    };
  }

  if (type === "Crucible") {
    const height = 1.18;
    return {
      path: [
        [0.38, 0.08],
        [0.44, 0.14],
        [0.54, 0.56],
        [0.64, 0.96],
        [0.68, height - 0.04],
        [0.71, height],
      ],
      radiusBase: 0.68,
      neckRadius: 0.68,
      height,
      levelFor: (fraction) => 0.14 + (height - 0.24) * 0.88 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: true,
    };
  }

  if (type === "Büchner flask") {
    const height = 3.2;
    return {
      path: [
        [0.86, 0.08],
        [1, 0.12],
        [1.06, 0.23],
        [1.05, 0.36],
        [1.01, 0.5],
        [0.44, 1.98],
        [0.39, 2.2],
        [0.39, height],
      ],
      radiusBase: 1.06,
      neckRadius: 0.39,
      height,
      levelFor: (fraction) => 0.14 + 1.9 * (1 - Math.pow(1 - fraction, 0.58)),
      showMarks: false,
      isFlaskMarks: true,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      hasSideArm: true,
      isCeramic: false,
    };
  }

  if (type === "Schlenk flask") {
    const bulb = buildSphereBulb(0.95, 0.82, 0.4, 2.8, 16);
    const height = 3.05;
    return {
      path: [
        [0.32, 0.14],
        ...bulb.slice(1),
        [0.28, 1.82],
        [0.28, height - 0.04],
        [0.31, height],
      ],
      radiusBase: 0.84,
      neckRadius: 0.28,
      height,
      levelFor: (fraction) => 0.18 + 1.56 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: true,
      hasSchlenkValve: true,
      isCeramic: false,
    };
  }

  if (type === "Sample vial") {
    const radiusBase = 0.28;
    const height = 1.45;
    return {
      path: [
        [0.22, 0.07],
        [0.27, 0.1],
        [radiusBase, 0.16],
        [radiusBase, 1.12],
        [0.22, 1.24],
        [0.22, height - 0.04],
        [0.24, height],
      ],
      radiusBase,
      neckRadius: 0.22,
      height,
      levelFor: (fraction) => 0.14 + 0.96 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Separatory funnel") {
    const height = 3.15;
    return {
      path: [
        [0.12, 0.08],
        [0.12, 0.62],
        [0.24, 0.88],
        [0.64, 1.38],
        [0.88, 1.85],
        [0.84, 2.22],
        [0.58, 2.55],
        [0.28, 2.75],
        [0.28, height - 0.04],
        [0.31, height],
      ],
      radiusBase: 0.88,
      neckRadius: 0.28,
      height,
      levelFor: (fraction) => 0.68 + 1.82 * Math.pow(fraction, 0.72),
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: true,
      stopcockY: 0.48,
      hasCalibrationMark: false,
      hasBaseRing: false,
      liquidBottomY: 0.66,
      isCeramic: false,
    };
  }

  if (type === "Chromatography column") {
    const radiusBase = 0.3;
    const height = 3.5;
    return {
      path: [
        [0.12, 0.08],
        [0.3, 0.34],
        [radiusBase, 0.58],
        [radiusBase, height - 0.05],
        [radiusBase + 0.025, height],
      ],
      radiusBase,
      neckRadius: radiusBase,
      height,
      levelFor: (fraction) => 0.6 + (height - 0.75) * 0.9 * fraction,
      showMarks: true,
      isFlaskMarks: false,
      hasStopcock: true,
      stopcockY: 0.34,
      hasCalibrationMark: false,
      hasBaseRing: false,
      hasFrit: true,
      liquidBottomY: 0.56,
      isCeramic: false,
    };
  }

  if (type === "Condenser setup") {
    const bulb = buildSphereBulb(1.02, 0.94, 0.44, 2.82, 16);
    const height = 3.55;
    return {
      path: [
        [0.42, 0.12],
        ...bulb.slice(1),
        [0.28, 1.98],
        [0.28, height - 0.04],
        [0.31, height],
      ],
      radiusBase: 0.96,
      neckRadius: 0.28,
      height,
      levelFor: (fraction) => 0.16 + 1.66 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: true,
      hasCondenserJacket: true,
      isCeramic: false,
    };
  }

  // Standard Beaker, Test tube, and Graduated Cylinder
  const isThin = cap <= 100;
  const radiusBase = isThin ? 0.35 : 1;
  const height = isThin ? 2.92 : 2.22;
  return {
    path: [
      [radiusBase - 0.12, 0.07],
      [radiusBase - 0.04, 0.1],
      [radiusBase, 0.19],
      [radiusBase, height - 0.05],
      [radiusBase + 0.025, height],
    ],
    radiusBase,
    neckRadius: radiusBase,
    height,
    levelFor: (fraction) => 0.14 + (height - 0.24) * 0.9 * fraction,
    showMarks: true,
    isFlaskMarks: false,
    hasStopcock: false,
    hasCalibrationMark: false,
    hasBaseRing: false,
    isCeramic: false,
  };
}
