// ─────────────────────────────────────────────────────────────
//  NASA-Grade Interactive 3D Jupiter Visualization
//  Three.js r0.161 · ES Modules · PBR Pipeline
// ─────────────────────────────────────────────────────────────

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

// ── Constants ──────────────────────────────────────────────
const JUPITER_RADIUS = 5;
const JUPITER_TILT = THREE.MathUtils.degToRad(3.13);

// ── Renderer ───────────────────────────────────────────────
const container = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.physicallyCorrectLights = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// ── Scene ──────────────────────────────────────────────────
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000005);

// ── Camera ─────────────────────────────────────────────────
const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  500
);
camera.position.set(0, 8, 20);

// ── Controls ───────────────────────────────────────────────
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.04;
controls.minDistance = 8;
controls.maxDistance = 40;
controls.enablePan = false;
controls.rotateSpeed = 0.5;

// ── Texture Loader ─────────────────────────────────────────
const loader = new THREE.TextureLoader();

function loadTex(path, encoding) {
  const tex = loader.load(path);
  if (encoding === "srgb") tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

// ── Jupiter Group (tilted) ─────────────────────────────────
const jupiterGroup = new THREE.Group();
jupiterGroup.rotation.z = JUPITER_TILT;
scene.add(jupiterGroup);

// ─────────────────────────────────────────────────────────
//  1. JUPITER SURFACE (PBR Gas Giant)
// ─────────────────────────────────────────────────────────
function createJupiter() {
  const geometry = new THREE.SphereGeometry(JUPITER_RADIUS, 128, 128);

  const albedoMap = loadTex("textures/jupiter_albedo.jpg", "srgb");
  // Enable horizontal wrapping for animated band offset
  albedoMap.wrapS = THREE.RepeatWrapping;

  const material = new THREE.MeshPhysicalMaterial({
    map: albedoMap,
    roughness: 1.0,
    metalness: 0.0,
    clearcoat: 0.3,
    clearcoatRoughness: 0.6,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // ── Storm distortion shader (UV flow effect) ──
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = { value: 0 };

    // Inject time uniform declaration
    shader.fragmentShader =
      "uniform float time;\n" + shader.fragmentShader;

    // Replace map sampling with distorted UV for gas band flow
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #ifdef USE_MAP
        vec2 distortedUv = vMapUv;
        // Horizontal band flow — different speeds per latitude
        distortedUv.x += sin(distortedUv.y * 20.0 + time * 0.5) * 0.008;
        // Smaller turbulence ripples
        distortedUv.x += sin(distortedUv.y * 50.0 + time * 1.2) * 0.003;
        vec4 sampledDiffuseColor = texture2D(map, distortedUv);
        #ifdef DECODE_VIDEO_TEXTURE
          sampledDiffuseColor = vec4(mix(pow(sampledDiffuseColor.rgb * 0.9478672986 + vec3(0.0521327014), vec3(2.4)), sampledDiffuseColor.rgb * 0.0773993808, vec3(lessThanEqual(sampledDiffuseColor.rgb, vec3(0.04045)))), sampledDiffuseColor.w);
        #endif
        diffuseColor *= sampledDiffuseColor;
      #endif
      `
    );

    mesh.userData.shader = shader;
  };

  return mesh;
}

// ─────────────────────────────────────────────────────────
//  2. ATMOSPHERE (Warm Orange Fresnel Glow)
// ─────────────────────────────────────────────────────────
function createAtmosphere() {
  const geometry = new THREE.SphereGeometry(JUPITER_RADIUS + 0.45, 128, 128);

  const material = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fresnel = 1.0 - dot(vNormal, vViewDir);
        fresnel = pow(fresnel, 2.0);
        // Warm orange glow — characteristic of Jupiter's atmosphere
        vec3 atmosphereColor = vec3(1.0, 0.7, 0.5);
        gl_FragColor = vec4(atmosphereColor, fresnel * 1.2);
      }
    `,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });

  return new THREE.Mesh(geometry, material);
}

// ─────────────────────────────────────────────────────────
//  3. STARFIELD
// ─────────────────────────────────────────────────────────
function createStarfield() {
  const starCount = 6000;
  const positions = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const colors = new Float32Array(starCount * 3);

  for (let i = 0; i < starCount; i++) {
    // Uniform sphere distribution
    const r = 200 + Math.random() * 100;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);

    // Vary size for depth
    sizes[i] = 0.3 + Math.random() * 0.7;

    // Slight warm/cool color variation
    const temp = Math.random();
    if (temp < 0.15) {
      // warm orange-ish
      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 0.85;
      colors[i * 3 + 2] = 0.7;
    } else if (temp < 0.3) {
      // cool blue
      colors[i * 3] = 0.7;
      colors[i * 3 + 1] = 0.8;
      colors[i * 3 + 2] = 1.0;
    } else {
      // white
      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 1.0;
      colors[i * 3 + 2] = 1.0;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 0.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.55,
    vertexColors: true,
    depthWrite: false,
  });

  const points = new THREE.Points(geometry, material);
  return points;
}

// ─────────────────────────────────────────────────────────
//  4. LIGHTING (Softer for gas giant)
// ─────────────────────────────────────────────────────────
function createLighting() {
  // Directional sunlight — softer than Earth
  const sunLight = new THREE.DirectionalLight(0xffffff, 2.0);
  sunLight.position.set(20, 5, 20);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 60;
  sunLight.shadow.camera.left = -15;
  sunLight.shadow.camera.right = 15;
  sunLight.shadow.camera.top = 15;
  sunLight.shadow.camera.bottom = -15;
  sunLight.shadow.bias = -0.0005;

  // Subtle ambient — slightly blue-grey for space feel
  const ambientLight = new THREE.AmbientLight(0x8888aa, 0.15);

  // Subtle back-rim light for cinematic look
  const rimLight = new THREE.DirectionalLight(0x4466aa, 0.3);
  rimLight.position.set(-15, 5, -15);

  return { sunLight, ambientLight, rimLight };
}

// ═════════════════════════════════════════════════════════
//  ASSEMBLE SCENE
// ═════════════════════════════════════════════════════════

// Jupiter surface
const jupiter = createJupiter();
jupiterGroup.add(jupiter);

// Starfield
const starfield = createStarfield();
scene.add(starfield);

// Lighting
const { sunLight, ambientLight, rimLight } = createLighting();
scene.add(sunLight, ambientLight, rimLight);

// ═════════════════════════════════════════════════════════
//  ANIMATION LOOP
// ═════════════════════════════════════════════════════════

const clockEl = document.getElementById("utc-clock");
let previousTime = performance.now() / 1000;

function animate() {
  requestAnimationFrame(animate);

  const currentTime = performance.now() / 1000;
  const delta = Math.min(currentTime - previousTime, 0.1); // clamp
  previousTime = currentTime;

  // ── Jupiter fast rotation (gas giant rotates in ~10 hours) ──
  jupiter.rotation.y += delta * 0.25;

  // ── Animated band offset (gas flow illusion) ──
  if (jupiter.material.map) {
    jupiter.material.map.offset.x += delta * 0.01;
  }

  // ── Storm shader time update ──
  if (jupiter.userData.shader) {
    jupiter.userData.shader.uniforms.time.value += delta;
  }

  // ── Starfield slow rotation ──
  starfield.rotation.y += delta * 0.001;

  // ── UTC clock display ──
  if (clockEl) {
    const now = new Date();
    clockEl.textContent =
      "UTC " +
      String(now.getUTCHours()).padStart(2, "0") +
      ":" +
      String(now.getUTCMinutes()).padStart(2, "0") +
      ":" +
      String(now.getUTCSeconds()).padStart(2, "0");
  }

  controls.update();
  renderer.render(scene, camera);
}

animate();

// ═════════════════════════════════════════════════════════
//  RESIZE HANDLER
// ═════════════════════════════════════════════════════════

function onWindowResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

window.addEventListener("resize", onWindowResize);
