export type FrameStyleId = 'walnut' | 'ebony' | 'brass' | 'ash';

export type InferenceBackend = 'webgpu' | 'wasm' | 'heuristic';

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
}

export interface DepthProgress {
  stage: PipelineStage;
  progress: number;
  message: string;
  backend?: InferenceBackend;
  modelId?: string;
  errorDetail?: string;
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
}

export interface SamplePhoto {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  caption: string;
}

export const DEFAULT_DIORAMA_SETTINGS: DioramaSettings = {
  depthIntensity: 0.58,
  lightingWarmth: 3450,
  glassReflection: 0.36,
  frameStyle: 'walnut',
  backdropCurvature: 0.18,
  showDepthMap: false,
  autoParallax: false,
};
