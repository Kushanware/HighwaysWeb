import * as THREE from 'three';

function createCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

function finalizeTexture(canvas, { repeat = [1, 1], colorSpace = THREE.NoColorSpace, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.colorSpace = colorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Rich stylized meadow/soil/sand terrain color + roughness maps.
 * Balanced warm palette matching the cohesive low-poly simulation aesthetic.
 */
export function createTerrainTextures(size = 512, anisotropy = 4) {
  const colorCanvas = createCanvas(size);
  const ctx = colorCanvas.getContext('2d');
  const roughCanvas = createCanvas(size);
  const rCtx = roughCanvas.getContext('2d');

  // Warm sunlit meadow-sand base.
  ctx.fillStyle = '#c4b882';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e8e8e8';
  rCtx.fillRect(0, 0, size, size);

  const scale = size / 512;

  // Broad soft soil and sage-grass zones.
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rx = (18 + Math.random() * 44) * scale;
    const ry = rx * (0.55 + Math.random() * 0.45);
    const pick = Math.random();
    if (pick < 0.42) {
      ctx.fillStyle = `rgba(132, 148, 86, ${0.06 + Math.random() * 0.08})`;
    } else if (pick < 0.78) {
      ctx.fillStyle = `rgba(168, 142, 88, ${0.045 + Math.random() * 0.06})`;
    } else {
      ctx.fillStyle = `rgba(220, 206, 148, ${0.05 + Math.random() * 0.06})`;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    const rv = pick < 0.42 ? 235 : 210;
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.12)`;
    rCtx.beginPath();
    rCtx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine grass blades, pebbles, and soil grain.
  const speckleCount = Math.round(9500 * scale);
  for (let i = 0; i < speckleCount; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = (0.4 + Math.random() * 1.8) * scale;
    const pick = Math.random();
    if (pick < 0.36) {
      ctx.fillStyle = `rgba(98, 114, 58, ${0.07 + Math.random() * 0.1})`;
    } else if (pick < 0.72) {
      ctx.fillStyle = `rgba(116, 94, 56, ${0.05 + Math.random() * 0.1})`;
    } else {
      ctx.fillStyle = `rgba(246, 232, 182, ${0.06 + Math.random() * 0.09})`;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.6, r * 0.85, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: finalizeTexture(colorCanvas, {
      repeat: [6, 6],
      colorSpace: THREE.SRGBColorSpace,
      anisotropy,
    }),
    roughnessMap: finalizeTexture(roughCanvas, {
      repeat: [6, 6],
      colorSpace: THREE.NoColorSpace,
      anisotropy,
    }),
  };
}

/**
 * Tileable asphalt PBR map trio (base color, bump/grain, roughness with subtle lane wear).
 * UV.x runs across road width [0..1]; UV.y repeats along road length.
 */
export function createAsphaltTextures(baseHex = '#3b414b', size = 256, anisotropy = 4) {
  const cCanvas = createCanvas(size);
  const cCtx = cCanvas.getContext('2d');
  const bCanvas = createCanvas(size);
  const bCtx = bCanvas.getContext('2d');
  const rCanvas = createCanvas(size);
  const rCtx = rCanvas.getContext('2d');

  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  // Subtle longitudinal tire-wear tracks in each carriageway.
  for (const trackU of [0.22, 0.34, 0.66, 0.78]) {
    const x = trackU * size;
    const grad = cCtx.createLinearGradient(x - size * 0.08, 0, x + size * 0.08, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(20,22,26,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(x - size * 0.08, 0, size * 0.16, size);

    const rGrad = rCtx.createLinearGradient(x - size * 0.08, 0, x + size * 0.08, 0);
    rGrad.addColorStop(0, 'rgba(180,180,180,0)');
    rGrad.addColorStop(0.5, 'rgba(155,155,155,0.22)');
    rGrad.addColorStop(1, 'rgba(180,180,180,0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(x - size * 0.08, 0, size * 0.16, size);
  }

  // Fine mineral aggregate speckle for realistic surface crispness.
  const count = Math.round(size * size * 0.18);
  for (let i = 0; i < count; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const s = 1 + Math.random() * 1.4;
    const light = Math.random() > 0.5;
    cCtx.fillStyle = light ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
    cCtx.fillRect(x, y, s, s);
    bCtx.fillStyle = light ? 'rgba(210,210,210,0.22)' : 'rgba(55,55,55,0.22)';
    bCtx.fillRect(x, y, s, s);
  }

  return {
    map: finalizeTexture(cCanvas, {
      repeat: [1, 1],
      colorSpace: THREE.SRGBColorSpace,
      anisotropy,
    }),
    bumpMap: finalizeTexture(bCanvas, {
      repeat: [1, 1],
      colorSpace: THREE.NoColorSpace,
      anisotropy,
    }),
    roughnessMap: finalizeTexture(rCanvas, {
      repeat: [1, 1],
      colorSpace: THREE.NoColorSpace,
      anisotropy,
    }),
  };
}

/**
 * Tileable gravel/embankment shoulder texture.
 */
export function createShoulderTexture(size = 128, anisotropy = 2) {
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#6f6c61';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const s = 1 + Math.random() * 2;
    ctx.fillStyle = Math.random() > 0.48 ? 'rgba(230,220,192,0.12)' : 'rgba(40,36,30,0.16)';
    ctx.fillRect(x, y, s, s);
  }
  return finalizeTexture(canvas, {
    repeat: [2, 2],
    colorSpace: THREE.SRGBColorSpace,
    anisotropy,
  });
}

/**
 * Soft directional ripple bump map for water shimmering under sunlight.
 */
export function createWaterBumpTexture(size = 256) {
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rx = 10 + Math.random() * 24;
    const ry = 2.5 + Math.random() * 5;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(215,215,215,0.14)' : 'rgba(55,55,55,0.14)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (Math.random() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, {
    repeat: [4, 4],
    colorSpace: THREE.NoColorSpace,
    anisotropy: 2,
  });
}
