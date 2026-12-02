import { X } from 'lucide-react';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-800 bg-[#0e1526] p-6 text-slate-200 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 id="about-modal-title" className="text-xl font-semibold text-white">
              About CrowdEcho &amp; Technical Limitations
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Decision-support crowd intelligence · Local browser processing
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            aria-label="Close About and Limitations dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm leading-relaxed text-slate-300">
          <section>
            <h3 className="text-sm font-semibold text-cyan-300">What CrowdEcho Does</h3>
            <p className="mt-1.5 text-slate-300">
              CrowdEcho runs person detection entirely in your browser using ONNX Runtime Web,
              links detections across sampled frames with a ByteTrack-inspired two-stage IoU
              tracker, computes zone-level occupancy and movement flow from video mediaTime, and
              calculates a transparent heuristic congestion-risk estimate.
            </p>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-amber-300">Important Limitations</h3>
            <ul className="mt-1.5 list-disc space-y-1.5 pl-5 text-slate-300">
              <li>
                Detection accuracy drops in dense crowds due to heavy occlusion and overlapping
                silhouettes.
              </li>
              <li>
                Results depend strongly on camera mounting angle, video resolution, compression
                artifacts, and scene lighting.
              </li>
              <li>
                Temporary track ID switches can occur during occlusion or fast motion, which may
                inflate the &ldquo;Unique track IDs seen so far&rdquo; counter.
              </li>
              <li>
                A single fixed camera view is assumed; cross-camera re-identification is not
                supported.
              </li>
              <li>
                Movement speeds are measured in pixels/second (relative uncalibrated units) unless
                you enter an optional reference-line calibration, which remains approximate due to
                perspective distortion.
              </li>
              <li>
                Zone capacity values are user-defined assumptions, not engineered occupancy codes.
              </li>
              <li>
                The congestion-risk score is an unvalidated heuristic estimate and is{' '}
                <strong className="text-white">not</strong> a probability of an accident or a
                safety guarantee. CrowdEcho must not replace trained safety personnel, physical
                barriers, or certified emergency plans.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-sky-300">Privacy &amp; Data Handling</h3>
            <p className="mt-1.5 text-slate-300">
              No facial recognition or biometric identity tracking is performed. Track IDs are
              anonymous, temporary session integers. Video frames are processed locally in browser
              memory and are never uploaded or persisted to any server.
            </p>
          </section>

          <section className="rounded-lg border border-slate-800 bg-[#080d1a] p-4 text-xs text-slate-400">
            <p className="font-medium text-slate-200">
              Person detection model: YOLOv8 (Ultralytics, AGPL-3.0) exported to ONNX.
            </p>
            <p className="mt-1">
              Ensure your use of YOLOv8 weights complies with the Ultralytics AGPL-3.0 or
              applicable commercial license.
            </p>
          </section>
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-cyan-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
