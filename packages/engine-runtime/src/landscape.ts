// Shader transforms only. Hosts retain ownership of materials, clocks and uniforms.
type SurfaceShader = {
  uniforms: Record<string, {value: unknown}>
  vertexShader: string
  fragmentShader: string
}

/** settings.xyzw = sea level, wetness, colour variation, occlusion (0..1).
 * Use a sea level far below the terrain for inland scenes. */
export function shadeLandscape(shader: SurfaceShader, settings: {value: unknown}) {
  if (!shader.vertexShader.includes('#include <begin_vertex>') ||
      !shader.fragmentShader.includes('#include <color_fragment>') || shader.uniforms.kernLand) return
  shader.uniforms.kernLand = settings
  shader.vertexShader = 'varying vec3 kernSurface;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', `#include <begin_vertex>
    kernSurface = (modelMatrix * vec4(transformed, 1.)).xyz;`)
  // Use world coordinates so neighbouring chunks and changing LOD share the pattern.
  shader.fragmentShader = 'uniform vec4 kernLand;\nvarying vec3 kernSurface;\n' +
    shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    vec2 kXZ = kernSurface.xz;
    float kPatch = sin(dot(kXZ,vec2(.81,.37))) * sin(dot(kXZ,vec2(-.26,.69)));
    float kEdge = kernSurface.y - kernLand.x + .086*kPatch;
    float kSand = smoothstep(.015,.14,diffuseColor.r-diffuseColor.b)
                * (1.-smoothstep(.0,.08,diffuseColor.g-diffuseColor.r));
    float kWet = kSand * kernLand.y * (1.-smoothstep(.05,.72,kEdge));
    vec3 kCross = cross(dFdx(kernSurface),dFdy(kernSurface));
    float kCliff = 1.-smoothstep(.36,.95,abs(kCross.y)/max(length(kCross),.0000001));
    diffuseColor.rgb *= mix(vec3(1.),vec3(.62,.60,.59),kWet);
    diffuseColor.rgb *= 1. + kernLand.z*kPatch*vec3(.092,.061,.034);
    diffuseColor.rgb *= 1. - kernLand.w*kCliff*vec3(.16,.12,.075);`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor = mix(roughnessFactor, .31, kWet);`)
}

/** breeze.xy = time in radians and sway per metre. Tint stays fixed per instance
 * even when a host compacts its visible instance buffer each frame. */
export function shadeFoliage(shader: SurfaceShader, breeze: unknown, foliage: {value: number}) {
  if (!shader.vertexShader.includes('#include <begin_vertex>') ||
      !shader.fragmentShader.includes('#include <color_fragment>') || shader.uniforms.kernBreeze) return
  shader.uniforms.kernBreeze = {value:breeze}
  shader.uniforms.kernFoliage = foliage
  shader.vertexShader = 'uniform vec2 kernBreeze;\nvarying vec2 kernLeaf;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vec2 kRoot = modelMatrix[3].xz;
    #ifdef USE_INSTANCING
      kRoot = (modelMatrix * instanceMatrix[3]).xz;
    #endif
    float kPhase = kernBreeze.x + dot(kRoot,vec2(.45,.17));
    float kHeight = max(position.y,0.);
    kernLeaf = vec2(fract(dot(kRoot,vec2(.418,.693))) - .5,
                    smoothstep(.02,1.4,kHeight)*.56 + smoothstep(1.4,6.,kHeight)*.44);
    transformed.xz += kHeight * kernBreeze.y *
        vec2(sin(kPhase)+.34*cos(kPhase*2.7+position.z),.27*sin(kPhase*1.6+position.x));`)
  shader.fragmentShader = 'uniform float kernFoliage;\nvarying vec2 kernLeaf;\n' +
    shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float kGreen = smoothstep(.0,.07,diffuseColor.g-diffuseColor.r*.87);
    diffuseColor.rgb *= 1.+kernFoliage*(kernLeaf.y-.43)*vec3(.35,.25,.07);
    diffuseColor.rgb *= 1.+kernFoliage*kGreen*kernLeaf.x*vec3(.47,.17,-.23);`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    #if NUM_DIR_LIGHTS > 0
      float kBack = max(0.,-dot(directionalLights[0].direction,normal));
      reflectedLight.indirectDiffuse += directionalLights[0].color * diffuseColor.rgb
        * vec3(.24,.16,.045) * kBack * kGreen * kernLeaf.y * kernFoliage;
    #endif`)
}
