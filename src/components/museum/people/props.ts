import * as THREE from "three";
import type { Person } from "./person";

/** A phone in the right hand, in the hand bone's frame: found from take_picture's pose with both hands framing the shot. */
const PHONE = {
  bone: "Bip01_R_Hand",
  position: [0.103, 0.111, 0.02],
  quaternion: [-0.0269, -0.0052, 0.5735, 0.8187],
  size: [0.155, 0.075, 0.008],
} as const;
/** Headphones in the head bone's frame, built around the point between the ears: +x to the wearer's left, +y up. */
const HEADPHONES = {
  bone: "Bip01_Head",
  position: [0.085, -0.01, 0],
  quaternion: [-0.5, -0.5, -0.5, 0.5],
  cup: { radius: 0.034, depth: 0.026, aside: 0.1 },
  band: { width: 0.1, height: 0.13, thickness: 0.006 },
} as const;

/** Gives someone a phone in landscape, its screen toward whoever holds it up. */
export function holdPhone(person: Person): THREE.Object3D {
  const body = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.3, metalness: 0.6 });
  const screen = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.1, emissive: 0xb8c4cc, emissiveIntensity: 0.8 });
  const phone = new THREE.Mesh(new THREE.BoxGeometry(...PHONE.size), [body, body, body, body, screen, body]);
  return give(person, PHONE, phone);
}

/** Puts headphones on someone's head. */
export function wearHeadphones(person: Person): THREE.Object3D {
  const { cup, band } = HEADPHONES;
  const shell = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.45, metalness: 0.2 });
  const headphones = new THREE.Group();
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(cup.radius, cup.radius, cup.depth, 24), shell);
    ear.rotation.z = Math.PI / 2;
    ear.position.x = cup.aside * side;
    headphones.add(ear);
  }
  const arc = new THREE.EllipseCurve(0, 0, band.width, band.height, 0, Math.PI);
  const points = arc.getPoints(24).map(({ x, y }) => new THREE.Vector3(x, y, 0));
  headphones.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 32, band.thickness, 8), shell));
  return give(person, HEADPHONES, headphones);
}

/** Frees the geometry of something given to a person. Its materials go with the person. */
export function takeAway(prop: THREE.Object3D) {
  prop.removeFromParent();
  prop.traverse((part) => {
    if (part instanceof THREE.Mesh) part.geometry.dispose();
  });
}

/** Fixes `prop` to a person at a place found for one of their bones. */
function give(person: Person, { bone, position, quaternion }: typeof PHONE | typeof HEADPHONES, prop: THREE.Object3D) {
  const [x, y, z] = position;
  prop.position.set(x, y, z);
  const [qx, qy, qz, qw] = quaternion;
  prop.quaternion.set(qx, qy, qz, qw);
  person.hold(bone, prop);
  return prop;
}
