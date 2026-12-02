# CrowdEcho – Predictive Crowd Intelligence

> *"Don't just count the crowd. Understand where it moves next."*

CrowdEcho is a browser-based predictive crowd analytics single-page application. It processes uploaded or pre-recorded video entirely on the user's device using ONNX Runtime Web (`WebGPU` with automatic `WASM` fallback), links person detections across frames with a **ByteTrack-inspired two-stage IoU tracker**, computes zone-wise occupancy and movement flow vectors from video `mediaTime`, and estimates short-term heuristic congestion risk per zone.

CrowdEcho is a **decision-support tool, not a safety guarantee**.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons
- **In-Browser Inference:** `onnxruntime-web` (`webgpu` -> `wasm` fallback)
- **Tracking & Analytics:** Pure TypeScript ByteTrack-inspired two-stage IoU tracker (Hungarian assignment + linear constant-velocity prediction), Gaussian heatmap accumulator, sliding-window flow analytics, and transparent heuristic congestion-risk engine
- **Optional Briefing Proxy:** Express (`server.ts`) with `@google/genai` (`gemini-4-hydrogen`) for optional aggregate-only event summaries

---

## 1. Exporting the YOLOv8n ONNX Model

CrowdEcho requires a YOLOv8 person-detection model exported to ONNX with `[1, 3, 640, 640]` float32 RGB input (`0–1`).

Using the Ultralytics CLI:

```bash
pip install ultralytics
yolo export model=yolov8n.pt format=onnx imgsz=640 opset=12
```

Place the exported file at:

```text
public/models/yolov8n.onnx
```

If `public/models/yolov8n.onnx` is not bundled, CrowdEcho displays a **"Person-detection model not found"** card on startup where you can load any `.onnx` file directly from disk.

### Supported ONNX Output Tensor Shapes

At runtime, CrowdEcho inspects the output tensor dimensions and supports:
- `[1, 84, N]` (standard YOLOv8/YOLO11 export: 4 box coords + 80 COCO class scores; transposed + class-aware NMS in browser)
- `[1, N, 84]` (pre-transposed layout)
- `[1, N, 6]` (e.g. `[1, 300, 6]` end-to-end NMS-included export: `[x1, y1, x2, y2, score, classId]`)

Only COCO class `0` (`person`) is retained. Any unsupported output shape triggers a visible error displaying the received dimensions and disables analysis.

---

## 2. Optional Sample Video

To enable the **"Load sample video"** button without uploading a file, place a rights-cleared MP4 clip at:

```text
public/demo/sample.mp4
```

If absent, clicking **"Load sample video"** displays `"No sample video bundled. Please upload one."`

---

## 3. Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

To build for production:

```bash
npm run build
npm run start
```

---

## 4. Optional Gemini Event Summary & API Key Security

CrowdEcho optionally supports a **"Generate AI event summary"** button in **Reports**, which sends **only** aggregated zone metrics and the alert log (never video frames, images, or per-person trajectories) to the Gemini API.

- Configure `GEMINI_API_KEY` as a server environment variable (never in client code).
- If `GEMINI_API_KEY` is not set, the button is automatically hidden and CrowdEcho uses its deterministic code-generated summary.
- **Security Warning:** Never place a Gemini API key in client-side `VITE_*` variables for public deployments, as it will be exposed in the browser bundle. CrowdEcho routes optional summary requests through the server-side proxy (`POST /api/summary` in `server.ts`), which is the recommended production pattern.

---

## 5. Deploying to Google Cloud Run (Static Nginx Container)

The included `Dockerfile` builds the Vite bundle and serves `dist/` via Nginx on port `8080` with SPA fallback and MIME types for `.onnx`, `.wasm`, and `.mjs`.

```bash
# Build container image
docker build -t crowdecho .

# Run locally on port 8080
docker run -p 8080:8080 crowdecho
```

Deploy directly to Cloud Run:

```bash
gcloud run deploy crowdecho \
  --source . \
  --platform managed \
  --port 8080 \
  --allow-unauthenticated
```

*(Note: When deployed as the static Nginx container, the optional server-side `/api/summary` route is not active, so the app runs 100% client-side with the deterministic summary and JSON/CSV exports.)*

---

## 6. Limitations & Privacy

- **Heuristic Risk:** The congestion-risk score (`0–100`) and bands (`Low`, `Moderate`, `High`) are transparent heuristics based on user-configured weights and capacity assumptions. They are **not** scientifically validated safety thresholds and **not** a probability of an accident.
- **Detection & Tracking Limits:** Accuracy degrades in dense crowds due to occlusion and depends on camera angle, resolution, and lighting. ID switches can inflate the `"Unique track IDs seen so far"` counter.
- **Uncalibrated Units:** Speeds are measured in pixels/second (relative uncalibrated units) unless an approximate reference-line calibration is supplied.
- **Privacy:** No facial recognition, no biometric identity tracking, temporary integer track IDs only, and zero video frames leave the browser.

---

## 7. Licence Notes

- **Person detection model:** YOLOv8 (Ultralytics, **AGPL-3.0**) exported to ONNX. Please review Ultralytics licensing terms before commercial redistribution of YOLOv8 weights.
