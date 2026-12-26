import { Box3, Group, PMREMGenerator, Vector3, type Object3D, type WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer'

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

/** A part's model from the app. */
export async function loadModel(url: string, shadows = true): Promise<Object3D> {
  await MeshoptDecoder.ready
  const { scene: model } = await loader.loadAsync(url)
  if (shadows) {
    model.traverse((o) => {
      o.castShadow = true
      o.receiveShadow = true
    })
  }
  return model
}

/** The model with its middle at zero, and how large it is. */
export function centred(model: Object3D): { group: Group; size: Vector3 } {
  const box = new Box3().setFromObject(model)
  model.position.sub(box.getCenter(new Vector3()))
  const group = new Group()
  group.add(model)
  return { group, size: box.getSize(new Vector3()) }
}

/** Soft light from all sides, so metal and plastic look like themselves. */
export function surroundings(renderer: WebGLRenderer) {
  const maker = new PMREMGenerator(renderer)
  const { texture } = maker.fromScene(new RoomEnvironment(), 0.03)
  maker.dispose()
  return texture
}
