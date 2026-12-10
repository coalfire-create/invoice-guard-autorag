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

function Model({ state, spinAt, pulseAt, lift = 0 }: { state: JigiState; spinAt: React.MutableRefObject<number>; pulseAt?: number; lift?: number }) {
  const gltf = useLoader(GLTFLoader, GLB_URL);
  const { camera, gl, scene: rootScene } = useThree();

  // 인스턴스마다 장면과 링 재질을 따로(재질 공유로 다른 지기에 번지지 않게)
  const rig = useMemo(() => {
    const scene = gltf.scene.clone(true);
    const get = (n: string) => scene.getObjectByName(n) ?? null;
    const root = get("JIGI_Root")!;
    const arm = get("ARM_Glass");
    const shines = ["ARM_Glass_Shine", "ARM_Glass_ShineDot"].map(get).filter((o): o is THREE.Object3D => !!o);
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
      shines,
      shineBase: shines.map((o) => o.scale.x),
      exps,
      ringMat,
      base: {
        x: root.position.x,
        y: root.position.y,
        z: root.position.z,
        armRot: arm ? arm.rotation.clone() : new THREE.Euler(),
      },
      box,
      sphere,
    };
  }, [gltf]);

  // 카메라·환경광
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const r = rig.sphere.radius * 1.05; // 둥실·깡총·두리번 여유
    const dist = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2));
    // lift>0이면 모델을 화면 위쪽에 그린다(카드 머리처럼 아래가 잘리는 자리용)
    const ty = rig.sphere.center.y - r * lift;
    cam.position.set(rig.sphere.center.x, ty + r * 0.08, rig.sphere.center.z + dist);
    cam.lookAt(rig.sphere.center.x, ty, rig.sphere.center.z);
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
  }, [camera, gl, rootScene, rig, lift]);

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

  // 움직임 상태(프레임마다 새 객체를 만들지 않도록 숫자만 담는다)
  const reduced = useMemo(() => {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }, []);
  const anim = useRef({
    state,
    since: 0,
    // 상태별 가중치(0.4초 보간)
    wInspect: 0,
    wGreen: 0,
    wYellow: 0,
    wRed: 0,
    expPop: 1,
    blinkAt: 1.5,
    nextBlink: 3.2,
    lookAt: 0,
    lookDir: 0,
    nextLook: 6.5,
    look: 0,
    rotY: 0,
    rotX: 0,
    armY: 0,
    armZ: 0,
    ringLevel: 0,
    ringColor: RING_GLOW.inspecting!,
    hopAt: -10,
  });
  useEffect(() => {
    if (anim.current.state !== state) {
      anim.current.state = state;
      anim.current.since = -1;
      anim.current.expPop = 0.2;
    }
  }, [state]);
  // 새 문서가 막 들어왔으면(2초 안) 깡총 + 한 바퀴
  useEffect(() => {
    if (pulseAt && Date.now() - pulseAt < 2000) anim.current.hopAt = -1;
  }, [pulseAt]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const a = anim.current;
    if (a.since < 0) a.since = t;
    if (a.hopAt === -1) a.hopAt = t;
    const st = a.state;
    const since = t - a.since;
    const root = rig.root;
    const u = rig.sphere.radius;
    const A = reduced ? 0.4 : 1; // 동작 줄이기 설정이면 진폭만 줄인다

    // 상태 가중치를 0.4초쯤에 걸쳐 바꾼다
    const k = 8;
    a.wInspect = damp(a.wInspect, st === "inspecting" ? 1 : 0, k, dt);
    a.wGreen = damp(a.wGreen, st === "green" ? 1 : 0, k, dt);
    a.wYellow = damp(a.wYellow, st === "yellow" ? 1 : 0, k, dt);
    a.wRed = damp(a.wRed, st === "red" ? 1 : 0, k, dt);

    // ── 상시 움직임: 주기가 다른 사인파를 섞어 기계적이지 않게 ──
    // 둥실(상하) + 살짝 좌우 8자
    let y = rig.base.y + A * u * (0.055 * Math.sin(t * 2.09) + 0.02 * Math.sin(t * 3.7 + 1.3) + 0.012 * Math.sin(t * 0.61 + 2.1));
    let x = A * u * (0.04 * Math.sin(t * 1.05) + 0.012 * Math.sin(t * 2.6 + 0.4));
    y += A * u * 0.018 * Math.sin(t * 2.1 + 0.5); // 8자의 세로 성분(가로의 두 배 주기)
    let rotZ = A * (0.05 * Math.sin(t * 0.93) + 0.022 * Math.sin(t * 2.31 + 0.7));
    let rotX = A * (0.03 * Math.sin(t * 1.13 + 0.4) + 0.012 * Math.sin(t * 2.9));
    let rotYExtra = A * (0.07 * Math.sin(t * 0.57 + 1.1) + 0.025 * Math.sin(t * 1.7));

    // 두리번: 6~10초마다 고개를 좌우로 한 번
    if (t > a.nextLook) {
      a.lookAt = t;
      a.lookDir = Math.random() < 0.5 ? -1 : 1;
      a.nextLook = t + 6 + Math.random() * 4;
    }
    const lp = t - a.lookAt;
    const lookTarget = lp < 1.6 ? a.lookDir * (lp < 0.8 ? 0.55 : -0.3) : 0;
    a.look = damp(a.look, lookTarget * A, 6, dt);

    // ── 상태별 동작(가중치를 곱해 부드럽게 섞음) ──
    // 초록: 들어오자마자 신나게 두 번 점프
    if (st === "green" && since < 1.0) y += Math.abs(Math.sin((since * Math.PI) / 0.5)) * u * 0.24 * A;
    y += a.wGreen * A * u * 0.02 * Math.abs(Math.sin(t * 4.2));
    // 노랑: 고개 갸웃 반복
    rotZ += a.wYellow * A * 0.2 * Math.sin(t * 1.4);
    // 빨강: 부르르 떨기 + 경계 자세(살짝 뒤로)
    x += a.wRed * u * (0.012 * Math.sin(t * 57) + 0.006 * Math.sin(t * 41 + 1)) * A;
    rotX -= a.wRed * 0.14;
    // 검사 중: 살짝 앞으로 숙여 돋보기로 들여다보기
    rotX += a.wInspect * 0.08;

    // 이벤트: 새 문서 깡총 + 한 바퀴 / 클릭 빙글
    let spinY = 0;
    const hp = (t - a.hopAt) / 0.9;
    if (hp >= 0 && hp < 1) {
      spinY += (1 - Math.pow(1 - hp, 3)) * Math.PI * 2;
      y += Math.sin(hp * Math.PI) * u * 0.28;
    }
    if (spinAt.current > 0) {
      const p = (performance.now() - spinAt.current) / 800;
      if (p >= 1) spinAt.current = 0;
      else {
        spinY += (1 - Math.pow(1 - p, 3)) * Math.PI * 2;
        y += Math.sin(p * Math.PI) * u * 0.12;
      }
    }

    // 마우스 따라보기(멈춰도 위의 움직임은 계속)
    a.rotY = damp(a.rotY, pointer.x * 0.32, 4, dt);
    a.rotX = damp(a.rotX, pointer.y * 0.1, 4, dt);

    root.position.set(rig.base.x + x, y, rig.base.z);
    root.rotation.set(a.rotX + rotX, a.rotY + rotYExtra + a.look + spinY, rotZ);

    // 표정 + 3~5초마다 눈 깜빡임(눈 그룹 scaleY)
    if (t > a.nextBlink) {
      a.blinkAt = t;
      a.nextBlink = t + 3 + Math.random() * 2;
    }
    const bp = (t - a.blinkAt) / 0.16;
    const blink = bp >= 0 && bp < 1 && st !== "red" ? 1 - 0.9 * Math.sin(bp * Math.PI) : 1;
    a.expPop = damp(a.expPop, 1, 14, dt);
    const want = EXP_OF[st];
    for (const name of EXPS) {
      const o = rig.exps[name];
      if (!o) continue;
      o.visible = name === want;
      if (o.visible) o.scale.set(1, a.expPop * blink, 1);
    }

    // 돋보기 팔: 평소엔 천천히 흔들, 검사 중엔 앞으로 들어 좌우 훑기, 초록이면 처음에 흔들기
    if (rig.arm) {
      let ty = A * (0.09 * Math.sin(t * 0.9 + 1) + 0.04 * Math.sin(t * 2.2));
      let tz = A * (0.12 * Math.sin(t * 1.3) + 0.05 * Math.sin(t * 3.1 + 0.6));
      ty += a.wInspect * (-0.35 + Math.sin(t * 2.6) * 0.45);
      tz += a.wInspect * -0.28;
      if (st === "green" && since < 2.2) tz += -0.5 + Math.sin(since * 10) * 0.25;
      tz += a.wRed * 0.15;
      a.armY = damp(a.armY, ty, 8, dt);
      a.armZ = damp(a.armZ, tz, 8, dt);
      const b = rig.base.armRot;
      rig.arm.rotation.set(b.x, b.y + a.armY, b.z + a.armZ);
    }
    // 렌즈 반짝임: 짧게 번쩍이는 하이라이트
    for (let i = 0; i < rig.shines.length; i++) {
      const g = Math.pow(Math.max(0, Math.sin(t * 1.9 + i * 0.8)), 12);
      const sc = rig.shineBase[i] * (0.85 + 0.9 * g);
      rig.shines[i].scale.set(sc, sc, sc);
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
    const sh = shadowRef.current;
    if (sh) {
      const lift = (y - rig.base.y) / u;
      const q = 1 - Math.min(0.45, Math.max(0, lift) * 1.5);
      sh.scale.set(u * 1.5 * q, u * 1.5 * q, 1);
      sh.position.x = rig.sphere.center.x + x;
      (sh.material as THREE.MeshBasicMaterial).opacity = 0.9 * q;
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

export default function Jigi({
  state,
  size = 160,
  onClick,
  pulseAt,
  lift,
}: {
  lift?: number;
  state: JigiState;
  size?: number;
  onClick?: () => void;
  /** 이 문서의 새 결과가 도착한 시각(ms). 2초 안이면 깡총 + 한 바퀴 */
  pulseAt?: number;
}) {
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
          <Model state={state} spinAt={spinAt} pulseAt={pulseAt} lift={lift} />
        </Suspense>
      </Canvas>
    </div>
  );
}
