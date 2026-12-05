import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  FileUp,
  Flag,
  KeyRound,
  Lock,
  Mail,
  Phone,
  QrCode,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TranslationKeys } from '../i18n/translations';
import {
  conductorScanBookingInFirestore,
  ConductorScanTransactionResult,
} from '../lib/firebase';
import { verifyOwnerCredentials } from '../utils/bookingLogic';
import {
  dispatchRideStatusEmailNotification,
  EmailDispatchResult,
} from '../utils/notificationService';
import { parseQrTicketCode } from '../utils/qrRideLogic';

interface ConductorScannerViewProps {
  t: TranslationKeys;
  isAuthorized: boolean;
  onAuthChange: (authed: boolean) => void;
  embedded?: boolean;
}

interface ScanHistoryEntry {
  id: string;
  scannedAt: string;
  pnr: string;
  passengerSummary: string;
  busNumber: string;
  seats: string;
  valid: boolean;
  headline: string;
  action?: 'board' | 'complete';
}

export function ConductorScannerView({
  t,
  isAuthorized,
  onAuthChange,
  embedded = false,
}: ConductorScannerViewProps) {
  // Staff / Owner Login Gate (shares session with Owner Portal)
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifyingAuth, setVerifyingAuth] = useState(false);

  // Camera & Scanner state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number } | null>(null);
  const processingRef = useRef<boolean>(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [processingScan, setProcessingScan] = useState(false);
  const [scanResult, setScanResult] = useState<{
    rawCode: string;
    txResult: ConductorScanTransactionResult | null;
    emailResult?: EmailDispatchResult | null;
    errorMessage?: string;
  } | null>(null);
  const [history, setHistory] = useState<ScanHistoryEntry[]>([]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleProcessQrText = useCallback(async (rawText: string) => {
    if (processingRef.current) return;
    const parsed = parseQrTicketCode(rawText);
    if (!parsed) {
      setScanResult({
        rawCode: rawText,
        txResult: null,
        errorMessage:
          'Ticket Not Valid — Could not read a valid Sagarika Express PNR (SGK-XXXXXX) from this QR code.',
      });
      return;
    }

    processingRef.current = true;
    setProcessingScan(true);
    try {
      const txResult = await conductorScanBookingInFirestore(parsed.pnr);
      let emailResult: EmailDispatchResult | null = null;
      if (txResult.found && txResult.booking && txResult.outcome?.valid) {
        const rideEvent = txResult.outcome.action === 'board' ? 'boarded' : 'completed';
        emailResult = await dispatchRideStatusEmailNotification(txResult.booking, rideEvent);
      }
      setScanResult({ rawCode: rawText, txResult, emailResult });

      const entry: ScanHistoryEntry = {
        id: `${parsed.pnr}-${Date.now()}`,
        scannedAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        pnr: parsed.pnr,
        passengerSummary: txResult.booking
          ? txResult.booking.passengers.map((p) => p.name).join(', ')
          : 'Unknown',
        busNumber: txResult.booking?.registrationNumber ?? '—',
        seats: txResult.booking?.seats.join(', ') ?? '—',
        valid: Boolean(txResult.found && txResult.outcome?.valid),
        headline: !txResult.found
          ? 'Ticket Not Valid — PNR Not Found'
          : txResult.outcome?.headline ?? 'Scan Recorded',
        action:
          txResult.outcome && txResult.outcome.valid
            ? txResult.outcome.action
            : undefined,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 12));
    } catch {
      setScanResult({
        rawCode: rawText,
        txResult: null,
        errorMessage:
          'Could not verify ticket against cloud database. Check connection and scan again.',
      });
    } finally {
      processingRef.current = false;
      setProcessingScan(false);
    }
  }, []);

  // Attach live camera stream reliably once the <video> element mounts
  useEffect(() => {
    if (!cameraActive || !streamRef.current) return;

    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    video.srcObject = streamRef.current;
    video.setAttribute('playsinline', 'true');
    video.muted = true;

    const startDecodeLoop = () => {
      let lastTick = 0;
      const tick = (now: number) => {
        if (cancelled || !streamRef.current || !videoRef.current || !canvasRef.current) return;
        const v = videoRef.current;
        if (
          now - lastTick >= 180 &&
          v.readyState >= v.HAVE_CURRENT_DATA &&
          v.videoWidth > 0 &&
          v.videoHeight > 0 &&
          !processingRef.current
        ) {
          lastTick = now;
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (decoded?.data) {
              const prev = lastScannedRef.current;
              const nowMs = Date.now();
              // 3.5-second debounce so holding phone steadily on QR never double-scans boarding + drop-off at once
              if (!prev || prev.code !== decoded.data || nowMs - prev.at > 3500) {
                lastScannedRef.current = { code: decoded.data, at: nowMs };
                void handleProcessQrText(decoded.data);
              }
            }
          }
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    };

    video
      .play()
      .then(() => {
        if (!cancelled) startDecodeLoop();
      })
      .catch(() => {
        if (!cancelled) startDecodeLoop();
      });

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraActive, handleProcessQrText]);

  const startCameraScanner = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Live camera stream is unavailable in this browser. Tap "Camera Photo / PNG" below to capture a QR photo or enter the PNR manually.'
      );
      return;
    }

    setCameraStarting(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        // Fallback to any available device camera (e.g. front camera or webcam)
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError(
          'Camera permission was denied. Please allow Camera access in your phone browser settings and tap "Start Phone Camera" again.'
        );
      } else {
        setCameraError(
          'Could not open live phone camera. You can still tap "Camera Photo / PNG" to snap the ticket QR or enter the PNR below.'
        );
      }
      stopCamera();
    } finally {
      setCameraStarting(false);
    }
  };

  /**
   * Decodes a QR payload from any uploaded ticket image (full downloaded Sagarika PNG,
   * phone screenshot, or cropped QR photo) using multi-pass BarcodeDetector + jsQR crops.
   */
  const decodeQrFromImageElement = useCallback(
    async (img: HTMLImageElement): Promise<string | null> => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w <= 0 || h <= 0) return null;

      // Pass 1: Native BarcodeDetector API when supported by the browser
      const win = window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
        };
      };
      if (typeof win.BarcodeDetector === 'function') {
        try {
          const detector = new win.BarcodeDetector({ formats: ['qr_code'] });
          const results = await detector.detect(img);
          const match = results.find((r) => typeof r.rawValue === 'string' && r.rawValue.trim());
          if (match?.rawValue) return match.rawValue.trim();
        } catch {
          // Fall through to canvas jsQR passes
        }
      }

      const tryCanvasRegion = (
        sx: number,
        sy: number,
        sw: number,
        sh: number,
        maxDim: number
      ): string | null => {
        if (sw < 20 || sh < 20) return null;
        const scale = Math.min(1, maxDim / Math.max(sw, sh));
        const dw = Math.max(20, Math.round(sw * scale));
        const dh = Math.max(20, Math.round(sh * scale));
        const canvas = document.createElement('canvas');
        canvas.width = dw;
        canvas.height = dh;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, dw, dh);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
        const imageData = ctx.getImageData(0, 0, dw, dh);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        return decoded?.data?.trim() || null;
      };

      // Pass 2: Full image at crisp native/scaled resolution
      const fullPass = tryCanvasRegion(0, 0, w, h, 1400);
      if (fullPass) return fullPass;

      // Pass 3: Targeted regions (downloaded Sagarika PNG has QR in top-right half;
      // mobile screenshots may place QR in right half, center, or bottom half)
      const regions: Array<[number, number, number, number]> = [
        [Math.floor(w * 0.52), Math.floor(h * 0.08), Math.ceil(w * 0.48), Math.ceil(h * 0.48)], // Top-right ticket QR zone
        [Math.floor(w * 0.5), 0, Math.ceil(w * 0.5), Math.ceil(h * 0.6)], // Right upper half
        [0, 0, Math.ceil(w * 0.55), Math.ceil(h * 0.55)], // Top-left
        [Math.floor(w * 0.15), Math.floor(h * 0.15), Math.ceil(w * 0.7), Math.ceil(h * 0.7)], // Center
        [0, Math.floor(h * 0.45), w, Math.ceil(h * 0.55)], // Bottom half
      ];

      for (const [rx, ry, rw, rh] of regions) {
        const found = tryCanvasRegion(rx, ry, rw, rh, 1000);
        if (found) return found;
      }

      // Pass 4: Smaller downscale fallback (helps noisy phone photos)
      return tryCanvasRegion(0, 0, w, h, 720);
    },
    []
  );

  const processUploadedTicketFile = useCallback(
    (file: File) => {
      setCameraError(null);
      setUploadingFile(true);

      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = async () => {
        try {
          const decodedText = await decodeQrFromImageElement(img);
          if (!decodedText) {
            setScanResult({
              rawCode: file.name,
              txResult: null,
              errorMessage:
                'No valid QR code found in the uploaded file. Please upload a Sagarika Express QR ticket PNG or clear QR photo.',
            });
            return;
          }
          await handleProcessQrText(decodedText);
        } finally {
          URL.revokeObjectURL(objectUrl);
          setUploadingFile(false);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        setUploadingFile(false);
        setCameraError('Unable to open that ticket image file. Please select a PNG or JPG ticket.');
      };
      img.src = objectUrl;
    },
    [decodeQrFromImageElement, handleProcessQrText]
  );

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    processUploadedTicketFile(file);
  };

  const handleDropTicketFile = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processUploadedTicketFile(file);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    void handleProcessQrText(manualInput);
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setVerifyingAuth(true);
    try {
      const ok = await verifyOwnerCredentials(phoneInput, passwordInput);
      if (!ok) {
        setAuthError(t.ownerAccessDenied);
        return;
      }
      setPasswordInput('');
      onAuthChange(true);
    } finally {
      setVerifyingAuth(false);
    }
  };

  if (!isAuthorized) {
    return (
      <section
        id="conductor-scanner"
        className="max-w-lg mx-auto px-4 sm:px-6 py-14"
      >
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
              <Lock className="w-4 h-4" />
              <span>Authorized Conductor &amp; Owner Scanner</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {t.conductorLoginTitle}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {t.conductorLoginSubtitle}
            </p>
          </div>

          <form onSubmit={handleStaffLogin} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="conductor-phone-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t.ownerPhoneLabel}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="conductor-phone-input"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="10-digit operator phone"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10));
                    if (authError) setAuthError(null);
                  }}
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="conductor-password-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t.ownerPasswordLabel}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="conductor-password-input"
                  type="password"
                  placeholder="Enter operator password"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:border-blue-700 outline-none"
                />
              </div>
            </div>

            {authError && (
              <p
                role="alert"
                className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={verifyingAuth}
              className="w-full h-12 px-5 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Unlock Conductor QR Scanner
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section
      id="conductor-scanner"
      className={embedded ? 'space-y-6' : 'max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6'}
    >
      {!embedded && (
        <div className="pb-6 border-b border-slate-200">
          <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Conductor Verification Ready · Single-Use &amp; Date-Validity Enforced</span>
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1">
            {t.conductorTitle}
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            {t.conductorSubtitle}
          </p>
        </div>
      )}

      {/* Rules Guide Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
          <p className="font-bold text-emerald-950">Scan 1 · At Boarding</p>
          <p className="text-emerald-900 mt-0.5">
            Marks passenger as <strong>Boarded</strong> in real time on their phone.
          </p>
        </div>
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5">
          <p className="font-bold text-blue-950">Scan 2 · At Drop-Off</p>
          <p className="text-blue-900 mt-0.5">
            Marks <strong>Ride Complete</strong> &amp; closes the single-use QR ticket.
          </p>
        </div>
        <div className="bg-red-50/70 border border-red-200 rounded-xl p-3.5">
          <p className="font-bold text-red-950">Re-Scan / Past Date</p>
          <p className="text-red-900 mt-0.5">
            Shows <strong>Ticket Not Valid</strong> if already used or journey date passed.
          </p>
        </div>
      </div>

      {/* Scanner Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-blue-700" />
              <span>Phone Camera &amp; QR Verification</span>
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              {!cameraActive ? (
                <button
                  type="button"
                  disabled={cameraStarting}
                  onClick={startCameraScanner}
                  data-testid="start-phone-camera-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>{cameraStarting ? 'Opening Camera...' : 'Start Phone Camera'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg cursor-pointer"
                >
                  <CameraOff className="w-4 h-4" />
                  <span>Stop Camera</span>
                </button>
              )}

              <label
                data-testid="camera-photo-capture-label"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Camera Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleImageFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Direct Ticket File Upload Dropzone (Auto-Scans Immediately) */}
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDropTicketFile}
            data-testid="upload-ticket-dropzone"
            className={`block rounded-xl border-2 border-dashed p-4 transition-colors cursor-pointer ${
              dragActive
                ? 'border-blue-600 bg-blue-50/80'
                : 'border-slate-300 bg-slate-50/70 hover:border-blue-500 hover:bg-blue-50/40'
            }`}
          >
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/*"
              onChange={handleImageFileUpload}
              data-testid="upload-ticket-file-input"
              className="sr-only"
            />
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-center sm:text-left">
                <span className="w-10 h-10 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <FileUp className="w-5 h-5" />
                </span>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    {uploadingFile
                      ? 'Auto-scanning uploaded ticket QR...'
                      : 'Upload Ticket File (PNG / JPG) — Auto-Scan'}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Pick or drop a passenger&apos;s downloaded Sagarika Express ticket image to verify boarding or drop-off automatically.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-white border border-blue-300 rounded-lg shrink-0 whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose File</span>
              </span>
            </div>
          </label>

          {/* Live Camera Viewport */}
          {cameraActive && (
            <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-300 aspect-[4/3]">
              <video
                ref={videoRef}
                playsInline
                autoPlay
                muted
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-52 h-52 border-2 border-white/90 rounded-2xl shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
              </div>
              <p className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-md bg-slate-900/80 text-white text-xs font-medium whitespace-nowrap">
                Align passenger ticket QR inside the frame
              </p>
            </div>
          )}

          {cameraError && (
            <p
              role="alert"
              className="text-xs font-medium text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>{cameraError}</span>
            </p>
          )}

          {/* Direct QR / PNR Scan Form */}
          <form
            onSubmit={handleManualSubmit}
            className="pt-4 border-t border-slate-100 space-y-2.5"
          >
            <label
              htmlFor="conductor-pnr-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Or enter / paste QR payload or PNR directly
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="conductor-pnr-input"
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="SGK-123456 or SGK|SGK-123456|..."
                className="flex-1 h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:border-blue-700 outline-none"
              />
              <button
                type="submit"
                disabled={processingScan}
                data-testid="conductor-scan-submit"
                className="h-11 px-5 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {processingScan ? 'Verifying...' : 'Scan & Verify Ticket'}
              </button>
            </div>
          </form>
        </div>

        {/* Right: Live Verification Result Card */}
        <div className="lg:col-span-5 space-y-4">
          {!scanResult ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2">
              <QrCode className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900">
                Waiting for Ticket QR Scan
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Start the phone camera, upload a passenger&apos;s downloaded QR PNG, or type their PNR to verify boarding or complete the ride.
              </p>
            </div>
          ) : (
            <div
              role="status"
              data-testid="conductor-scan-result"
              className={`rounded-xl border-2 p-5 space-y-4 ${
                scanResult.errorMessage ||
                !scanResult.txResult?.found ||
                !scanResult.txResult.outcome?.valid
                  ? 'bg-red-50 border-red-400 text-red-950'
                  : scanResult.txResult.outcome.action === 'board'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                  : 'bg-blue-50 border-blue-400 text-blue-950'
              }`}
            >
              <div className="flex items-start gap-3">
                {scanResult.errorMessage ||
                !scanResult.txResult?.found ||
                !scanResult.txResult.outcome?.valid ? (
                  <XCircle className="w-7 h-7 text-red-700 shrink-0 mt-0.5" />
                ) : scanResult.txResult.outcome.action === 'board' ? (
                  <CheckCircle2 className="w-7 h-7 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <Flag className="w-7 h-7 text-blue-700 shrink-0 mt-0.5" />
                )}

                <div className="min-w-0 space-y-1">
                  <p className="text-base font-extrabold leading-snug">
                    {scanResult.errorMessage
                      ? 'Ticket Not Valid'
                      : !scanResult.txResult?.found
                      ? 'Ticket Not Valid — PNR Not Found'
                      : scanResult.txResult.outcome?.headline}
                  </p>
                  <p className="text-xs leading-relaxed opacity-90">
                    {scanResult.errorMessage
                      ? scanResult.errorMessage
                      : !scanResult.txResult?.found
                      ? 'No booking exists in the Sagarika Express database for this QR code.'
                      : scanResult.txResult.outcome?.detail}
                  </p>
                </div>
              </div>

              {scanResult.txResult?.booking && (
                <div className="bg-white/90 rounded-lg border border-slate-200/80 p-3.5 text-xs text-slate-800 space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">PNR</span>
                    <span className="font-mono font-bold">
                      {scanResult.txResult.booking.pnr}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Route</span>
                    <span className="font-semibold">
                      {scanResult.txResult.booking.from} → {scanResult.txResult.booking.to}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Journey Date</span>
                    <span className="font-mono font-semibold">
                      {scanResult.txResult.booking.journeyDate}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Bus &amp; Seats</span>
                    <span className="font-mono font-bold text-blue-700">
                      {scanResult.txResult.booking.registrationNumber} ·{' '}
                      {scanResult.txResult.booking.seats.join(', ')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Passengers</span>
                    <span className="font-semibold text-right">
                      {scanResult.txResult.booking.passengers
                        .map((p) => `${p.name} (${p.seatId})`)
                        .join(', ')}
                    </span>
                  </div>
                  {scanResult.emailResult && (
                    <div
                      data-testid="conductor-scan-email-status"
                      className="pt-2 mt-1.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800"
                    >
                      <Mail className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>
                        Auto email sent to {scanResult.emailResult.recipient} (Ref{' '}
                        {scanResult.emailResult.messageId})
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Session Scan Log */}
          {history.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Recent Scans This Shift
              </h3>
              <div className="divide-y divide-slate-100">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-slate-900">
                        {item.pnr}{' '}
                        <span className="font-sans font-normal text-slate-600">
                          · {item.passengerSummary} ({item.seats})
                        </span>
                      </p>
                      <p
                        className={`text-[11px] font-semibold ${
                          !item.valid
                            ? 'text-red-700'
                            : item.action === 'board'
                            ? 'text-emerald-700'
                            : 'text-blue-700'
                        }`}
                      >
                        {item.headline}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {item.scannedAt}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
