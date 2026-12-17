type Decode = (target: Uint8Array, count: number, size: number, source: Uint8Array, filter?: string) => void;
export const MeshoptDecoder: {
  supported: boolean;
  ready: Promise<void>;
  decodeVertexBuffer: Decode;
  decodeIndexBuffer: (target: Uint8Array, count: number, size: number, source: Uint8Array) => void;
  decodeIndexSequence: (target: Uint8Array, count: number, size: number, source: Uint8Array) => void;
  decodeGltfBuffer: (target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string) => void;
};
