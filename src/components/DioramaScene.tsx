import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, type MutableRefObject, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { TiltVector } from '../hooks/useDeviceOrientation';
import type { DioramaAsset, DioramaSettings } from '../types/diorama';
import {
  CAMERA_CONSTRAINTS,
  computeBoxDimensions,
  computeParallaxLoopPose,
  createCurvedDioramaGeometry,
  createFrameSurfaceTexture,
  FRAME_STYLES,
  kelvinToHex,
} from '../utils/dioramaGeometry';

export interface DioramaSceneProps {
  asset: DioramaAsset;
  settings: DioramaSettings;
  gyroEnabled: boolean;
  gyroTilt: TiltVector;
  resetSignal: number;
  exportPoseProgressRef: MutableRefObject<number | null>;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
}

interface ShadowboxContentProps {
  asset: DioramaAsset;
  settings: DioramaSettings;
  gyroEnabled: boolean;
  gyroTilt: TiltVector;
  resetSignal: number;
  exportPoseProgressRef: MutableRefObject<number | null>;
}

function useLoadedTexture(url: string, isColor: boolean): THREE.Texture | null {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    let disposed = false;
    const loader = new THREE.TextureLoader();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) {
      loader.setCrossOrigin('anonymous');
    }

    loader.load(
      url,
      (loaded) => {
        if (disposed) {
          loaded.dispose();
          return;
        }
        loaded.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        loaded.minFilter = THREE.LinearMipmapLinearFilter;
        loaded.magFilter = THREE.LinearFilter;
        loaded.anisotropy = 8;
        loaded.needsUpdate = true;
        setTexture(loaded);
      },
      undefined,
      () => {
        if (!disposed) {
          setTexture(null);
        }
      },
    );

    return () => {
      disposed = true;
      setTexture((prev) => {
        prev?.dispose();
        return null;
      });
    };
  }, [url, isColor]);

  return texture;
}

function createGlassGlintTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.clearRect(0, 0, 512, 512);
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0.0, 'rgba(255, 248, 232, 0.0)');
  grad.addColorStop(0.22, 'rgba(255, 248, 232, 0.24)');
  grad.addColorStop(0.34, 'rgba(255, 248, 232, 0.04)');
  grad.addColorStop(0.56, 'rgba(255, 248, 232, 0.0)');
  grad.addColorStop(0.68, 'rgba(255, 248, 232, 0.12)');
  grad.addColorStop(0.78, 'rgba(255, 248, 232, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function ShadowboxInterior({
  asset,
  settings,
  gyroEnabled,
  gyroTilt,
  resetSignal,
  exportPoseProgressRef,
}: ShadowboxContentProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const reliefMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const autoTimeRef = useRef(0);
  const { camera } = useThree();

  const dims = useMemo(() => computeBoxDimensions(asset.aspectRatio), [asset.aspectRatio]);
  const frameStyle = FRAME_STYLES[settings.frameStyle];
  const spotlightHex = useMemo(() => kelvinToHex(settings.lightingWarmth), [settings.lightingWarmth]);

  const colorTexture = useLoadedTexture(asset.imageUrl, true);
  const depthTexture = useLoadedTexture(asset.depthMapUrl, false);
  const depthPreviewTexture = useLoadedTexture(asset.depthMapUrl, true);
  const activeMap = settings.showDepthMap ? depthPreviewTexture : colorTexture;

  useEffect(() => {
    const material = reliefMaterialRef.current;
    if (!material) return;
    material.map = activeMap;
    material.displacementMap = depthTexture;
    material.needsUpdate = true;
  }, [activeMap, depthTexture]);

  const frameTexture = useMemo(() => createFrameSurfaceTexture(frameStyle), [frameStyle]);
  const glassGlintTexture = useMemo(() => createGlassGlintTexture(), []);

  useEffect(() => {
    return () => {
      frameTexture?.dispose();
    };
  }, [frameTexture]);

  useEffect(() => {
    return () => {
      glassGlintTexture?.dispose();
    };
  }, [glassGlintTexture]);

  const reliefGeometry = useMemo(
    () =>
      createCurvedDioramaGeometry(
        dims.photoWidth,
        dims.photoHeight,
        192,
        144,
        settings.backdropCurvature,
      ),
    [dims.photoWidth, dims.photoHeight, settings.backdropCurvature],
  );

  useEffect(() => {
    return () => {
      reliefGeometry.dispose();
    };
  }, [reliefGeometry]);

  // Reset camera smoothly when resetSignal increments
  useEffect(() => {
    camera.position.set(0, 0.05, CAMERA_CONSTRAINTS.defaultDistance);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [resetSignal, camera]);

  useFrame((_, delta) => {
    const exportProgress = exportPoseProgressRef.current;

    // 1. Imperative seamless loop pose during video export
    if (exportProgress !== null) {
      const pose = computeParallaxLoopPose(exportProgress, CAMERA_CONSTRAINTS.defaultDistance);
      camera.position.set(pose.x, pose.y, pose.z);
      camera.lookAt(0, 0, 0);
      return;
    }

    // 2. Smooth auto-parallax gallery walk-by
    if (settings.autoParallax && !gyroEnabled) {
      autoTimeRef.current = (autoTimeRef.current + delta * 0.14) % 1;
      const pose = computeParallaxLoopPose(autoTimeRef.current, CAMERA_CONSTRAINTS.defaultDistance);
      camera.position.lerp(new THREE.Vector3(pose.x, pose.y, pose.z), Math.min(1, delta * 3.5));
      camera.lookAt(0, 0, 0);
      controlsRef.current?.update();
      return;
    }

    // 3. Mobile gyroscope parallax shift
    if (gyroEnabled) {
      const targetX = gyroTilt.x * 1.65;
      const targetY = -gyroTilt.y * 0.95;
      const distance = camera.position.length() || CAMERA_CONSTRAINTS.defaultDistance;
      const zSq = Math.max(1.5, distance * distance - targetX * targetX - targetY * targetY);
      const targetPos = new THREE.Vector3(targetX, targetY, Math.sqrt(zSq));
      camera.position.lerp(targetPos, Math.min(1, delta * 6.5));
      camera.lookAt(0, 0, 0);
      controlsRef.current?.update();
    }
  });

  const frameMatProps = {
    color: frameStyle.outerColor,
    map: frameTexture ?? undefined,
    roughness: frameStyle.roughness,
    metalness: frameStyle.metalness,
  };

  const innerWallThickness = 0.04;
  const bevelWidth = 0.045;
  const glassOpacity = Math.max(0.02, settings.glassReflection * 0.28);

  return (
    <>
      <color attach="background" args={['#0d0c0a']} />

      {/* Warm museum gallery ambient + directional overhead track spotlights */}
      <ambientLight intensity={0.34} color="#f5e9d6" />
      <hemisphereLight args={[spotlightHex, '#181410', 0.42]} />

      {/* Primary overhead museum spotlight angled down into the shadowbox */}
      <spotLight
        position={[0, dims.outerHeight * 1.15, 2.55]}
        angle={0.78}
        penumbra={0.85}
        intensity={18}
        distance={14}
        decay={1.55}
        color={spotlightHex}
        castShadow
      />

      {/* Secondary sculptural raking side light to reveal 3D relief contours */}
      <directionalLight
        position={[2.4, 1.8, 3.2]}
        intensity={1.35}
        color={spotlightHex}
      />
      <directionalLight position={[-2.2, -0.6, 2.4]} intensity={0.42} color="#dce4f2" />

      {/* Museum Display Shadowbox Group */}
      <group name="museum-shadowbox">
        {/* Top wooden/metal outer rail */}
        <mesh position={[0, dims.photoHeight / 2 + dims.frameThickness / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[dims.outerWidth, dims.frameThickness, dims.boxDepth]} />
          <meshStandardMaterial {...frameMatProps} />
        </mesh>

        {/* Bottom wooden/metal outer rail */}
        <mesh position={[0, -(dims.photoHeight / 2 + dims.frameThickness / 2), 0]} castShadow receiveShadow>
          <boxGeometry args={[dims.outerWidth, dims.frameThickness, dims.boxDepth]} />
          <meshStandardMaterial {...frameMatProps} />
        </mesh>

        {/* Left wooden/metal outer rail */}
        <mesh position={[-(dims.photoWidth / 2 + dims.frameThickness / 2), 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[dims.frameThickness, dims.photoHeight, dims.boxDepth]} />
          <meshStandardMaterial {...frameMatProps} />
        </mesh>

        {/* Right wooden/metal outer rail */}
        <mesh position={[dims.photoWidth / 2 + dims.frameThickness / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[dims.frameThickness, dims.photoHeight, dims.boxDepth]} />
          <meshStandardMaterial {...frameMatProps} />
        </mesh>

        {/* Brushed brass / accent inner front molding bevel */}
        <mesh position={[0, dims.photoHeight / 2 + bevelWidth / 2, dims.boxDepth / 2 - 0.015]}>
          <boxGeometry args={[dims.photoWidth + bevelWidth * 2, bevelWidth, 0.04]} />
          <meshStandardMaterial color={frameStyle.bevelAccentColor} roughness={0.34} metalness={0.72} />
        </mesh>
        <mesh position={[0, -(dims.photoHeight / 2 + bevelWidth / 2), dims.boxDepth / 2 - 0.015]}>
          <boxGeometry args={[dims.photoWidth + bevelWidth * 2, bevelWidth, 0.04]} />
          <meshStandardMaterial color={frameStyle.bevelAccentColor} roughness={0.34} metalness={0.72} />
        </mesh>
        <mesh position={[-(dims.photoWidth / 2 + bevelWidth / 2), 0, dims.boxDepth / 2 - 0.015]}>
          <boxGeometry args={[bevelWidth, dims.photoHeight, 0.04]} />
          <meshStandardMaterial color={frameStyle.bevelAccentColor} roughness={0.34} metalness={0.72} />
        </mesh>
        <mesh position={[dims.photoWidth / 2 + bevelWidth / 2, 0, dims.boxDepth / 2 - 0.015]}>
          <boxGeometry args={[bevelWidth, dims.photoHeight, 0.04]} />
          <meshStandardMaterial color={frameStyle.bevelAccentColor} roughness={0.34} metalness={0.72} />
        </mesh>

        {/* Matte recessed museum interior chamber walls */}
        <mesh position={[0, 0, dims.backWallZ]} receiveShadow>
          <planeGeometry args={[dims.photoWidth + 0.04, dims.photoHeight + 0.04]} />
          <meshStandardMaterial color={frameStyle.innerMatColor} roughness={0.95} metalness={0.02} />
        </mesh>
        <mesh position={[0, dims.photoHeight / 2 - innerWallThickness / 2, -0.02]} receiveShadow>
          <boxGeometry args={[dims.photoWidth, innerWallThickness, dims.boxDepth - 0.08]} />
          <meshStandardMaterial color={frameStyle.innerMatColor} roughness={0.95} metalness={0.02} />
        </mesh>
        <mesh position={[0, -(dims.photoHeight / 2 - innerWallThickness / 2), -0.02]} receiveShadow>
          <boxGeometry args={[dims.photoWidth, innerWallThickness, dims.boxDepth - 0.08]} />
          <meshStandardMaterial color={frameStyle.innerMatColor} roughness={0.95} metalness={0.02} />
        </mesh>
        <mesh position={[-(dims.photoWidth / 2 - innerWallThickness / 2), 0, -0.02]} receiveShadow>
          <boxGeometry args={[innerWallThickness, dims.photoHeight, dims.boxDepth - 0.08]} />
          <meshStandardMaterial color={frameStyle.innerMatColor} roughness={0.95} metalness={0.02} />
        </mesh>
        <mesh position={[dims.photoWidth / 2 - innerWallThickness / 2, 0, -0.02]} receiveShadow>
          <boxGeometry args={[innerWallThickness, dims.photoHeight, dims.boxDepth - 0.08]} />
          <meshStandardMaterial color={frameStyle.innerMatColor} roughness={0.95} metalness={0.02} />
        </mesh>

        {/* Subtle recessed overhead museum light bar inside the top chamber */}
        <mesh position={[0, dims.photoHeight / 2 - 0.045, 0.15]}>
          <boxGeometry args={[dims.photoWidth * 0.56, 0.018, 0.05]} />
          <meshStandardMaterial
            color={spotlightHex}
            emissive={spotlightHex}
            emissiveIntensity={1.6}
            roughness={0.2}
          />
        </mesh>

        {/* Museum curatorial brass nameplate centered on bottom front rail */}
        <mesh position={[0, -(dims.photoHeight / 2 + dims.frameThickness / 2), dims.boxDepth / 2 + 0.008]}>
          <boxGeometry args={[0.72, 0.095, 0.014]} />
          <meshStandardMaterial color="#b89452" roughness={0.32} metalness={0.82} />
        </mesh>

        {/* High-resolution curved, edge-clamped displaced photograph relief mesh */}
        <mesh
          name="diorama-relief-mesh"
          geometry={reliefGeometry}
          position={[0, 0, dims.photoBaseZ]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            ref={reliefMaterialRef}
            key={`${asset.id}-${settings.showDepthMap ? 'depth' : 'photo'}-${activeMap ? 'map' : 'nomap'}-${depthTexture ? 'disp' : 'nodisp'}`}
            color={activeMap ? '#ffffff' : frameStyle.innerMatColor}
            map={activeMap ?? null}
            displacementMap={depthTexture ?? null}
            displacementScale={depthTexture ? settings.depthIntensity : 0}
            displacementBias={depthTexture ? -settings.depthIntensity * 0.14 : 0}
            roughness={0.78}
            metalness={0.04}
          />
        </mesh>

        {/* Subtle reflective front museum glass pane */}
        {settings.glassReflection > 0.01 && (
          <group name="museum-glass-pane" position={[0, 0, dims.glassZ]}>
            <mesh>
              <planeGeometry args={[dims.photoWidth + 0.01, dims.photoHeight + 0.01]} />
              <meshPhysicalMaterial
                color="#f7f4ec"
                transparent
                opacity={glassOpacity}
                roughness={0.08}
                metalness={0.08}
                reflectivity={0.9}
                clearcoat={1}
                clearcoatRoughness={0.06}
                depthWrite={false}
              />
            </mesh>
            {glassGlintTexture && (
              <mesh position={[0, 0, 0.003]}>
                <planeGeometry args={[dims.photoWidth, dims.photoHeight]} />
                <meshBasicMaterial
                  map={glassGlintTexture}
                  transparent
                  opacity={settings.glassReflection * 0.55}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        )}
      </group>

      {/* Realistic front-of-glass constrained touch/mouse orbit controls */}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.065}
        rotateSpeed={0.62}
        zoomSpeed={0.75}
        minAzimuthAngle={CAMERA_CONSTRAINTS.minAzimuthAngle}
        maxAzimuthAngle={CAMERA_CONSTRAINTS.maxAzimuthAngle}
        minPolarAngle={CAMERA_CONSTRAINTS.minPolarAngle}
        maxPolarAngle={CAMERA_CONSTRAINTS.maxPolarAngle}
        minDistance={CAMERA_CONSTRAINTS.minDistance}
        maxDistance={CAMERA_CONSTRAINTS.maxDistance}
      />
    </>
  );
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<
  { children: ReactNode; fallbackImage: string; title: string },
  SceneErrorBoundaryState
> {
  public state: SceneErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-8 text-center">
          <img
            src={this.props.fallbackImage}
            alt={this.props.title}
            className="max-h-[55vh] rounded border border-[#c9a461]/30 object-contain shadow-2xl"
          />
          <p className="max-w-md text-sm text-[#a69d8e]">
            WebGL 3D rendering is unavailable in this browser context. Displaying flat archival preview.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

export function DioramaScene({
  asset,
  settings,
  gyroEnabled,
  gyroTilt,
  resetSignal,
  exportPoseProgressRef,
  onCanvasReady,
}: DioramaSceneProps) {
  useEffect(() => {
    return () => {
      onCanvasReady?.(null);
    };
  }, [onCanvasReady]);

  return (
    <div
      id="diorama-viewport"
      data-testid="diorama-viewport"
      className="relative h-full w-full select-none touch-none"
    >
      <SceneErrorBoundary fallbackImage={asset.imageUrl} title={asset.title}>
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, 0.05, CAMERA_CONSTRAINTS.defaultDistance], fov: 38, near: 0.1, far: 40 }}
          gl={{
            antialias: true,
            preserveDrawingBuffer: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.06,
          }}
          onCreated={({ gl }) => {
            onCanvasReady?.(gl.domElement);
          }}
        >
          <ShadowboxInterior
            asset={asset}
            settings={settings}
            gyroEnabled={gyroEnabled}
            gyroTilt={gyroTilt}
            resetSignal={resetSignal}
            exportPoseProgressRef={exportPoseProgressRef}
          />
        </Canvas>
      </SceneErrorBoundary>
    </div>
  );
}
