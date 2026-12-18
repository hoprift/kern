import * as T from 'three';
import { dampness, finishes, formaFinish, type Finish } from '../../engine-runtime/src/finishes.ts';

/** Shared uniforms for the viewport. No per-frame walks or retained mesh references. */
export class Surfaces {
  readonly wetness = { value: 0 };
  readonly reflection = { value: 0 };
  private sky = { value: new T.Color() };
  private ground = { value: new T.Color() };

  update(rain: boolean, dt: number, initial: boolean, strength: number, sky: T.Color, fill: T.HemisphereLight) {
    this.wetness.value = initial ? Number(rain) : dampness(this.wetness.value, rain, dt);
    this.reflection.value = strength;
    this.sky.value.copy(sky);
    this.ground.value.copy(fill.groundColor).multiplyScalar(fill.intensity * .35);
  }

  bind(root: T.Object3D, forma = false) {
    const seen = new Set<T.Material>();
    root.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!(mat instanceof T.MeshStandardMaterial) || mat.transparent || seen.has(mat)) continue;
        seen.add(mat);
        const key = forma ? formaFinish(mat.name) : mat.userData.kernFinish;
        if (typeof key === 'string' && Object.hasOwn(finishes, key)) this.apply(mat, key as Finish, forma);
      }
    });
  }

  apply(mat: T.MeshStandardMaterial, key: Finish, authored = false) {
    const f = finishes[key];
    if (!authored) mat.color.setHex(f.color);
    mat.roughness = f.roughness;
    mat.metalness = f.metalness;
    const compile = mat.onBeforeCompile;
    const cacheKey = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => cacheKey + ':kern-surface-v1';
    mat.onBeforeCompile = (shader, renderer) => {
      compile.call(mat, shader, renderer);
      Object.assign(shader.uniforms, {
        kernWet: this.wetness, kernReflection: this.reflection, kernSky: this.sky, kernGround: this.ground,
        kernFinish: { value: new T.Vector4(f.wetRoughness, f.darkening, f.grain, Number(f.alwaysWet)) },
      });
      shader.fragmentShader = `
        uniform float kernWet, kernReflection;
        uniform vec3 kernSky, kernGround;
        uniform vec4 kernFinish;
        float kernHash(vec2 cell) {
          vec3 p = fract(cell.xyx * vec3(.1031,.1030,.0973));
          p += dot(p, p.yzx + 33.33);
          return fract((p.x+p.y)*p.z);
        }
        float kernNoise(vec2 uv) {
          vec2 i = floor(uv), f = smoothstep(0., 1., fract(uv));
          return mix(mix(kernHash(i), kernHash(i+vec2(1.,0.)), f.x),
                     mix(kernHash(i+vec2(0.,1.)), kernHash(i+vec2(1.)), f.x), f.y);
        }
      ` + shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec3 kernPos = cameraPosition - vViewPosition * mat3(viewMatrix);
        vec2 surfaceUV = kernPos.xz + kernPos.y * vec2(.37,.81);
        vec2 cell = surfaceUV * 28.;
        float fade = 1. - smoothstep(.3, 1.4, length(fwidth(cell)));
        float grain = (kernNoise(cell) - .5) * kernFinish.z * fade;
        float wet = max(kernWet, kernFinish.w);
        if (wet > 0.) {
          float coverage = kernNoise(surfaceUV * .74 + kernNoise(surfaceUV * 2.3) * .28);
          wet *= mix(.5, 1., smoothstep(.16, .79, coverage));
        }
        diffuseColor.rgb *= (1. + grain) * (1. - wet * kernFinish.y);
        roughnessFactor = clamp(mix(roughnessFactor, kernFinish.x, wet) + grain * .3, .08, 1.);
      `).replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        if (kernReflection > 0.) {
          vec3 ray = reflect(-geometryViewDir, geometryNormal) * mat3(viewMatrix);
          float blur = .03 + .65 * material.roughness;
          vec3 environment = mix(kernGround, kernSky, smoothstep(-blur, blur, ray.y));
          float grazing = pow(1. - saturate(dot(geometryViewDir, geometryNormal)), 5.);
          vec3 fresnel = mix(material.specularColorBlended, vec3(1.), grazing);
          reflectedLight.indirectSpecular += environment * fresnel * kernReflection *
            (1. - .9 * material.roughness);
        }
      `);
    };
    mat.needsUpdate = true;
  }
}
