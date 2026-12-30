/* tslint:disable */
/* eslint-disable */

export class SpectralStone {
    free(): void;
    [Symbol.dispose](): void;
    measure(yaw: number, pitch: number): string;
    constructor(geometry: Float32Array | number[], settings: string, camera: Float32Array | number[], side: number);
    /**
     * Each worker owns disjoint scanlines. The sample index is absolute, so splitting work
     * into batches or using a different number of workers does not change the picture.
     */
    render(start: number, rows: number, sample: number, batch: number): Uint8Array;
}

export function catalog(): string;

export function decode_file(kind: string, bytes: Uint8Array | number[]): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_spectralstone_free: (a: number, b: number) => void;
    readonly catalog: () => [number, number];
    readonly decode_file: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly spectralstone_measure: (a: number, b: number, c: number) => [number, number, number, number];
    readonly spectralstone_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
    readonly spectralstone_render: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
