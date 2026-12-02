import * as ort from 'onnxruntime-web';
import type { ModelInfo } from '../types/crowd';
import { detectOutputFormat } from './detector';

export interface LoadedOrtSession {
  session: ort.InferenceSession;
  inputName: string;
  outputName: string;
  info: ModelInfo;
}

function configureOrtEnvironment(): void {
  ort.env.wasm.wasmPaths = '/ort/';
  const canThread = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
  ort.env.wasm.numThreads = canThread ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
  ort.env.wasm.simd = true;
}

export function checkBrowserInferenceSupport(): { supported: boolean; reason?: string } {
  if (typeof WebAssembly === 'undefined') {
    return {
      supported: false,
      reason: 'WebAssembly is not supported in this browser. CrowdEcho requires WebAssembly (or WebGPU) for client-side inference.',
    };
  }
  return { supported: true };
}

async function hasWebGpuAdapter(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } };
    if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

export async function createValidatedSession(
  modelBytes: ArrayBuffer,
  sourceLabel: string
): Promise<LoadedOrtSession> {
  const support = checkBrowserInferenceSupport();
  if (!support.supported) {
    throw new Error(support.reason);
  }

  configureOrtEnvironment();

  const bytesCopy = new Uint8Array(modelBytes);
  let session: ort.InferenceSession | null = null;
  let activeProvider: 'webgpu' | 'wasm' = 'wasm';

  if (await hasWebGpuAdapter()) {
    try {
      session = await ort.InferenceSession.create(bytesCopy, {
        executionProviders: ['webgpu'],
        graphOptimizationLevel: 'all',
      });
      activeProvider = 'webgpu';
    } catch {
      session = null;
    }
  }

  if (!session) {
    session = await ort.InferenceSession.create(bytesCopy, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });
    activeProvider = 'wasm';
  }

  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  if (!inputName || !outputName) {
    await session.release();
    throw new Error('ONNX model is missing expected input or output tensors.');
  }

  // Run a single 640x640 validation pass to inspect exact runtime output tensor dims
  const dummyInput = new Float32Array(1 * 3 * 640 * 640);
  const tensor = new ort.Tensor('float32', dummyInput, [1, 3, 640, 640]);
  let outputs: ort.InferenceSession.OnnxValueMapType;
  try {
    outputs = await session.run({ [inputName]: tensor });
  } catch (err) {
    await session.release();
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Model warm-up failed for input [1, 3, 640, 640]: ${msg}`);
  } finally {
    tensor.dispose();
  }

  const outTensor = outputs[outputName];
  if (!outTensor) {
    await session.release();
    throw new Error(`Expected output tensor "${outputName}" was not returned by model.`);
  }

  const dims = Array.from(outTensor.dims);
  outTensor.dispose();

  const formatResult = detectOutputFormat(dims);
  if (!formatResult.valid) {
    await session.release();
    throw new Error(
      formatResult.error ??
        `Unsupported model output tensor dimensions [${dims.join(', ')}].`
    );
  }

  return {
    session,
    inputName,
    outputName,
    info: {
      status: 'ready',
      provider: activeProvider,
      sourceLabel,
      outputDims: formatResult.dims,
      outputFormat: formatResult.format,
      errorMessage: null,
    },
  };
}

export async function runSessionInference(
  loaded: LoadedOrtSession,
  inputData: Float32Array
): Promise<{ data: Float32Array; dims: number[]; inferenceMs: number }> {
  const t0 = performance.now();
  const inputTensor = new ort.Tensor('float32', inputData, [1, 3, 640, 640]);
  try {
    const results = await loaded.session.run({ [loaded.inputName]: inputTensor });
    const output = results[loaded.outputName];
    if (!output) {
      throw new Error(`Output tensor "${loaded.outputName}" missing at runtime.`);
    }
    const rawData = output.data as Float32Array;
    const dataCopy = new Float32Array(rawData);
    const dims = Array.from(output.dims);
    output.dispose();
    const inferenceMs = performance.now() - t0;
    return { data: dataCopy, dims, inferenceMs };
  } finally {
    inputTensor.dispose();
  }
}
