// 마스코트 '지기' — Blender GLB(public/jigi.glb)를 three + @react-three/fiber로 띄우고 노드 이름으로 움직인다.
// JIGI_Root(둥둥·기울기·점프·떨기·빙글), EXP_*(표정 전환), ARM_Glass(훑기·흔들기), FACE_Ring(평소 검정, 등급 색 발광·빨강 깜빡)
import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type JigiState = "idle" | "inspecting" | "green" | "yellow" | "red" | "gray";

const EXP_OF: Record<JigiState, string> = {
  idle: "EXP_Idle",
  gray: "EXP_Idle",
  inspecting: "EXP_Inspect",
  green: "EXP_Green",
  yellow: "EXP_Yellow",
  red: "EXP_Red",
};
const EXPS = ["EXP_Idle", "EXP_Inspect", "EXP_Green", "EXP_Yellow", "EXP_Red"];
// 앱의 등급 색과 같은 값
const RING_BLACK = new THREE.Color("#14171F");
const RING_GLOW: Record<JigiState, THREE.Color | null> = {
  idle: null,
  gray: null,
  inspecting: new THREE.Color("#3182F6"),
  green: new THREE.Color("#00C073"),
  yellow: new THREE.Color("#FFB331"),
  red: new THREE.Color("#F04452"),
};
const GLB_URL = `${import.meta.env.BASE_URL}jigi.glb`;

// 창 전체 마우스 위치(-1~1). 캔버스 밖에서도 고개를 돌리게
const pointer = { x: 0, y: 0 };
let pointerBound = false;
function bindPointer() {
  if (pointerBound) return;
  pointerBound = true;
  window.addEventListener("pointermove", (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  });
}

function webglOk(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

const damp = (cur: number, target: number, k: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-k * dt));

function Model({ state, spinAt }: { state: JigiState; spinAt: React.MutableRefObject<number> }) {
  const gltf = useLoader(GLTFLoader, GLB_URL);
  const { camera, gl, scene: rootScene } = useThree();

  // 인스턴스마다 장면과 링 재질을 따로(재질 공유로 다른 지기에 번지지 않게)
  const rig = useMemo(() => {
    const scene = gltf.scene.clone(true);
    const get = (n: string) => scene.getObjectByName(n) ?? null;
    const root = get("JIGI_Root")!;
    const arm = get("ARM_Glass");
    const stop = get("ARM_Stop");
    if (stop) stop.visible = false;
    const exps: Record<string, THREE.Object3D | null> = {};
    for (const e of EXPS) exps[e] = get(e);
    let ringMat: THREE.MeshStandardMaterial | null = null;
    const ring = get("FACE_Ring") as THREE.Mesh | null;
    if (ring && (ring.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
      ringMat = (ring.material as THREE.MeshStandardMaterial).clone();
      ring.material = ringMat;
    }
    // 띠 = 위험 등급 신호. 평소엔 검정 고무(#14171F, 정점 색 무시), 판정이 나면 등급 색 발광으로 켠다
    if (ringMat) {
      ringMat.vertexColors = false;
      ringMat.color.copy(RING_BLACK);
      ringMat.roughness = 0.42;
      ringMat.emissive.setRGB(0, 0, 0);
      ringMat.emissiveIntensity = 0;
      ringMat.toneMapped = false; // 발광색이 톤매핑으로 바래지 않게
      ringMat.needsUpdate = true;
    }
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      // 눈 재질은 Blender 발광 세기(6~10)가 웹 톤매핑에서 흰색으로 날아가 색이 안 보인다 → 발광색 그대로 칠하는 평면 재질로
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!Array.isArray(m.material) && mat?.name?.startsWith("M_Eye_")) {
        m.material = new THREE.MeshBasicMaterial({ color: mat.emissive.clone(), toneMapped: false, side: mat.side });
      }
    });
    // 화면 맞춤: 쉬는 자세의 경계 구
    const box = new THREE.Box3().setFromObject(scene);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    return {
      scene,
      root,
      arm,
      exps,
      ringMat,
      base: {
        y: root.position.y,
        armRot: arm ? arm.rotation.clone() : new THREE.Euler(),
      },
      box,
      sphere,
    };
  }, [gltf]);

  // 카메라·환경광
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const r = rig.sphere.radius * 0.92; // 점프·흔들기 여유
    const dist = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2));
    cam.position.set(rig.sphere.center.x, rig.sphere.center.y + r * 0.08, rig.sphere.center.z + dist);
    cam.lookAt(rig.sphere.center);
    cam.near = dist / 20;
    cam.far = dist * 10;
    cam.updateProjectionMatrix();

    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    rootScene.environment = env;
    return () => {
      rootScene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [camera, gl, rootScene, rig]);

  // 바닥 그림자 원(한 번만 만든다)
  const shadow = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(25,31,40,0.28)");
    grad.addColorStop(1, "rgba(25,31,40,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const geo = new THREE.PlaneGeometry(1, 1);
    return { mat, geo };
  }, []);
  const shadowRef = useRef<THREE.Mesh>(null);

  // 상태 전환 시각
  const anim = useRef({ ringLevel: 0, ringColor: RING_GLOW.inspecting!, state, since: 0, expScale: 1, blinkUntil: 0, nextBlink: 2.5, spin: 0, rotY: 0, rotX: 0, tiltZ: 0, armY: 0, armZ: 0 });
  useEffect(() => {
    if (anim.current.state !== state) {
      anim.current.state = state;
      anim.current.since = -1; // 다음 프레임에 현재 시각으로
      anim.current.expScale = 0.2; // 표정이 톡 하고 바뀌게
    }
  }, [state]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const a = anim.current;
    if (a.since < 0) a.since = t;
    const st = a.state;
    const since = t - a.since;
    const root = rig.root;
    const unit = rig.sphere.radius; // 모델 크기 기준

    // 둥둥(3초) + 상태별 높이
    let y = rig.base.y + Math.sin((t * Math.PI * 2) / 3) * unit * 0.05;
    if (st === "green" && since < 1.0) y += Math.abs(Math.sin((since * Math.PI) / 0.5)) * unit * 0.22; // 통통 두 번
    // 클릭 빙글
    let spinY = 0;
    if (spinAt.current > 0) {
      const p = (performance.now() - spinAt.current) / 800;
      if (p >= 1) spinAt.current = 0;
      else {
        const e = 1 - Math.pow(1 - p, 3);
        spinY = e * Math.PI * 2;
        y += Math.sin(p * Math.PI) * unit * 0.12;
      }
    }
    root.position.y = y;
    root.position.x = st === "red" ? Math.sin(t * 55) * unit * 0.012 : 0;

    // 마우스 따라 몸 살짝 + 기울기
    a.rotY = damp(a.rotY, pointer.x * 0.35, 4, dt);
    a.rotX = damp(a.rotX, pointer.y * 0.12, 4, dt);
    const tiltTarget = st === "yellow" ? Math.sin(t * 1.3) * 0.16 : Math.sin(t * 0.8) * 0.035;
    a.tiltZ = damp(a.tiltZ, tiltTarget, 5, dt);
    root.rotation.set(a.rotX, a.rotY + spinY, a.tiltZ);

    // 표정: 상태 그룹만 보이기 + 가끔 깜빡임(표정을 잠깐 감춤)
    if (t > a.nextBlink) {
      a.blinkUntil = t + 0.12;
      a.nextBlink = t + 2.5 + Math.random() * 3.5;
    }
    const blinking = t < a.blinkUntil && st !== "red";
    a.expScale = damp(a.expScale, 1, 14, dt);
    const want = EXP_OF[st];
    for (const name of EXPS) {
      const o = rig.exps[name];
      if (!o) continue;
      o.visible = name === want && !blinking;
      if (o.visible) o.scale.set(1, a.expScale, 1);
    }

    // 돋보기 팔: 검사 중 좌우 훑기, 초록이면 흔들기
    if (rig.arm) {
      let ty = 0;
      let tz = 0;
      if (st === "inspecting") {
        ty = -0.35 + Math.sin(t * 2.6) * 0.45;
        tz = -0.25;
      } else if (st === "green" && since < 2.2) {
        tz = -0.5 + Math.sin(since * 10) * 0.25;
      }
      a.armY = damp(a.armY, ty, 6, dt);
      a.armZ = damp(a.armZ, tz, 6, dt);
      const b = rig.base.armRot;
      rig.arm.rotation.set(b.x, b.y + a.armY, b.z + a.armZ);
    }

    // 띠: 등급 색으로 켜기(빨강 깜빡, 검사 중 파랑 은은히), 평소·회색은 꺼진 검정
    if (rig.ringMat) {
      const c = RING_GLOW[st];
      let level = 0;
      if (c) {
        if (st === "red") level = Math.sin(t * 9) > 0 ? 1 : 0.12;
        else if (st === "inspecting") level = 0.45 + Math.sin(t * 3) * 0.2;
        else level = 0.9;
        a.ringColor = c;
      }
      a.ringLevel = st === "red" ? level : damp(a.ringLevel, level, 6, dt);
      rig.ringMat.emissive.copy(a.ringColor);
      rig.ringMat.emissiveIntensity = a.ringLevel;
    }

    // 그림자: 떠오르면 작고 옅게
    const s = shadowRef.current;
    if (s) {
      const lift = (y - rig.base.y) / unit;
      const k = 1 - Math.min(0.4, Math.max(0, lift) * 1.5);
      s.scale.set(unit * 1.5 * k, unit * 1.5 * k, 1);
      (s.material as THREE.MeshBasicMaterial).opacity = 0.9 * k;
    }
  });

  return (
    <>
      <primitive object={rig.scene} />
      <mesh
        ref={shadowRef}
        geometry={shadow.geo}
        material={shadow.mat}
        rotation-x={-Math.PI / 2}
        position={[rig.sphere.center.x, rig.box.min.y - unit(rig) * 0.02, rig.sphere.center.z]}
      />
    </>
  );
}

const unit = (rig: { sphere: THREE.Sphere }) => rig.sphere.radius;

export default function Jigi({ state, size = 160, onClick }: { state: JigiState; size?: number; onClick?: () => void }) {
  const ok = useMemo(webglOk, []);
  const spinAt = useRef(0);
  useEffect(bindPointer, []);
  if (!ok) return null;
  return (
    <div
      style={{ width: size, height: size, cursor: "pointer" }}
      onClick={() => {
        spinAt.current = performance.now();
        onClick?.();
      }}
      title="지기"
    >
      <Canvas
        dpr={[1, 2]}
        gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
        camera={{ fov: 28, position: [0, 0.3, 1.6] }}
        style={{ background: "transparent" }}
      >
        <ambientLight intensity={0.55} />
        <hemisphereLight args={["#ffffff", "#dfe3e8", 0.5]} />
        <directionalLight position={[1.6, 2.4, 2.2]} intensity={2.1} />
        <directionalLight position={[-2, 0.8, -1.5]} intensity={0.5} color="#e8f3ff" />
        <Suspense fallback={null}>
          <Model state={state} spinAt={spinAt} />
        </Suspense>
      </Canvas>
    </div>
  );
}
