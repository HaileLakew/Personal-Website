import { useEffect, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { compileInBackground } from './compileInBackground'

// Keeps its children out of the frame until their shaders have been built in the background,
// so the first frame that shows them is not spent waiting on shader compilation.
export default function Precompiled({ children }) {
    const group = useRef()
    const [ready, setReady] = useState(false)

    const gl = useThree((state) => state.gl)
    const scene = useThree((state) => state.scene)
    const camera = useThree((state) => state.camera)

    useEffect(() => {
        let cancelled = false
        compileInBackground(gl, group.current, camera, scene).then(() => { if (!cancelled) setReady(true) })
        return () => { cancelled = true }
    }, [gl, scene, camera])

    return <group ref={group} visible={ready}>{children}</group>
}
