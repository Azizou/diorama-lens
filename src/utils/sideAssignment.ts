import { DIORAMA_SIDES, type DioramaSide, SIDE_METADATA } from '../types/diorama';

export interface StagedSideEntry {
  side: DioramaSide;
  file: File;
  title: string;
  previewUrl: string;
}

export function assignFilesToSides(
  existing: Partial<Record<DioramaSide, StagedSideEntry>>,
  files: File[],
  preferredSide?: DioramaSide,
): Partial<Record<DioramaSide, StagedSideEntry>> {
  const next: Partial<Record<DioramaSide, StagedSideEntry>> = { ...existing };

  const assignSingle = (targetSide: DioramaSide, file: File) => {
    const previous = next[targetSide];
    if (previous) {
      URL.revokeObjectURL(previous.previewUrl);
    }
    const cleanTitle = file.name.replace(/\.[^.]+$/, '') || SIDE_METADATA[targetSide].label;
    next[targetSide] = {
      side: targetSide,
      file,
      title: cleanTitle,
      previewUrl: URL.createObjectURL(file),
    };
  };

  let remainingFiles = [...files];
  if (preferredSide && remainingFiles.length > 0) {
    assignSingle(preferredSide, remainingFiles[0]);
    remainingFiles = remainingFiles.slice(1);
  }

  for (const file of remainingFiles) {
    const emptySide = DIORAMA_SIDES.find((side) => !next[side]);
    if (!emptySide) {
      break;
    }
    assignSingle(emptySide, file);
  }

  return next;
}

export function reassignEntrySide(
  existing: Partial<Record<DioramaSide, StagedSideEntry>>,
  fromSide: DioramaSide,
  toSide: DioramaSide,
): Partial<Record<DioramaSide, StagedSideEntry>> {
  if (fromSide === toSide || !existing[fromSide]) {
    return existing;
  }

  const next: Partial<Record<DioramaSide, StagedSideEntry>> = { ...existing };
  const moving = { ...next[fromSide]!, side: toSide };
  const displaced = next[toSide];

  next[toSide] = moving;
  if (displaced) {
    next[fromSide] = { ...displaced, side: fromSide };
  } else {
    delete next[fromSide];
  }

  return next;
}
