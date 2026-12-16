import * as THREE from 'three'
import { useMemo, useState, useRef, useEffect } from 'react'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import { useFBO } from '@react-three/drei'

import { useScroll, useTransform } from "framer-motion"

import { compileInBackground } from '../compileInBackground'
import { createPositionsTexture } from './shaders/simulationMaterial'
import './shaders/dofPointsMaterial'

const positions = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0])
const uvs =  new Float32Array([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0])




export function Particles({
  geometries = [],
  speed = 50,
  fov = 50,
  aperture = 308,
  focus = 5.12 * 2, //color
  curl = .25,
  size = 256,
  simEvery = 1, // run the simulation pass every Nth frame
  ...props }) {

  const simRef = useRef()
  const renderRef = useRef()
  const pointsRef = useRef()

  const gl = useThree((state) => state.gl)
  const mainScene = useThree((state) => state.scene)
  const mainCamera = useThree((state) => state.camera)

  const frame = useRef(0)
  const { scrollYProgress } = useScroll()
  const progress = useTransform(scrollYProgress,
    [0, .46, .5, .65],
    [0, 1, 1, 0])

  const particles = useMemo(() => {
      const length = size * size;
      const array = new Float32Array(length * 3);

      for (let i = 0; i < length; i++) {
        // Logic: mapping 1D index to a 2D grid [0, 1]
        array[i * 3 + 0] = (i % size) / size;
        array[i * 3 + 1] = i / size / size;
        array[i * 3 + 2] = 0;
      }
      return array;
    }, [size]);


  // Set up FBO
  const [scene] = useState(() => new THREE.Scene())
  const [camera] = useState(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 1 / Math.pow(2, 53), 1))

  const target = useFBO(size, size, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType
  })

  // The two shapes the simulation morphs between. Swapping one (the scroll toggle in Models) only
  // replaces a texture; the simulation material and its compiled shader are kept.
  const modelA = geometries[0]
  const modelB = geometries[1]
  const positionsA = useMemo(() => createPositionsTexture(size, modelA), [size, modelA])
  const positionsB = useMemo(() => createPositionsTexture(size, modelB), [size, modelB])
  useEffect(() => () => positionsA.dispose(), [positionsA])
  useEffect(() => () => positionsB.dispose(), [positionsB])

  // Build both shaders off the main thread and keep the particles out of the frame until they are
  // linked. Drawing with a program that is still compiling makes three.js wait for it, and the
  // simulation shader is by far the slowest one in the scene.
  const [compiled, setCompiled] = useState(false)
  useEffect(() => {
    let cancelled = false
    Promise.all([
      compileInBackground(gl, scene, camera),
      compileInBackground(gl, pointsRef.current, mainCamera, mainScene),
    ]).then(() => { if (!cancelled) setCompiled(true) })
    return () => { cancelled = true }
  }, [gl, scene, camera, mainScene, mainCamera])

  // Update FBO and pointcloud every frame
  useFrame((state) => {
    if (!simRef.current || !renderRef.current) return

    state.gl.autoClear = false
    if (!compiled) return

    // Simulation Pass (skipped on some frames for slower GPUs; points reuse the last result)
    if (frame.current++ % simEvery === 0) {
      state.gl.setRenderTarget(target)
      state.gl.clear() // Clear the FBO buffer
      state.gl.render(scene, camera)
      state.gl.setRenderTarget(null)
    }

    // Update Uniforms (Optimized: direct access to current)
    const rU = renderRef.current.uniforms
    const sU = simRef.current.uniforms

    rU.positions.value = target.texture
    rU.uTime.value = state.clock.elapsedTime

    // Smooth lerps
    rU.uFocus.value = THREE.MathUtils.lerp(rU.uFocus.value, focus, 0.1)
    rU.uFov.value = THREE.MathUtils.lerp(rU.uFov.value, fov, 0.1)
    rU.uBlur.value = THREE.MathUtils.lerp(rU.uBlur.value, (5.6 - aperture) * 9, 0.1)

    sU.uTime.value = state.clock.elapsedTime * speed
    sU.uProgress.value = progress.get() // use .get() for framer-motion values in useFrame
    sU.uCurlFreq.value = THREE.MathUtils.lerp(sU.uCurlFreq.value, curl, 0.1)

  })

  return (
    <>
      {/* Simulation goes into a FBO/Off-buffer */}
      {createPortal(
        <mesh>
          <simulationMaterial ref={simRef} uniforms-positionsA-value={positionsA} uniforms-positionsB-value={positionsB} />
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" count={positions.length / 3} array={positions} itemSize={3} />
            <bufferAttribute attach="attributes-uv" count={uvs.length / 2} array={uvs} itemSize={2} />
          </bufferGeometry>
        </mesh>,
        scene
      )}
      {/* The result of which is forwarded into a pointcloud via data-texture */}
      <points ref={pointsRef} visible={compiled} {...props}>
        <dofPointsMaterial ref={renderRef} />
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" count={particles.length / 3} array={particles} itemSize={3} />
        </bufferGeometry>
      </points>
    </>
  )
}
