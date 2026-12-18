import * as T from 'three';
import type { lighting } from '../../engine-runtime/src/environment.ts';

type Sky = ReturnType<typeof lighting>;

/** Keep the shadow projection on whole light-space texels as the camera moves. */
export class Daylight {
  private direction = new T.Vector3();
  private right = new T.Vector3();
  private up = new T.Vector3();
  private center = new T.Vector3();
  private color = new T.Color();
  private tint = new T.Color();
  private radius = 0;
  readonly dome = new T.Mesh(new T.BoxGeometry(2, 2, 2), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: {
      horizon: { value: new T.Color() }, lightDir: { value: this.direction },
      sunlight: { value: new T.Color() }, strength: { value: 0 },
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 horizon, lightDir, sunlight;
      uniform float strength;
      void main() {
        vec3 dir = normalize(ray);
        float height = smoothstep(0., .85, dir.y);
        float alignment = max(0., dot(dir, lightDir));
        float halo = .22 * pow(alignment, 28.) + 2. * smoothstep(.9996, .9999, alignment);
        vec3 sky = horizon * mix(vec3(1.), vec3(.24,.52,.9), height);
        gl_FragColor = vec4(sky + sunlight * halo * strength, 1.);
        #include <colorspace_fragment>
      }`,
  }));

  constructor() {
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 10000;
    this.dome.visible = false;
  }

  update(camera: T.PerspectiveCamera, focus: T.Vector3, sun: T.DirectionalLight,
    fill: T.HemisphereLight, sky: Sky, alpha: number, horizon?: T.Color) {
    const { direction, right, up, center, color } = this;
    color.setHex(0xffad6b).lerp(this.tint.setHex(sky.sunColor), T.MathUtils.smoothstep(sky.day, 0, .68));
    color.lerp(this.tint.setHex(0x95baff), 1 - T.MathUtils.smoothstep(sky.day, 0, .16));
    sun.color.lerp(color, alpha);
    fill.color.lerp(color.setHex(sky.ambient), alpha);
    fill.groundColor.lerp(color.setHex(sky.ground), alpha);
    sun.intensity += (sky.intensity * sky.exposure - sun.intensity) * alpha;
    fill.intensity += (sky.fill * sky.exposure - fill.intensity) * alpha;

    direction.set(45 * sky.east, 60 * sky.elevation, 30).normalize();
    this.dome.visible = !!horizon;
    const uniforms = this.dome.material.uniforms;
    if (horizon) uniforms.horizon.value.copy(horizon);
    uniforms.sunlight.value.copy(sun.color);
    uniforms.strength.value = sky.day * sky.sun * sky.sun;
    right.set(direction.z, 0, -direction.x).normalize();
    up.crossVectors(direction, right);
    const shadow = sun.shadow;
    const distance = camera.position.distanceTo(focus);
    // Quantized coverage avoids resizing the projection on every small zoom.
    const span = distance * Math.tan(camera.fov * Math.PI / 360) * Math.max(1, camera.aspect) * 1.25;
    if (!this.radius || span > this.radius || span < this.radius - 12)
      this.radius = T.MathUtils.clamp(Math.ceil(span / 8) * 8, 32, 160);
    const radius = this.radius;
    const texel = 2 * radius / shadow.mapSize.x;
    const ortho = shadow.camera;
    if (ortho.right !== radius || ortho.far !== radius * 6) {
      Object.assign(ortho, { left: -radius, right: radius, bottom: -radius, top: radius,
        near: 0.1, far: radius * 6 });
      ortho.updateProjectionMatrix();
    }
    shadow.normalBias = Math.min(.09, texel * .65);
    shadow.bias = -.00008;
    camera.getWorldDirection(center);
    center.multiplyScalar(Math.max(0, radius * .4 - distance)).add(focus);
    if (sun.castShadow) {
      for (const axis of [right, up]) {
        const d = center.dot(axis);
        center.addScaledVector(axis, Math.round(d / texel) * texel - d);
      }
    }
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(direction, radius * 3);
  }
}
