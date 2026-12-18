import * as T from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const vertexShader = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;

/** Extract soft highlights at quarter resolution, then combine in linear space. */
export class Bloom {
  private scene = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
  private glow = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
  private extract = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader,
    uniforms: { base: { value: this.scene.texture } },
    fragmentShader: `
      uniform sampler2D base;
      varying vec2 coord;
      void main() {
        vec2 stepUV = 1. / vec2(textureSize(base, 0));
        vec3 sum = vec3(0.);
        for (int i = -1; i <= 1; i += 2)
          for (int j = -1; j <= 1; j += 2) {
            vec3 c = texture2D(base, coord + vec2(i,j) * stepUV).rgb;
            sum += c * smoothstep(.72, 1.35, max(c.r, max(c.g, c.b)));
          }
        gl_FragColor = vec4(sum * .25, 1.);
      }`,
  });
  private combine = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader,
    uniforms: { base: { value: this.scene.texture }, glow: { value: this.glow.texture }, strength: { value: 0 } },
    fragmentShader: `
      uniform sampler2D base, glow;
      uniform float strength;
      varying vec2 coord;
      void main() {
        vec2 stepUV = 1.5 / vec2(textureSize(glow, 0));
        vec3 sum = vec3(0.);
        for (int i = -1; i <= 1; i++)
          for (int j = -1; j <= 1; j++) {
            float weight = float((2 - abs(i)) * (2 - abs(j)));
            sum += texture2D(glow, coord + vec2(i,j) * stepUV).rgb * weight;
          }
        gl_FragColor = texture2D(base, coord);
        gl_FragColor.rgb += sum * (strength / 16.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  private quad = new FullScreenQuad(this.extract);

  render(r: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, strength: number) {
    const { width, height } = r.domElement;
    this.scene.setSize(width, height);
    this.glow.setSize(Math.ceil(width / 4), Math.ceil(height / 4));
    this.combine.uniforms.strength.value = strength;
    const reset = r.info.autoReset;
    r.info.autoReset = false;
    if (reset) r.info.reset();
    try {
      r.setRenderTarget(this.scene);
      r.render(scene, camera);
      r.setRenderTarget(this.glow);
      this.quad.material = this.extract;
      this.quad.render(r);
      r.setRenderTarget(null);
      this.quad.material = this.combine;
      this.quad.render(r);
    } finally {
      r.setRenderTarget(null);
      r.info.autoReset = reset;
    }
  }

  dispose() {
    this.scene.dispose();
    this.glow.dispose();
    this.extract.dispose();
    this.combine.dispose();
    this.quad.dispose();
  }
}
