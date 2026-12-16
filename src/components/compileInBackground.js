import { WebGLRenderTarget } from 'three'

// One throwaway 1x1 target per renderer, only ever bound while a compile is being requested.
const scratchTargets = new WeakMap()

// Starts compiling the shaders of `object` (and everything under it) without drawing it, and
// resolves once they are linked. With KHR_parallel_shader_compile the browser does that work off
// the main thread; drawing an object whose program is still compiling instead blocks the frame
// until it is done, which is what froze the page on a cold load.
//
// `targetScene` is the scene the object will be drawn in, for its lights. Pass it when `object`
// is only part of that scene.
//
// Everything on this site is drawn into a render target (the post-processing input buffer, the
// particle FBO) and three.js builds a different program for the screen than for a target (output
// colour space, tone mapping). Compiling with a target bound gets the variant the frame will use.
export function compileInBackground(gl, object, camera, targetScene = null, timeout = 10000) {
  let scratch = scratchTargets.get(gl)
  if (!scratch) scratchTargets.set(gl, scratch = new WebGLRenderTarget(1, 1, { depthBuffer: false }))

  const previous = gl.getRenderTarget()
  gl.setRenderTarget(scratch)
  const linked = gl.compileAsync(object, camera, targetScene)
  gl.setRenderTarget(previous)

  // Never hold content back forever (a lost context never reports completion). Past the timeout
  // the caller draws anyway and three.js waits for the program the way it did before.
  return Promise.race([linked, new Promise((resolve) => setTimeout(resolve, timeout))])
}
