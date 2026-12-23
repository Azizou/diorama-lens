# DioramaLens

**DioramaLens** is an installable Progressive Web App (PWA) that converts any 2D photograph into an interactive 3D museum shadowbox diorama directly in your browser.

Live Demo: **https://azizou.github.io/diorama-lens/**

## Features

- **Single-Photo & Multi-Side Diorama Builder**: Upload one photograph for instant relief, or upload up to **5 photographs for different interior sides** (**Back Backdrop**, **Left Wall**, **Right Wall**, **Floor Ground**, **Ceiling Canopy**), assign or swap which side each image belongs to, and generate a deep multi-walled 3D museum diorama.
- **Focus Object & Contour Cutout Mode**: Pair any existing or custom background backdrop with a separate foreground focus object photograph, trace a click/freehand contour (or Center Oval preset) with adjustable **Edge Feather** and **Edge Trim** halo removal to eliminate background artifacts, and stage the 3D specimen's scale, forward pop (Z), and X/Y offset inside the shadowbox.
- **In-Browser Monocular Depth Estimation**: Runs `depth-anything/Depth-Anything-V2-Small-hf` (with automatic ONNX mirror fallback) via `@huggingface/transformers`, preferring **WebGPU** with automatic **WASM** fallback and a live model download & per-side inference progress indicator.
- **3D Museum Shadowbox Scene**: Constructed with Three.js (`@react-three/fiber` & `@react-three/drei`) featuring:
  - Mitered wooden/brass outer display frames with procedural wood-grain and brushed-metal textures
  - Matte recessed interior cabinet walls and museum nameplate
  - Subtle reflective glass front pane with adjustable reflection opacity
  - Warm directional overhead museum spotlighting (2700K–6000K color temperature)
  - High-resolution displaced photo relief mesh with smooth edge-clamping and concave cyclorama backdrop curvature
- **Interactive Camera & Mobile Gyroscope Parallax**:
  - Constrained touch/mouse orbit controls in front of the display glass
  - `DeviceOrientationEvent` gyroscope parallax with iOS permission prompt support and neutral-angle calibration
- **Curatorial Controls & Archival Export**:
  - Collapsible drawer to tune depth relief intensity, spotlight warmth, glass reflection opacity, cyclorama curvature, and display case frame style (*Dark Walnut*, *Ebonized Oak*, *Museum Brass*, *Gallery Ash*)
  - Depth map inspection toggle, Auto-Orbit showcase mode, high-resolution PNG snapshot export, and seamless looping parallax video capture
- **Offline-Ready Installable PWA**:
  - Configured with `vite-plugin-pwa`, valid `manifest.json`, adaptive Android & Apple touch icons, and Workbox `CacheFirst` caching for Hugging Face ML model weights and ONNX WASM runtimes.

## Development

```bash
npm install
npm run dev
```

## Testing & Coverage

```bash
npm run test:coverage
npm run lint
npm run build
```

Vitest enforces a minimum **85%** threshold across statements, branches, functions, and lines.
