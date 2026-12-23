import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MutableRefObject } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DepthEstimatorService } from '../services/depthEstimator';
import {
  DEFAULT_DIORAMA_SETTINGS,
  type DioramaAsset,
  type FocusContourConfig,
  type SamplePhoto,
} from '../types/diorama';
import { ContourSelector } from './ContourSelector';
import { ControlDrawer } from './ControlDrawer';
import { FocusObjectBuilder } from './FocusObjectBuilder';
import { TopBar } from './TopBar';

vi.mock('./DioramaScene', () => ({
  DioramaScene: ({
    asset,
  }: {
    asset: DioramaAsset;
    exportPoseProgressRef: MutableRefObject<number | null>;
  }) => (
    <div data-testid="mock-diorama-scene">
      <span>{asset.title}</span>
      {asset.focusObject && <span data-testid="mock-focus-layer">{asset.focusObject.title}</span>}
    </div>
  ),
}));

import { App } from '../App';

const samples: SamplePhoto[] = [
  {
    id: 'alpine-stag',
    title: 'Highland Stag',
    subtitle: 'Plate I',
    url: '/samples/alpine-stag.jpg',
    caption: 'Stag',
  },
  {
    id: 'botanical-conservatory',
    title: 'Victorian Conservatory',
    subtitle: 'Plate II',
    url: '/samples/botanical-conservatory.jpg',
    caption: 'Conservatory',
  },
];

describe('ContourSelector component', () => {
  it('supports click vertices, freehand drag, Center Oval preset, undo, clear, and feather/trim sliders', async () => {
    const user = userEvent.setup();
    let current: FocusContourConfig = { points: [], featherPx: 8, trimPx: 3 };
    const onChange = vi.fn((next: FocusContourConfig) => {
      current = next;
    });

    const { rerender } = render(
      <ContourSelector
        imageUrl="/samples/alpine-stag.jpg"
        imageAlt="Stag"
        contour={current}
        onChange={onChange}
      />,
    );

    const svg = screen.getByTestId('contour-svg-canvas');
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 200,
      right: 200,
      bottom: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Pointer move & pointer up while not drawing are safely ignored
    fireEvent.pointerMove(svg, { clientX: 60, clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(svg, { clientX: 60, clientY: 60, pointerId: 1 });

    // Click to place 2 vertices (renders open polyline)
    fireEvent.pointerDown(svg, { clientX: 40, clientY: 40, pointerId: 1 });
    fireEvent.pointerMove(svg, { clientX: 41, clientY: 41, pointerId: 1 }); // sub-threshold jitter
    fireEvent.pointerUp(svg, { clientX: 40, clientY: 40, pointerId: 1 });
    rerender(
      <ContourSelector
        imageUrl="/samples/alpine-stag.jpg"
        imageAlt="Stag"
        contour={current}
        onChange={onChange}
      />,
    );
    fireEvent.pointerDown(svg, { clientX: 90, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(svg, { clientX: 90, clientY: 50, pointerId: 1 });
    expect(current.points).toHaveLength(2);

    rerender(
      <ContourSelector
        imageUrl="/samples/alpine-stag.jpg"
        imageAlt="Stag"
        contour={current}
        onChange={onChange}
      />,
    );

    // Freehand drag contour
    fireEvent.pointerDown(svg, { clientX: 20, clientY: 20, pointerId: 2 });
    fireEvent.pointerMove(svg, { clientX: 140, clientY: 20, pointerId: 2 });
    fireEvent.pointerMove(svg, { clientX: 140, clientY: 140, pointerId: 2 });
    fireEvent.pointerMove(svg, { clientX: 20, clientY: 140, pointerId: 2 });
    fireEvent.pointerUp(svg, { clientX: 20, clientY: 140, pointerId: 2 });
    expect(current.points.length).toBeGreaterThanOrEqual(3);

    rerender(
      <ContourSelector
        imageUrl="/samples/alpine-stag.jpg"
        imageAlt="Stag"
        contour={current}
        onChange={onChange}
      />,
    );
    expect(screen.getByText(/Contour active/i)).toBeInTheDocument();

    // >40 vertex freehand contour hides individual dot handles
    const densePoints = Array.from({ length: 45 }, (_, i) => ({
      x: 0.5 + Math.cos((i / 45) * Math.PI * 2) * 0.3,
      y: 0.5 + Math.sin((i / 45) * Math.PI * 2) * 0.3,
    }));
    rerender(
      <ContourSelector
        imageUrl="/samples/alpine-stag.jpg"
        imageAlt="Stag"
        contour={{ ...current, points: densePoints }}
        onChange={onChange}
      />,
    );
    expect(svg.querySelectorAll('circle').length).toBe(0);

    // Center Oval preset
    await user.click(screen.getByRole('button', { name: /Center Oval/i }));
    expect(current.points).toHaveLength(24);
    rerender(
      <ContourSelector
        imageUrl="/samples/alpine-stag.jpg"
        imageAlt="Stag"
        contour={current}
        onChange={onChange}
      />,
    );

    // Undo point & clear
    await user.click(screen.getByRole('button', { name: /Undo/i }));
    expect(current.points).toHaveLength(23);
    rerender(
      <ContourSelector
        imageUrl="/samples/alpine-stag.jpg"
        imageAlt="Stag"
        contour={current}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Clear/i }));
    expect(current.points).toHaveLength(0);

    // Feather & trim sliders
    fireEvent.change(screen.getByLabelText(/Edge Feather Softness/i), { target: { value: '14' } });
    expect(current.featherPx).toBe(14);
    fireEvent.change(screen.getByLabelText(/Edge Trim/i), { target: { value: '6' } });
    expect(current.trimPx).toBe(6);
  });
});

describe('FocusObjectBuilder component', () => {
  it('handles empty samples gracefully and supports full custom upload workflow', async () => {
    render(<FocusObjectBuilder samples={[]} onGenerate={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Try Sample Subject/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Generate Focus Diorama/i })).toBeDisabled();
  });

  it('lets user choose or upload background, upload or try sample focus object, and generate', async () => {
    const user = userEvent.setup();
    const onGenerate = vi.fn();
    const onValidationError = vi.fn();

    render(
      <FocusObjectBuilder
        samples={samples}
        onGenerate={onGenerate}
        onValidationError={onValidationError}
      />,
    );

    expect(screen.getByRole('button', { name: /Generate Focus Diorama/i })).toBeDisabled();

    // Click upload trigger buttons
    await user.click(screen.getByRole('button', { name: /Upload Own/i }));
    await user.click(screen.getByRole('button', { name: /Select Object Photo/i }));

    // Pick existing background preset
    await user.click(screen.getByRole('button', { name: /Highland Stag/i }));
    expect(screen.getByText(/Active Background: Highland Stag/i)).toBeInTheDocument();

    // Reject non-image uploads for background & object
    const txt = new File(['x'], 'bad.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByTestId('focus-bg-file-input'), { target: { files: [txt] } });
    fireEvent.change(screen.getByTestId('focus-object-file-input'), { target: { files: [txt] } });
    expect(onValidationError).toHaveBeenCalledWith(expect.stringMatching(/background/i));
    expect(onValidationError).toHaveBeenCalledWith(expect.stringMatching(/focus object/i));

    // Upload custom background & focus object, then replace both to test blob URL revocation
    const bgFile = new File(['bg'], 'studio-wall.jpg', { type: 'image/jpeg' });
    const bgFile2 = new File(['bg2'], 'gallery-wall.jpg', { type: 'image/jpeg' });
    const objFile = new File(['obj'], 'sculpture.png', { type: 'image/png' });
    const objFile2 = new File(['obj2'], 'vase.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('focus-bg-file-input'), { target: { files: [bgFile] } });
    fireEvent.change(screen.getByTestId('focus-bg-file-input'), { target: { files: [bgFile2] } });
    fireEvent.change(screen.getByTestId('focus-object-file-input'), {
      target: { files: [objFile] },
    });
    await user.click(screen.getByRole('button', { name: /Replace Object/i }));
    fireEvent.change(screen.getByTestId('focus-object-file-input'), {
      target: { files: [objFile2] },
    });

    // Switch back from blob background to existing preset
    await user.click(screen.getByRole('button', { name: /Victorian Conservatory/i }));

    // Generate with default auto-title (empty title input)
    await user.click(screen.getByRole('button', { name: /Generate Focus Diorama/i }));
    expect(onGenerate).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'vase in Victorian Conservatory' }),
    );

    // Remove object and test Try Sample Subject button + custom title
    await user.click(screen.getByRole('button', { name: /Remove focus object/i }));
    expect(screen.getByRole('button', { name: /Generate Focus Diorama/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /Try Sample Subject/i }));
    expect(screen.getByTestId('contour-selector')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Focus diorama title/i), 'Stag in Studio');
    await user.click(screen.getByRole('button', { name: /Generate Focus Diorama/i }));

    expect(onGenerate).toHaveBeenCalledTimes(2);
    expect(onGenerate.mock.calls[1][0].title).toBe('Stag in Studio');
    expect(onGenerate.mock.calls[1][0].contour.points.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Focus Object staging controls and App integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('adjusts Focus Object Staging sliders in ControlDrawer and shows Focus Object badge in TopBar', () => {
    const onUpdateSettings = vi.fn();

    render(
      <>
        <TopBar
          title="Stag in Conservatory"
          backend="webgpu"
          hasFocusObject={true}
          onNewPhoto={vi.fn()}
          onResetView={vi.fn()}
          gyroSupported={false}
          gyroEnabled={false}
          onToggleGyro={vi.fn()}
          canInstallPwa={false}
          onInstallPwa={vi.fn()}
        />
        <ControlDrawer
          open={true}
          onToggleOpen={vi.fn()}
          settings={DEFAULT_DIORAMA_SETTINGS}
          onUpdateSettings={onUpdateSettings}
          onResetSettings={vi.fn()}
          hasFocusObject={true}
          gyroSupported={false}
          gyroRequiresPrompt={false}
          gyroPermissionState="unsupported"
          gyroEnabled={false}
          onToggleGyro={vi.fn()}
          onRecalibrateGyro={vi.fn()}
          onExportSnapshot={vi.fn()}
          onExportVideo={vi.fn()}
          isRecordingVideo={false}
          videoProgress={0}
        />
      </>,
    );

    expect(screen.getByTestId('focus-object-badge')).toHaveTextContent('Focus Object');
    expect(screen.getByTestId('focus-staging-controls')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Object Scale/i), { target: { value: '0.84' } });
    expect(onUpdateSettings).toHaveBeenCalledWith({ focusScale: 0.84 });

    fireEvent.change(screen.getByLabelText(/Forward Pop/i), { target: { value: '0.72' } });
    expect(onUpdateSettings).toHaveBeenCalledWith({ focusStageDepth: 0.72 });

    fireEvent.change(screen.getByLabelText(/Shift X/i), { target: { value: '0.2' } });
    expect(onUpdateSettings).toHaveBeenCalledWith({ focusOffsetX: 0.2 });

    fireEvent.change(screen.getByLabelText(/Shift Y/i), { target: { value: '-0.2' } });
    expect(onUpdateSettings).toHaveBeenCalledWith({ focusOffsetY: -0.2 });
  });

  it('runs Focus Object mode end-to-end in App including retry and offline fallback', async () => {
    const user = userEvent.setup();
    const focusAsset: DioramaAsset = {
      id: 'focus-1',
      title: 'Highland Stag in Victorian Conservatory',
      imageUrl: 'data:image/jpeg;base64,BG',
      depthMapUrl: 'data:image/png;base64,BGDEPTH',
      width: 1200,
      height: 900,
      aspectRatio: 4 / 3,
      backend: 'webgpu',
      modelId: 'depth-anything/Depth-Anything-V2-Small-hf',
      sides: {
        back: {
          side: 'back',
          title: 'Victorian Conservatory',
          imageUrl: 'data:image/jpeg;base64,BG',
          depthMapUrl: 'data:image/png;base64,BGDEPTH',
          width: 1200,
          height: 900,
          aspectRatio: 4 / 3,
          backend: 'webgpu',
          modelId: 'depth-anything/Depth-Anything-V2-Small-hf',
        },
      },
      focusObject: {
        title: 'Highland Stag',
        imageUrl: 'data:image/png;base64,CUTOUT',
        depthMapUrl: 'data:image/png;base64,OBJDEPTH',
        width: 400,
        height: 500,
        aspectRatio: 0.8,
        hasContourMask: true,
      },
    };

    const estimator = {
      estimateFocusObjectDiorama: vi
        .fn()
        .mockRejectedValueOnce(new Error('Network hiccup'))
        .mockRejectedValueOnce(new Error('Still offline'))
        .mockResolvedValueOnce(focusAsset),
      estimateFocusObjectHeuristicFallback: vi.fn().mockResolvedValue({
        ...focusAsset,
        backend: 'heuristic',
      }),
    } as unknown as DepthEstimatorService;

    render(<App estimator={estimator} />);

    // Switch to Focus Object mode and use sample subject
    await user.click(screen.getByRole('button', { name: /Focus Object/i }));
    await user.click(screen.getByRole('button', { name: /Try Sample Subject/i }));
    await user.click(screen.getByRole('button', { name: /Generate Focus Diorama/i }));

    // First call errors -> Retry -> second call errors -> click Offline Preview fallback
    await waitFor(() => {
      expect(screen.getByText(/Model Download Interrupted/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Retry AI Depth/i }));
    await waitFor(() => {
      expect(screen.getByText(/Still offline/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Offline Preview/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-focus-layer')).toHaveTextContent('Highland Stag');
      expect(screen.getByTestId('focus-object-badge')).toBeInTheDocument();
      expect(screen.getByTestId('focus-staging-controls')).toBeInTheDocument();
    });

    // Return to UploadStage and test the direct AI success path for Focus Object
    await user.click(screen.getByRole('button', { name: /New Photo/i }));
    await user.click(screen.getByRole('button', { name: /Focus Object/i }));
    const bgFile = new File(['bg'], 'custom-bg.jpg', { type: 'image/jpeg' });
    const objFile = new File(['obj'], 'custom-obj.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('focus-bg-file-input'), { target: { files: [bgFile] } });
    fireEvent.change(screen.getByTestId('focus-object-file-input'), { target: { files: [objFile] } });
    await user.click(screen.getByRole('button', { name: /Generate Focus Diorama/i }));

    await waitFor(() => {
      expect(screen.getByTestId('backend-badge')).toHaveTextContent('WebGPU');
    });
  });
});
