export type FrameStyleId = 'walnut' | 'ebony' | 'brass' | 'ash';

export type InferenceBackend = 'webgpu' | 'wasm' | 'heuristic';

export type DioramaSide = 'back' | 'left' | 'right' | 'floor' | 'ceiling';

export const DIORAMA_SIDES: readonly DioramaSide[] = ['back', 'left', 'right', 'floor', 'ceiling'];

export interface SideMetadata {
  id: DioramaSide;
  label: string;
  shortLabel: string;
  description: string;
}

export const SIDE_METADATA: Record<DioramaSide, SideMetadata> = {
  back: {
    id: 'back',
    label: 'Back Backdrop',
    shortLabel: 'Back',
    description: 'Primary rear panorama wall',
  },
  left: {
    id: 'left',
    label: 'Left Wall',
    shortLabel: 'Left',
    description: 'Left interior perspective wall',
  },
  right: {
    id: 'right',
    label: 'Right Wall',
    shortLabel: 'Right',
    description: 'Right interior perspective wall',
  },
  floor: {
    id: 'floor',
    label: 'Floor Ground',
    shortLabel: 'Floor',
    description: 'Lower foreground terrain base',
  },
  ceiling: {
    id: 'ceiling',
    label: 'Ceiling Canopy',
    shortLabel: 'Ceiling',
    description: 'Upper sky or architectural roof',
  },
};

export interface ContourPoint {
  x: number;
  y: number;
}

export interface FocusContourConfig {
  points: ContourPoint[];
  featherPx: number;
  trimPx: number;
}

export interface FocusObjectJobInput {
  backgroundSource: File | string;
  backgroundTitle: string;
  backgroundPreviewUrl?: string;
  objectSource: File | string;
  objectTitle: string;
  objectPreviewUrl?: string;
  contour: FocusContourConfig;
  title: string;
}

export interface DioramaFocusObjectAsset {
  title: string;
  imageUrl: string;
  depthMapUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
  hasContourMask: boolean;
}

export interface SideImageInput {
  side: DioramaSide;
  source: File | string;
  title: string;
  previewUrl?: string;
}

export interface DioramaSideAsset {
  side: DioramaSide;
  title: string;
  imageUrl: string;
  depthMapUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
  backend: InferenceBackend;
  modelId: string;
}

export type PipelineStage =
  | 'idle'
  | 'loading-model'
  | 'inferring'
  | 'processing'
  | 'ready'
  | 'error';

export interface FrameStyleConfig {
  id: FrameStyleId;
  name: string;
  subtitle: string;
  swatchHex: string;
  outerColor: string;
  grainColor: string;
  innerMatColor: string;
  bevelAccentColor: string;
  roughness: number;
  metalness: number;
  grainPattern: 'wood' | 'brushed-metal';
}

export interface DioramaSettings {
  depthIntensity: number;
  lightingWarmth: number;
  glassReflection: number;
  frameStyle: FrameStyleId;
  backdropCurvature: number;
  showDepthMap: boolean;
  autoParallax: boolean;
  focusScale: number;
  focusOffsetX: number;
  focusOffsetY: number;
  focusStageDepth: number;
}

export interface DepthProgress {
  stage: PipelineStage;
  progress: number;
  message: string;
  backend?: InferenceBackend;
  modelId?: string;
  errorDetail?: string;
  currentSide?: DioramaSide;
  completedSides?: number;
  totalSides?: number;
}

export interface DioramaAsset {
  id: string;
  title: string;
  imageUrl: string;
  depthMapUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
  backend: InferenceBackend;
  modelId: string;
  sides: Partial<Record<DioramaSide, DioramaSideAsset>>;
  focusObject?: DioramaFocusObjectAsset;
}

export interface SamplePhoto {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  caption: string;
}

export interface MultiSideSamplePreset {
  id: string;
  title: string;
  subtitle: string;
  caption: string;
  sides: Array<{ side: DioramaSide; url: string; title: string }>;
}

export const DEFAULT_DIORAMA_SETTINGS: DioramaSettings = {
  depthIntensity: 0.58,
  lightingWarmth: 3450,
  glassReflection: 0.36,
  frameStyle: 'walnut',
  backdropCurvature: 0.18,
  showDepthMap: false,
  autoParallax: false,
  focusScale: 0.68,
  focusOffsetX: 0,
  focusOffsetY: -0.08,
  focusStageDepth: 0.5,
};
