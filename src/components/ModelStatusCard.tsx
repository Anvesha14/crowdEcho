import { useState } from 'react';
import { AlertTriangle, Check, Copy, FileUp, Loader2, ShieldAlert } from 'lucide-react';
import type { ModelInfo } from '../types/crowd';

interface ModelStatusCardProps {
  modelInfo: ModelInfo;
  onSelectModelFile: (file: File) => void;
}

const EXPORT_CMD = 'yolo export model=yolov8n.pt format=onnx imgsz=640 opset=12';

export function ModelStatusCard({ modelInfo, onSelectModelFile }: ModelStatusCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(EXPORT_CMD);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (modelInfo.status === 'loading') {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#0e1526] p-5">
        <div className="flex items-center gap-3 text-sm text-slate-200">
          <Loader2 className="h-5 w-5 animate-spin text-cyan-400 shrink-0" />
          <div>
            <p className="font-medium text-white">Loading ONNX person-detection model...</p>
            <p className="mt-0.5 text-xs text-slate-400">
              Initializing WebGPU / WASM runtime and verifying output tensor format.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (modelInfo.status === 'ready') {
    return null;
  }

  const isError = modelInfo.status === 'error';

  return (
    <div className="rounded-xl border border-amber-500/40 bg-[#121a2d] p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            {isError ? (
              <ShieldAlert className="h-5 w-5 text-orange-400 shrink-0" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
            )}
            <h3 className="text-base font-semibold text-white">
              {isError
                ? 'Model load or output-format error'
                : 'Person-detection model not found'}
            </h3>
          </div>

          {isError && modelInfo.errorMessage ? (
            <p className="rounded-lg border border-orange-500/30 bg-orange-950/30 px-3 py-2 font-mono text-xs text-orange-200">
              {modelInfo.errorMessage}
            </p>
          ) : (
            <p className="text-sm text-slate-300">
              No model was found at <code className="font-mono text-cyan-300">/models/yolov8n.onnx</code>.
              Analysis is disabled until a valid YOLOv8 ONNX model is loaded. No simulated or
              placeholder detections will be shown in Live Analysis.
            </p>
          )}

          <div className="pt-1">
            <p className="text-xs font-medium text-slate-400">
              Export YOLOv8n locally and place it in <code className="font-mono text-slate-300">public/models/yolov8n.onnx</code>, or load it directly from disk:
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="rounded-lg border border-slate-800 bg-[#080d1a] px-3 py-1.5 font-mono text-xs text-cyan-200">
                {EXPORT_CMD}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-cyan-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy command'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="shrink-0">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-cyan-500 focus-within:ring-2 focus-within:ring-cyan-400 whitespace-nowrap">
            <FileUp className="h-4 w-4" />
            <span>Load .onnx from disk</span>
            <input
              type="file"
              accept=".onnx"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onSelectModelFile(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
