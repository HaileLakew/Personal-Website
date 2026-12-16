import * as THREE from 'three'
import { extend } from '@react-three/fiber'
import glsl from 'babel-plugin-glsl/macro';

// Resample a flat xyz array onto a size*size RGBA texture. Downsamples by striding
// across the source (keeps the overall shape) and wraps when the source is smaller,
// so no texel is ever left NaN.
const ParticlePositions = (size, model) => {
  const count = Math.floor(model.length / 3);
  const total = size * size;
  const data = new Float32Array(total * 4);

  for (let i = 0; i < total; i++) {
    const src = (count >= total ? Math.floor((i * count) / total) : i % count) * 3;
    const stride = i * 4;

    data[stride] = model[src];
    data[stride + 1] = model[src + 1];
    data[stride + 2] = model[src + 2];
    data[stride + 3] = 1.0;
  }

  return data;
};

// The shape a set of particles morphs from/to, as a texture the simulation shader samples.
// Built outside the material so swapping a shape only swaps a uniform; the material (and its
// compiled shader) stays the same for as long as the particles are mounted.
export const createPositionsTexture = (size, model) => {
  const texture = new THREE.DataTexture(ParticlePositions(size, model), size, size, THREE.RGBAFormat, THREE.FloatType)
  texture.needsUpdate = true
  return texture
}

class SimulationMaterial extends THREE.ShaderMaterial {
  constructor() {
    super({
      vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
      fragmentShader: glsl`
      uniform sampler2D positionsA;
      uniform sampler2D positionsB;

      uniform float uProgress;

      uniform float uTime;
      uniform float uCurlFreq;
      varying vec2 vUv;

      // The curl noise below runs as two loops (5 octaves x 6 taps) instead of five hand-unrolled
      // curl() calls. Written out flat, Direct3D's compiler inlines all 90 simplex-noise evaluations
      // and takes seconds to build the shader, freezing the page while it does. On WebGL2 the loop
      // counts come from uniforms so the compiler cannot unroll them back into that; WebGL1 only
      // accepts constant loop bounds.
      #if __VERSION__ >= 300
        uniform int uOctaves;
        uniform int uTaps;
        #define OCTAVES uOctaves
        #define TAPS uTaps
      #else
        #define OCTAVES 5
        #define TAPS 6
      #endif

      #pragma glslify: snoise = require(glsl-noise/simplex/3d)
      #pragma glslify: noise = require(glsl-noise/classic/3d.glsl)

      vec3 snoiseVec3(vec3 x) {
        float s  = snoise(vec3( x ));
        float s1 = snoise(vec3( x.y - 19.1 , x.z + 33.4 , x.x + 47.2 ));
        float s2 = snoise(vec3( x.z + 74.2 , x.x - 124.5 , x.y + 99.4 ));
        return vec3( s , s1 , s2 );
      }

      // Same maths as glsl-curl-noise2: central differences of snoiseVec3 along each axis
      vec3 curl(vec3 p) {
        const float e = .1;

        // n[0..5] = noise at p-x, p+x, p-y, p+y, p-z, p+z
        vec3 n[6];
        for (int i = 0; i < TAPS; i++) {
          int axis = i / 2;
          float d = i == axis * 2 ? -e : e;
          n[i] = snoiseVec3(p + vec3(axis == 0 ? d : 0.0, axis == 1 ? d : 0.0, axis == 2 ? d : 0.0));
        }

        float x = n[3].z - n[2].z - n[5].y + n[4].y;
        float y = n[5].x - n[4].x - n[1].z + n[0].z;
        float z = n[1].y - n[0].y - n[3].x + n[2].x;

        const float divisor = 1.0 / ( 2.0 * e );
        return normalize( vec3( x , y , z ) * divisor );
      }

      void main() {
        float time = sin(uTime / 200.00);

        vec3 spherePositions = texture2D(positionsA, vUv).rgb;
        vec3 boxPositions = texture2D(positionsB, vUv).rgb;

        vec3 pos = mix(boxPositions, spherePositions, uProgress);
        vec3 curlPos = mix(boxPositions, spherePositions, uProgress);

        // Octave:     0     1     2     3      4
        // frequency:  1     2     4     8      16
        // amplitude:  .75   .5    .25   .125   .0625
        // 0-2 fade out as the shape forms; 4 samples the undisplaced position
        float frequency = 1.0;
        float amplitude = 1.0;
        for (int octave = 0; octave < OCTAVES; octave++) {
          vec3 from = octave == 4 ? pos : curlPos;
          float fade = octave < 3 ? 1.0 - uProgress : 1.0;

          curlPos += curl(from * uCurlFreq * frequency) * (octave == 0 ? 0.75 : amplitude) * fade;

          frequency *= 2.0;
          amplitude *= 0.5;
        }

        gl_FragColor = vec4(mix(pos, curlPos, noise(pos + time)), 1.0);
      }`,
      uniforms: {
        uProgress: { value: 0 },
        positionsA: { value: null },
        positionsB: { value: null },
        uFrequency: { value: 0.25 },
        uTime: { value: 0 },
        uCurlFreq: { value: 0.25 },
        uOctaves: { value: 5 },
        uTaps: { value: 6 }
      }
    })
  }
}

extend({ SimulationMaterial })
