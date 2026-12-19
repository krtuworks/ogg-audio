export type OggCodecName = 'opus' | 'vorbis';
export const FLAG_CONTINUED: number;
export const FLAG_FIRST: number;
export const FLAG_LAST: number;
export interface PageOptions { flags: number; granule: bigint; serial?: number; sequence: number; packets: Buffer[] }
export interface OggOptions { codec?: OggCodecName; tag?: string; audioBytes?: number; ended?: boolean }
export function oggPage(o: PageOptions): Buffer;
export function validOgg(o?: OggOptions): Buffer;
export function validOggOfSize(size: number, codec?: OggCodecName): Buffer;
export interface OggCase { name: string; holdsAudio: boolean; bytes(): Buffer }
export const CASES: readonly OggCase[];
