import { Component, useEffect, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls } from '@react-three/drei'
import { hasWebGL } from '../ui'

const NoWebGL = () => <p role='status' className='flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground'>This browser cannot show 3D graphics. Every operation and result is still available in the panels.</p>

class Boundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <NoWebGL /> : this.props.children }
}

/** Moves the camera back in a narrow panel, so the whole width stays in view until the user takes over. */
function FitWidth({ half, controls }) {
  const width = useThree((s) => s.size.width), height = useThree((s) => s.size.height), camera = useThree((s) => s.camera)
  useEffect(() => {
    const c = controls?.current
    if (!c || !half) return
    const need = Math.max(9.5, Math.min(16, half / (Math.tan((camera.fov * Math.PI) / 360) * (width / height))))
    const d = camera.position.clone().sub(c.target).setLength(need)
    camera.position.copy(c.target).add(d); c.update(); c.saveState()
  }, [width, height, half, camera, controls])
  return null
}

/** Shared 3D stage: local lighting only (nothing is fetched), zoom limits and a readable fallback. */
export function Stage({ children, camera = [0, 4.8, 11.6], target = [0, 1.25, -0.3], fov = 38, min = 1.6, max = 20, controls, label, half, pan = true, ...rest }) {
  const [lost, setLost] = useState(false)
  if (!hasWebGL() || lost) return <NoWebGL />
  return (
    <Boundary>
      <Canvas flat className='chem-canvas' role='img' aria-label={label} dpr={[1, 1.75]} shadows='percentage' camera={{ position: camera, fov, near: 0.1, far: 80 }}
        onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setLost(true) })} {...rest}>
        <color attach='background' args={['#e2e8f0']} />
        <hemisphereLight args={['#ffffff', '#94a3b8', 0.72]} />
        <directionalLight position={[5, 10, 6]} intensity={1.35} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} shadow-bias={-0.0004} />
        <directionalLight position={[-6, 5, -4]} intensity={0.45} color='#dbeafe' />
        <Environment resolution={128} frames={1} environmentIntensity={0.9}>
          <color attach='background' args={['#94a3b8']} />
          <Lightformer intensity={3.2} color='#ffffff' position={[0, 7, 3]} rotation-x={Math.PI / 2} scale={[14, 3, 1]} />
          <Lightformer intensity={2.4} color='#ffffff' position={[-6, 2.5, 4]} rotation-y={Math.PI / 2} scale={[3, 6, 1]} />
          <Lightformer intensity={1.8} color='#e0f2fe' position={[6, 2.5, 4]} rotation-y={-Math.PI / 2} scale={[3, 6, 1]} />
          <Lightformer intensity={0.3} color='#1e293b' position={[0, -3, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} />
        </Environment>
        {children}
        <OrbitControls ref={controls} makeDefault target={target} minDistance={min} maxDistance={max} maxPolarAngle={1.52} enablePan={pan} enableDamping dampingFactor={0.12} />
        <FitWidth half={half} controls={controls} />
      </Canvas>
    </Boundary>
  )
}
