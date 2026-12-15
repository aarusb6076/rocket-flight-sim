// 3D view of a design's STL with markers on the rocket axis. The STL is in the rocket frame
// written by fusion/export_rocket.py: metres, x from the nose tip towards the tail.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

export interface Marker {
  x: number; // m from the nose tip, from the physics functions
  color: string;
}

let stop = () => {};
let loads = 0;

/** Draws the rocket. Returns the STL's extent along x (m), or undefined if another rocket was picked meanwhile. */
export async function showRocket(box: HTMLElement, stlUrl: string, markers: Marker[]) {
  stop();
  const load = ++loads;
  const geometry = await new STLLoader().loadAsync(stlUrl);
  if (load !== loads) return; // another rocket was picked while this one loaded

  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const length = max.x - min.x;
  const centre = new THREE.Vector3((min.x + max.x) / 2, 0, 0);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f6f8fa');
  scene.add(new THREE.AmbientLight('#ffffff', 1.2), new THREE.DirectionalLight('#ffffff', 2));
  const body = new THREE.MeshStandardMaterial({ color: '#8c959f', transparent: true, opacity: 0.45 });
  scene.add(new THREE.Mesh(geometry, body));
  for (const m of markers) {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(length / 60),
      new THREE.MeshBasicMaterial({ color: m.color, depthTest: false }), // drawn through the body
    );
    dot.position.set(m.x, 0, 0);
    dot.renderOrder = 1;
    scene.add(dot);
  }

  const height = 360;
  const camera = new THREE.PerspectiveCamera(30, box.clientWidth / height, length / 1000, length * 20);
  camera.position.set(centre.x, length * 0.35, length * 1.6);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(box.clientWidth, height);
  box.replaceChildren(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(centre);
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });

  stop = () => {
    renderer.setAnimationLoop(null);
    controls.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  return { min: min.x, max: max.x };
}

export function clearRocket(box: HTMLElement) {
  stop();
  loads++;
  box.replaceChildren();
}
