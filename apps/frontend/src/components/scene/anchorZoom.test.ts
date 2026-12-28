import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { anchoredTarget } from "./anchorZoom";

/** engine 의 카메라와 같은 놓임 — 보는 점에서 거리 d, 방위 az, 고도 el */
function camera(at: { x: number; z: number }, d: number, az = 199, el = 44) {
  const a = az * THREE.MathUtils.DEG2RAD, e = el * THREE.MathUtils.DEG2RAD;
  const cam = new THREE.PerspectiveCamera(26, 1.6, 1, 9000);
  cam.position.set(at.x + Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d, at.z - Math.cos(a) * Math.cos(e) * d);
  cam.lookAt(at.x, 0, at.z);
  cam.updateMatrixWorld();
  return cam;
}
const onScreen = (cam: THREE.Camera, p: { x: number; z: number }) => new THREE.Vector3(p.x, 0, p.z).project(cam);
const BOX = [-600, -600, 600, 600];

describe("가리키는 곳을 향해 확대", () => {
  it("확대해도 축소해도 가리킨 땅의 점은 화면에서 움직이지 않는다", () => {
    const at = { x: 40, z: -30 }, p = { x: 260, z: 180 }, d = 900;
    for (const k of [0.5, 0.85, 1.18]) {
      const before = onScreen(camera(at, d), p);
      const after = onScreen(camera(anchoredTarget(at, p, k, BOX), d * k), p);
      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
    }
  });

  it("보는 점은 받침 밖으로 나가지 않는다", () => {
    expect(anchoredTarget({ x: 500, z: 0 }, { x: -600, z: 0 }, 2, BOX).x).toBe(600);
  });

  it("처음부터 받침 밖이던 보는 점은 첫 확대에서 튀지 않는다", () => {
    const next = anchoredTarget({ x: 0, z: 700 }, { x: 0, z: 700 }, 0.9, BOX);
    expect(next.z).toBe(700);
  });
});
