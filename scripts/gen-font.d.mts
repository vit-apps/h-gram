export interface GlyphDef { lines: string[]; y0: number }
export const ROWS: number;
export const GLYPHS: Record<string, GlyphDef>;
export const REQUIRED_CHARS: string[];
export const CONFUSABLE_PAIRS: Array<[string, string]>;
export function bitmap(ch: string): { width: number; rows: boolean[][] } | null;
export function buildOtf(): Buffer;
export function otfToWoff2(otf: Buffer): Buffer;
