/** Unrotated crop-relative points, top-left origin, positive y down. */
export type Point = readonly [number, number];
export type Box = readonly [number, number, number, number];
export type Matrix = readonly [number, number, number, number, number, number];
export interface Glyph {
  origin: Point;
  matrix: Matrix;
  text: string | null;
  bbox?: Box;
  bboxKind?: "canvas-ink-metrics" | "outline-control-hull" | "layout";
  nextOriginDelta?: Point;
  outline?: string;
  outlineMatrix?: Matrix;
  gid?: number;
  /** Font-unit advance, separate from placement/spacing deltas. */
  intrinsicAdvance?: number | null;
  writingMode?: number;
}
export interface TextRun {
  seqno: number;
  font: string;
  size: number;
  textMatrix: Matrix | null;
  glyphs: readonly Glyph[];
  textState?: {
    charSpacing: number;
    wordSpacing: number;
    horizontalScale: number;
    rise: number;
    fontDirection: number;
    fontMatrix: Matrix;
  };
  fixed_pitch?: { advance: number; samples: number };
  decoded_text?: string;
}
export type Command =
  | readonly ["M" | "L", number, number]
  | readonly ["C", number, number, number, number, number, number]
  | readonly ["Q", number, number, number, number]
  | readonly ["Z"];
export interface VectorPath {
  seqno: number;
  paint: string;
  matrix: Matrix;
  segments: readonly Command[];
  bbox: Box | null;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  dash: readonly number[];
  dashOffset: number;
  stroke: string | null;
  fill: string | null;
  strokeAlpha: number;
  fillAlpha: number;
}
export interface PageEvidence {
  number: number;
  width: number;
  height: number;
  rotation: number;
  textRuns: readonly TextRun[];
  paths: readonly VectorPath[];
  images: readonly { width: number; height: number; matrix: Matrix }[];
  missing: readonly string[];
}
export interface EvidenceProvider<Page extends PageEvidence = PageEvidence> {
  pageCount: number;
  readPage(number: number): Promise<Page>;
  release?(number: number): void;
  capturePage?(
    number: number,
    box: Box,
    options?: {
      excludedPaints?: readonly number[];
      /** Origins of glyphs extracted as text; they are left out of the artwork. */
      excludedGlyphs?: readonly (readonly [number, number])[];
    },
  ):
    | { media_type: string; bytes: Uint8Array; box: Box; unmatchedText?: number }
    | Promise<{ media_type: string; bytes: Uint8Array; box: Box; unmatchedText?: number }>;
  /** A grey picture of a page region, `scale` pixels a point; box is the region drawn. */
  renderRegion?(
    number: number,
    box: Box,
    scale: number,
  ): { width: number; height: number; data: Uint8Array; box: Box };
  close(): void | Promise<void>;
}
