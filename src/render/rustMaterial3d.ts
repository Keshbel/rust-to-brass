import * as THREE from 'three';
import { DirtType, WORLD_HEIGHT, WORLD_WIDTH, type MetalTone } from '../data/types';
import { GRID_COLS, GRID_ROWS, type DirtGrid } from '../sim/dirtGrid';

export const WORLD_TO_3D = 0.01;

export function worldTo3D(wx: number, wy: number, y = 0): THREE.Vector3 {
  return new THREE.Vector3(
    (wx - WORLD_WIDTH * 0.5) * WORLD_TO_3D,
    y,
    (wy - WORLD_HEIGHT * 0.5) * WORLD_TO_3D,
  );
}

export function point3DToWorld(pt: THREE.Vector3): { x: number; y: number } {
  return {
    x: pt.x / WORLD_TO_3D + WORLD_WIDTH * 0.5,
    y: pt.z / WORLD_TO_3D + WORLD_HEIGHT * 0.5,
  };
}

/**
 * Holds a live GPU DataTexture of the DirtGrid so every 3D PBR mesh (gears, chassis,
 * pistons, pipes) dynamically reveals gleaming metal beneath matte rust/tar/armor.
 */
export class DirtTextureBridge {
  readonly data: Uint8Array;
  readonly texture: THREE.DataTexture;

  constructor() {
    this.data = new Uint8Array(GRID_COLS * GRID_ROWS * 4);
    this.texture = new THREE.DataTexture(
      this.data,
      GRID_COLS,
      GRID_ROWS,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    );
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  sync(grid: DirtGrid): void {
    if (!grid.hasDirtyRegion) return;

    const minX = grid.dirtyMinX;
    const minY = grid.dirtyMinY;
    const maxX = grid.dirtyMaxX;
    const maxY = grid.dirtyMaxY;
    const cols = grid.cols;
    const rows = grid.rows;
    const types = grid.types;
    const hp = grid.hp;
    const maxHp = grid.maxHp;
    const grain = grid.grain;
    const out = this.data;

    for (let cy = minY; cy <= maxY; cy++) {
      const rowOff = cy * cols;
      for (let cx = minX; cx <= maxX; cx++) {
        const idx = rowOff + cx;
        const p = idx * 4;
        const t = types[idx] as DirtType;

        if (t === DirtType.Clean) {
          out[p] = 0;
          out[p + 1] = 0;
          out[p + 2] = grain[idx];
          out[p + 3] = 0;
          continue;
        }

        // Encode DirtType cleanly in R channel
        out[p] = t * 60; // 60=Dust, 120=Rust, 180=Tar, 240=Armored
        const ratio = maxHp[idx] > 0 ? Math.max(0.05, Math.min(1, hp[idx] / maxHp[idx])) : 1;
        out[p + 1] = Math.round(ratio * 255);
        out[p + 2] = grain[idx];

        // Edge bevel hint in A channel when adjacent to clean metal
        const nearClean =
          (cx > 0 && types[idx - 1] === DirtType.Clean) ||
          (cx < cols - 1 && types[idx + 1] === DirtType.Clean) ||
          (cy > 0 && types[idx - cols] === DirtType.Clean) ||
          (cy < rows - 1 && types[idx + cols] === DirtType.Clean);
        out[p + 3] = nearClean ? 255 : 140;
      }
    }

    this.texture.needsUpdate = true;
    grid.clearDirtyFlag();
  }

  dispose(): void {
    this.texture.dispose();
  }
}

const TONE_PBR: Record<MetalTone, { color: number; metalness: number; roughness: number }> = {
  brass: { color: 0xe6a832, metalness: 0.94, roughness: 0.2 },
  copper: { color: 0xc95a28, metalness: 0.92, roughness: 0.24 },
  gold: { color: 0xffc947, metalness: 0.96, roughness: 0.15 },
  steel: { color: 0x9aa9b8, metalness: 0.9, roughness: 0.24 },
};

/**
 * Creates a real Three.js MeshStandardMaterial with world-space XZ rust/tar/armor
 * coating injected into the PBR pipeline (albedo + roughness + metalness).
 */
export function createRustCoatedMaterial(
  dirtTex: THREE.DataTexture,
  params: {
    color: number;
    metalness: number;
    roughness: number;
    coatStrength?: number;
  },
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: params.color,
    metalness: params.metalness,
    roughness: params.roughness,
  });

  const coatStrength = params.coatStrength ?? 1.0;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDirtTex = { value: dirtTex };
    shader.uniforms.uWorldSize = {
      value: new THREE.Vector2(WORLD_WIDTH * WORLD_TO_3D, WORLD_HEIGHT * WORLD_TO_3D),
    };
    shader.uniforms.uCoatStrength = { value: coatStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRustWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vRustWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDirtTex;
        uniform vec2 uWorldSize;
        uniform float uCoatStrength;
        varying vec3 vRustWorldPos;

        vec4 sampleRustMask() {
          vec2 uv = vec2(
            vRustWorldPos.x / uWorldSize.x + 0.5,
            vRustWorldPos.z / uWorldSize.y + 0.5
          );
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            return vec4(0.0);
          }
          return texture2D(uDirtTex, uv);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec4 rSample = sampleRustMask();
        float rCode = rSample.r * 255.0;
        float rHp = rSample.g;
        float rGrain = rSample.b;
        float rEdge = rSample.a;
        float rMask = smoothstep(14.0, 32.0, rCode) * uCoatStrength;

        vec3 coatColor = vec3(0.0);
        if (rCode > 205.0) {
          // Armored crystalline slag (linear space!)
          float glint = (rGrain - 0.5) * 0.06 + (1.0 - rHp) * 0.04;
          coatColor = vec3(0.048 + glint, 0.054 + glint, 0.074 + glint * 1.2);
        } else if (rCode > 145.0) {
          // Glossy dark caked tar/oil (linear space!)
          float sheen = (rGrain - 0.5) * 0.015;
          coatColor = vec3(0.008 + sheen, 0.009 + sheen, 0.014 + sheen * 1.2);
        } else if (rCode > 88.0) {
          // 3-stage deep matte iron-oxide rust (linear space!)
          float fleck = (rGrain - 0.5) * 0.06;
          vec3 thickRust = vec3(0.058 + fleck, 0.016 + fleck * 0.35, 0.006 + fleck * 0.15);
          vec3 midOxide = vec3(0.165 + fleck, 0.042 + fleck * 0.4, 0.011);
          vec3 thinPatina = vec3(0.28 + fleck, 0.115 + fleck * 0.45, 0.024);
          coatColor = rHp > 0.62 ? thickRust : (rHp > 0.30 ? midOxide : thinPatina);
          if (rEdge > 0.75) {
            coatColor *= 0.55; // crisp dark raised crust edge
          }
        } else if (rCode > 18.0) {
          // Moody dark workshop dust (linear space!)
          float dn = (rGrain - 0.5) * 0.03;
          coatColor = vec3(0.068 + dn, 0.052 + dn, 0.038 + dn);
          rMask *= 0.78;
        }

        diffuseColor.rgb = mix(diffuseColor.rgb, coatColor, clamp(rMask, 0.0, 0.97));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (rMask > 0.05) {
          float targetRough = 0.94;
          if (rCode > 205.0) targetRough = 0.38;
          else if (rCode > 145.0) targetRough = 0.18;
          else if (rCode > 88.0) targetRough = 0.96;
          else targetRough = 0.88;
          roughnessFactor = mix(roughnessFactor, targetRough, rMask);
        }`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        if (rMask > 0.05) {
          float targetMetal = 0.06;
          if (rCode > 205.0) targetMetal = 0.72;
          else if (rCode > 145.0) targetMetal = 0.08;
          else if (rCode > 88.0) targetMetal = 0.04;
          else targetMetal = 0.12;
          metalnessFactor = mix(metalnessFactor, targetMetal, rMask);
        }`,
      );
  };

  mat.customProgramCacheKey = () => `rust_pbr_${params.color}_${coatStrength}`;
  return mat;
}

export function createMetalMaterialSet(
  dirtTex: THREE.DataTexture,
): Record<MetalTone, THREE.MeshStandardMaterial> {
  return {
    brass: createRustCoatedMaterial(dirtTex, TONE_PBR.brass),
    copper: createRustCoatedMaterial(dirtTex, TONE_PBR.copper),
    gold: createRustCoatedMaterial(dirtTex, TONE_PBR.gold),
    steel: createRustCoatedMaterial(dirtTex, TONE_PBR.steel),
  };
}
