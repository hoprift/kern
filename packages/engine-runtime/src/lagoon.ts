const common = /* glsl */ `
uniform float clockTime, daylight, cloudiness, haze, eclipse, plankton, tide;
uniform vec3 sunDirection, horizon, zenith, sunTint;
uniform float waveStrength, caustics, reflection, seaLevel;
uniform vec3 shallowColor, deepColor;
varying vec3 vPos;
float hash(vec2 p) {
  vec3 p3=fract(p.xyx*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise2d(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
`
const skyFragment = common + /* glsl */ `
void main(){
  vec3 d=normalize(vPos-cameraPosition);
  float h=max(0.,d.y);
  vec3 base=mix(horizon,zenith,pow(smoothstep(0.,.78,h),.46));
  vec2 st=d.xz/(h+.16);
  vec2 star=st*77.;
  float sparkle=step(.994,hash(floor(star)))*(1.-smoothstep(.0,.24,length(fract(star)-.5)));
  base+=sparkle*(1.-daylight)*smoothstep(.04,.5,h);
  float alignment=max(0.,dot(d,sunDirection));
  float moon=max(0.,-dot(d,sunDirection));
  base+=(.18*pow(alignment,6.)+.62*pow(alignment,50.)+3.*smoothstep(.99845,.99865,alignment))*sunTint;
  base+=vec3(.55,.79,1.)*(smoothstep(.9992,.99936,moon)+.12*pow(moon,80.));
  vec2 p=st*vec2(2.6,4.1)+clockTime*vec2(.036,.008);
  float n=.54*noise2d(p)+.28*noise2d(p*2.7)+.13*noise2d(p*5.8)+.05*noise2d(p*11.);
  n+=cloudiness*.41;
  // Sculpted cumulus: cool undersides, warm lit caps and a thin silver lining.
  float cap=smoothstep(.53,.67,n+.06*h);
  vec3 cloud=mix(horizon*.71,vec3(1.,.985,.95)*(.07+daylight),cap);
  float fringe=1.-smoothstep(.54,.592,n);
  cloud+=sunTint*fringe*(.14+.6*pow(alignment,8.));
  cloud*=1.-cloudiness*.68;
  cloud+=sunTint*pow(alignment,22.)*.64*(1.-cloudiness);
  base=mix(base,cloud,smoothstep(.525,.563,n)*smoothstep(.03,.20,h)*.95);
  float occlusion=dot(d,normalize(sunDirection+vec3((1.-eclipse)*.16,0.,0.)));
  base=mix(base,vec3(.006,.009,.019),eclipse*smoothstep(.99864,.99884,occlusion));
  gl_FragColor=vec4(base,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const seaFragment = common + /* glsl */ `
uniform sampler2D seabed;
uniform vec4 bounds;
void main(){
  vec3 view=cameraPosition-vPos;
  float range=length(view);
  vec3 d=normalize(view);
  vec2 uv=(vPos.xz-bounds.xy)/bounds.zw;
  float depth=texture2D(seabed,uv).r*12.-2.+tide;
  depth=mix(12.,depth,step(0.,min(uv.x,uv.y))*step(max(uv.x,uv.y),1.));
  vec2 p=vPos.xz;
  float t=clockTime*(.42+.58*waveStrength);
  float swell=noise2d(p*.51+t*.13);
  float detail=noise2d(vec2(p.x*1.1,p.y*3.4)+vec2(.3,-.48)*t+swell);
  // Depth contours move landward, breaking into lace over the last metre.
  float trace=sin(depth*10.+swell*3.+t*2.2);
  float wave=min(1.,waveStrength);
  float foam=1.-smoothstep(.03,.19,depth+.14*detail-.13*swell-.085*trace*wave);
  foam+=.83*smoothstep(.79,.99,trace)*(1.-smoothstep(.17,1.34,depth))*smoothstep(.24,.56,detail);
  foam*=wave;
  float shimmer=smoothstep(.78,.89,detail)*smoothstep(.37,.73,swell)*wave;
  vec3 water=mix(shallowColor,deepColor,1.-exp(-.30*max(0.,depth-.12)));
  water*=.84+.18*swell+.14*detail;
  if(caustics>0. && depth<4. && range<42.) {
    // Intersect two moving wave fields on the bed. Fade before subpixel detail.
    vec2 q=(p-sunDirection.xz*depth*.45)*3.9;
    vec2 a=sin(q+cos(q.yx*1.36+t*.61)+vec2(.71,-.52)*t);
    vec2 b=cos(q.yx*1.13+a*1.7-t*.59);
    float line=1.-smoothstep(.015,.18,abs(dot(a,b)));
    water+=vec3(.32,.43,.32)*line*caustics*wave*(1.-smoothstep(.2,4.,depth))*
           (1.-smoothstep(12.,42.,range))*smoothstep(0.,.35,depth)*(1.-cloudiness);
  }
  water=mix(water,vec3(.91,1.,.97),clamp(foam+shimmer,0.,1.));
  water*=(.065+daylight*.94)*(1.-cloudiness*.57);
  float fresnel=pow(1.-abs(d.y),4.);
  vec3 normal=normalize(cross(dFdx(vPos),dFdy(vPos)));
  normal.xz+=vec2(detail-.5,swell-.5)*.24*waveStrength;
  vec3 ray=reflect(-d,normalize(normal));
  vec3 sky=mix(horizon,zenith,smoothstep(.0,.8,ray.y));
  float spec=max(0.,dot(ray,sunDirection));
  water=mix(water,sky,reflection*(.08+.78*fresnel)*(1.-min(foam,1.)));
  water+=sunTint*(pow(spec,73.)*.46+pow(spec,450.)*2.2)*(1.-cloudiness)*reflection;
  if(plankton>0.)water+=vec3(.015,.94,.98)*plankton*(shimmer+.5*foam+.65*smoothstep(.65,.86,detail)*swell);
  if(cameraPosition.y<seaLevel+tide)water=mix(deepColor,shallowColor,detail)*(.28+daylight*.64);
  water=mix(horizon,water,exp(-range*range*haze*haze));
  float glass=(1.-smoothstep(5.,40.,range))*(1.-clamp(foam,0.,1.))*(1.-fresnel)*(1.-smoothstep(.3,4.,depth));
  gl_FragColor=vec4(water,1.-.55*glass);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const skyVertex = `varying vec3 vPos;
      void main(){
        vPos=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=(projectionMatrix*viewMatrix*vec4(vPos,1.)).xyww;
      }
`
const seaVertex = `
      uniform float clockTime,cloudiness,waveStrength;
      varying vec3 vPos;
      void main(){
        vPos=(modelMatrix*vec4(position,1.)).xyz;
        vec2 p=vPos.xz;
        vPos.y+=(.054*sin(p.x*1.24+p.y*.63+clockTime*1.85)
               +.052*cos(p.y*1.07-clockTime*1.39)
               +.021*sin(p.y*2.74+p.x*2.35+clockTime*2.2))*(1.+cloudiness*.8)*waveStrength;
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
      }`

export const lagoonShaders = { skyFragment, seaFragment, skyVertex, seaVertex }

// One byte per height sample, with headroom above sea level for tides.
export function lagoonDepth(heights: ArrayLike<number>, seaLevel = 0) {
  const depth = new Uint8Array(heights.length)
  for (let i=0; i<depth.length; i++) {
    depth[i] = Math.round(Math.max(0, Math.min(1, (seaLevel + 2 - heights[i])/12)) * 255)
  }
  return depth
}

// Map a [-.5,.5] plane to a camera-local grid with sub-metre cells near shore.
export function lagoonGrid(x: number) {
  return x*(72+928*Math.pow(Math.abs(x)*2,1.42))
}
