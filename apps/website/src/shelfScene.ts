import {
  DirectionalLight,
  Group,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  Mesh,
  Scene,
  ShadowMaterial,
  WebGLRenderer,
} from 'three'
import { centred, loadModel, surroundings } from './models'

const MODELS = import.meta.glob<string>(
  [
    '../../../packages/parts/src/boards/{uno,esp32_devkit_v1,pi4b,pico_w}/model.glb',
    '../../../packages/parts/src/sensors/{dht22,ultrasonic_hcsr04,soil_capacitive,rfid_rc522}/model.glb',
    '../../../packages/parts/src/actuators/{servo_sg90,stepper_nema17,relay_1ch,pump_mini}/model.glb',
    '../../../packages/parts/src/lights/{neopixel_ring_16,traffic_light}/model.glb',
    '../../../packages/parts/src/{displays/oled_096_i2c,input/keypad_4x4}/model.glb',
  ],
  { query: '?url', import: 'default', eager: true },
)
const LOOK = 0.62

/** The real models of the parts, standing on the belt in place of their pictures. One unit is one pixel. */
export function createShelf(shelf: HTMLElement, items: readonly HTMLElement[]) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  } catch {
    return null
  }
  shelf.append(canvas)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene()
  scene.environment = surroundings(renderer)
  const camera = new OrthographicCamera(0, 1, 0, -1, 1, 4000)
  camera.position.z = 2000
  const sun = new DirectionalLight(0xffffff, 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 1024)
  sun.shadow.radius = 5
  scene.add(sun, sun.target)
  const floor = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.2 }))
  floor.rotation.x = -Math.PI / 2 + LOOK
  floor.receiveShadow = true
  scene.add(floor)

  const parts = items.map((li, i) => {
    const holder = new Group()
    const turn = new Group()
    holder.rotation.x = LOOK
    holder.add(turn)
    holder.visible = false
    scene.add(holder)
    return { li, holder, turn, angle: i * 0.9 - 0.6, near: 0, came: 0, high: 0 }
  })
  let wide = 1
  let high = 1
  let item = 1
  let next = 0
  const load = async () => {
    const mine = parts[next++]
    if (!mine) return
    const url = Object.entries(MODELS).find(([path]) =>
      path.includes(`/${mine.li.dataset.part}/`),
    )?.[1]
    if (url) {
      try {
        const { group, size } = centred(await loadModel(url))
        const scale = 158 / Math.max(Math.hypot(size.x, size.z) * 0.82, size.y * 1.05)
        group.scale.setScalar(scale)
        mine.high = size.y * scale
        group.position.y = mine.high / 2
        mine.turn.add(group)
        // Its first drawing may take a moment: shaders and pictures go to the graphics card now.
        mine.holder.visible = true
        await renderer.compileAsync(mine.holder, camera, scene)
        // Its copies further along the belt hide their pictures too: the model stands wherever the part is in view.
        for (const li of shelf.querySelectorAll(`li[data-part="${mine.li.dataset.part}"]`))
          li.classList.add('solid')
      } catch {
        mine.holder.visible = false
      }
    }
    await load()
  }
  void load()
  void load()

  return {
    resize() {
      wide = shelf.clientWidth
      high = shelf.clientHeight
      item = items[0]!.offsetWidth
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
      renderer.setSize(wide, high, false)
      Object.assign(camera, { right: wide, bottom: -high })
      camera.updateProjectionMatrix()
      floor.scale.set(wide * 1.2, 900, 1)
      floor.position.set(wide / 2, -204, 0)
      sun.position.set(wide / 2 - 160, 760, 560)
      sun.target.position.set(wide / 2, -150, 0)
      Object.assign(sun.shadow.camera, {
        left: -wide / 2 - 100,
        right: wide / 2 + 100,
        top: 320,
        bottom: -320,
        near: 10,
        far: 2000,
      })
      sun.shadow.camera.updateProjectionMatrix()
    },
    colours() {
      ;(floor.material as ShadowMaterial).opacity = document.documentElement.classList.contains(
        'dark',
      )
        ? 0.42
        : 0.18
    },
    draw(dt: number, shift: number, over: number | null, calm: boolean) {
      const total = item * items.length
      parts.forEach((part, i) => {
        if (!part.li.classList.contains('solid')) return
        let x = i * item + item / 2 - shift
        if (x < -item) x += total
        part.holder.visible = x < wide + item
        if (!part.holder.visible) return
        const near = 1 - Math.exp(-dt * 7)
        part.near += ((over === i ? 1 : 0) - part.near) * near
        part.came += (1 - part.came) * (1 - Math.exp(-dt * 5))
        if (!calm) part.angle += dt * (0.22 + part.near * 1.5)
        part.turn.rotation.y = part.angle
        part.holder.scale.setScalar((0.82 + part.came * 0.18) * (1 + part.near * 0.16))
        part.holder.position.set(x, -196 + part.near * 10, 0)
      })
      renderer.render(scene, camera)
    },
  }
}
export type ShelfScene = NonNullable<ReturnType<typeof createShelf>>
