import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'

const p = new THREE.Vector3()

/**
 * Text that follows a point of the scene. It is one plain element beside the canvas, without a React
 * tree of its own, so leaving the page while the scene is drawing cannot break it.
 */
export function Tag({ position = [0, 0, 0], lines, className = 'chem-tag', on = false }) {
  const anchor = useRef(), element = useRef(null)
  const gl = useThree((s) => s.gl)
  const text = lines.filter(Boolean).join('\n')
  useEffect(() => {
    const el = document.createElement('div')
    el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;white-space:pre;visibility:hidden;will-change:transform'
    gl.domElement.parentNode?.appendChild(el)
    element.current = el
    return () => { el.remove(); element.current = null }
  }, [gl])
  useEffect(() => { const el = element.current; el.textContent = text; el.className = className; el.dataset.on = String(on) }, [text, className, on, gl])
  useFrame(({ camera, size }) => {
    const el = element.current
    if (!el || !anchor.current) return
    p.setFromMatrixPosition(anchor.current.matrixWorld).project(camera)
    el.style.visibility = p.z < 1 ? 'visible' : 'hidden'
    el.style.transform = `translate(-50%,-50%) translate(${(((p.x + 1) / 2) * size.width).toFixed(1)}px,${(((1 - p.y) / 2) * size.height).toFixed(1)}px)`
  })
  return <group ref={anchor} position={position} />
}
