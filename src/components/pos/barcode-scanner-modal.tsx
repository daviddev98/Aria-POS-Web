"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  Link2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ScanBarcode,
  SwitchCamera,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { assignProductBarcodeAction } from "@/app/actions/fiscal-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { findProductByScannedCode, normalizeScannedCode } from "@/domain/inventory/barcode";
import { formatLempiras } from "@/domain/sar/money";

export interface ScannerProductItem {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  unit: string;
  unitPriceCents: number;
}

export interface ScannerCartItem {
  productId: string;
  sku: string;
  description: string;
  unit: string;
  quantity: string;
  unitPriceCents: number;
}

interface TorchMediaTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

interface TorchConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
}

const SAME_CODE_COOLDOWN_MS = 1_500;

function playCheckoutBeep(kind: "success" | "unknown"): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === "success") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1560, now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(340, now);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    window.setTimeout(() => {
      void ctx.close();
    }, 250);
  } catch {
    // Ignorar si el navegador bloquea audio sin interacción previa
  }
}

function vibrateDevice(pattern: number | number[]): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignorar en navegadores sin vibración
    }
  }
}

export function BarcodeScannerModal({
  open,
  onClose,
  userId,
  products,
  cart,
  totalCents,
  onAddProduct,
  onUpdateQty,
  onClearCart,
  onBarcodeAssigned,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  products: readonly ScannerProductItem[];
  cart: readonly ScannerCartItem[];
  totalCents: number;
  onAddProduct: (productId: string) => void;
  onUpdateQty: (productId: string, nextQty: number) => void;
  onClearCart: () => void;
  onBarcodeAssigned: (productId: string, barcode: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const bannerTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [isPaused, setIsPaused] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);

  // Confirmación flotante superior y flash verde del marco
  const [lastHit, setLastHit] = useState<{
    name: string;
    priceCents: number;
    code: string;
    count: number;
  } | null>(null);
  const [scanFlash, setScanFlash] = useState(false);

  // Entrada manual / lector Bluetooth-USB
  const [manualCode, setManualCode] = useState("");

  // Vinculación rápida si se escanea un código físico no registrado
  const [unknownCode, setUnknownCode] = useState<string | null>(null);
  const [linkProductId, setLinkProductId] = useState<string>(products[0]?.id ?? "");
  const [linking, setLinking] = useState(false);

  // Refs estables para callback de ZXing sin reiniciar la cámara en cada render
  const productsRef = useRef(products);
  const soundRef = useRef(soundEnabled);
  const pausedRef = useRef(isPaused);
  const onAddRef = useRef(onAddProduct);

  useEffect(() => {
    productsRef.current = products;
    soundRef.current = soundEnabled;
    pausedRef.current = isPaused;
    onAddRef.current = onAddProduct;
  }, [products, soundEnabled, isPaused, onAddProduct]);

  const stopCamera = useCallback(() => {
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // Ignorar al detener
      }
      controlsRef.current = null;
    }
    const videoEl = videoRef.current;
    if (videoEl && videoEl.srcObject) {
      const stream = videoEl.srcObject as MediaStream;
      for (const track of stream.getTracks()) {
        track.stop();
      }
      videoEl.srcObject = null;
    }
  }, []);

  const processScannedCode = useCallback((rawCode: string, bypassCooldown = false) => {
    const normalized = normalizeScannedCode(rawCode);
    if (!normalized) return;

    const now = Date.now();
    if (
      !bypassCooldown &&
      lastScanRef.current.code === normalized &&
      now - lastScanRef.current.at < SAME_CODE_COOLDOWN_MS
    ) {
      return;
    }
    lastScanRef.current = { code: normalized, at: now };

    const matched = findProductByScannedCode(productsRef.current, normalized);
    if (matched) {
      onAddRef.current(matched.id);
      setUnknownCode(null);

      if (soundRef.current) playCheckoutBeep("success");
      vibrateDevice(55);

      setScanFlash(true);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setScanFlash(false), 380);

      setLastHit((prev) => ({
        name: matched.name,
        priceCents: matched.unitPriceCents,
        code: normalized,
        count: prev && prev.code === normalized ? prev.count + 1 : 1,
      }));
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => setLastHit(null), 2800);
    } else {
      if (soundRef.current) playCheckoutBeep("unknown");
      vibrateDevice([40, 60, 40]);
      setUnknownCode(normalized);
      if (productsRef.current[0]) {
        setLinkProductId((prev) => prev || productsRef.current[0]!.id);
      }
    }
  }, []);

  // Ciclo de vida de la cámara cuando el escáner está abierto y activo
  useEffect(() => {
    if (!open || isPaused) {
      stopCamera();
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      setCameraError(null);
      setCameraReady(false);
      setTorchSupported(false);
      setTorchOn(false);

      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraError(
            "Este navegador o conexión no permite acceso a la cámara (use HTTPS o el campo manual inferior).",
          );
        }
        return;
      }

      const videoEl = videoRef.current;
      if (!videoEl) return;

      try {
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39,
          BarcodeFormat.ITF,
          BarcodeFormat.QR_CODE,
        ]);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints, {
          delayBetweenScanAttempts: 180,
          delayBetweenScanSuccess: 300,
        });

        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        };

        const controls = await reader.decodeFromConstraints(constraints, videoEl, (result) => {
          if (cancelled || pausedRef.current) return;
          if (result) {
            processScannedCode(result.getText(), false);
          }
        });

        if (cancelled) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
        setCameraReady(true);

        // Detectar soporte de linterna (torch) en el track de video activo
        const stream = videoEl.srcObject as MediaStream | null;
        const track = stream?.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities() as TorchMediaTrackCapabilities;
          if (caps.torch) {
            setTorchSupported(true);
          }
        }
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === "NotAllowedError"
            ? "Permiso de cámara denegado. Autoriza la cámara en el navegador o usa el ingreso manual."
            : err instanceof Error && err.name === "NotFoundError"
              ? "No se detectó una cámara disponible en este dispositivo."
              : "No se pudo iniciar la cámara. Puedes escribir o escanear con lector USB/Bluetooth abajo.";
        setCameraError(msg);
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, isPaused, facingMode, retryCounter, processScannedCode, stopCamera]);

  // Limpiar temporizadores al desmontar
  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const handleToggleTorch = async () => {
    const videoEl = videoRef.current;
    const stream = videoEl?.srcObject as MediaStream | null;
    const track = stream?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      const constraint: TorchConstraintSet = { torch: next };
      await track.applyConstraints({ advanced: [constraint] });
      setTorchOn(next);
    } catch {
      toast.error("La linterna no está disponible en esta cámara.");
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    processScannedCode(manualCode, true);
    setManualCode("");
  };

  const handleLinkUnknownBarcode = async () => {
    if (!unknownCode || !linkProductId) return;
    setLinking(true);
    const res = await assignProductBarcodeAction({
      productId: linkProductId,
      userId,
      barcode: unknownCode,
    });
    setLinking(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    onBarcodeAssigned(linkProductId, unknownCode);
    onAddProduct(linkProductId);
    if (soundEnabled) playCheckoutBeep("success");
    vibrateDevice(60);

    const linkedProduct = products.find((p) => p.id === linkProductId);
    if (linkedProduct) {
      setLastHit({
        name: linkedProduct.name,
        priceCents: linkedProduct.unitPriceCents,
        code: unknownCode,
        count: 1,
      });
    }
    toast.success(`Código ${unknownCode} vinculado y producto agregado al carrito.`);
    setUnknownCode(null);
  };

  if (!open) return null;

  const totalUnitsInCart = cart.reduce((acc, item) => {
    const parsed = Number.parseFloat(item.quantity);
    return acc + (Number.isFinite(parsed) ? parsed : 1);
  }, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Escáner de cámara para facturar"
    >
      <div className="relative flex h-full w-full max-w-md flex-col overflow-hidden bg-zinc-950 text-zinc-100 sm:h-[90vh] sm:max-h-[840px] sm:rounded-3xl sm:border sm:border-zinc-800 sm:shadow-2xl">
        {/* Banner flotante superior de confirmación inmediata (estilo caja minisúper) */}
        {lastHit && (
          <div className="pointer-events-none absolute top-3 right-3 left-3 z-30 flex items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-zinc-900 shadow-lg">
            <div className="flex min-w-0 items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="truncate text-xs font-semibold">{lastHit.name}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 text-xs font-bold tabular-nums text-emerald-700">
              <span>{formatLempiras(lastHit.priceCents)}</span>
              {lastHit.count > 1 && (
                <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px]">
                  ×{lastHit.count}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Encabezado del escáner */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 px-4 pt-4 pb-3">
          <div className="flex items-center gap-2">
            <ScanBarcode className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold leading-tight text-white">
                Escanear para facturar
              </h2>
              <p className="text-[11px] text-zinc-400">
                Cámara continua · EAN-13, UPC, Code-128 o lector Bluetooth
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              onClick={() => setSoundEnabled((v) => !v)}
              aria-label={soundEnabled ? "Silenciar beep" : "Activar beep"}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </Button>

            {torchSupported && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={`h-8 w-8 hover:bg-zinc-800 ${
                  torchOn ? "text-amber-400" : "text-zinc-300 hover:text-white"
                }`}
                onClick={handleToggleTorch}
                aria-label="Alternar linterna"
              >
                <Flashlight className="h-4 w-4" />
              </Button>
            )}

            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              onClick={() => setFacingMode((m) => (m === "environment" ? "user" : "environment"))}
              aria-label="Cambiar cámara"
              title="Cambiar entre cámara trasera y frontal"
            >
              <SwitchCamera className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              onClick={onClose}
              aria-label="Cerrar escáner"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Visor de cámara */}
        <div className="px-4 pt-3">
          <div
            className={`relative aspect-[16/10] w-full overflow-hidden rounded-2xl border-2 bg-zinc-900 transition-colors ${
              scanFlash ? "border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.5)]" : "border-zinc-800"
            }`}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${isPaused || cameraError ? "opacity-25" : "opacity-100"}`}
            />

            {/* Marco visor y línea láser animada */}
            {!isPaused && !cameraError && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-[68%] w-[78%]">
                  <span className="absolute top-0 left-0 h-5 w-5 rounded-tl-lg border-t-[3px] border-l-[3px] border-emerald-400" />
                  <span className="absolute top-0 right-0 h-5 w-5 rounded-tr-lg border-t-[3px] border-r-[3px] border-emerald-400" />
                  <span className="absolute bottom-0 left-0 h-5 w-5 rounded-bl-lg border-b-[3px] border-l-[3px] border-emerald-400" />
                  <span className="absolute right-0 bottom-0 h-5 w-5 rounded-br-lg border-r-[3px] border-b-[3px] border-emerald-400" />
                  {cameraReady && (
                    <span className="animate-aria-scan-laser absolute right-2 left-2 h-[2px] rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
                  )}
                </div>
              </div>
            )}

            {/* Estado pausado */}
            {isPaused && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-zinc-950/60 text-zinc-200">
                <Camera className="h-7 w-7 text-zinc-400" />
                <p className="text-xs font-medium">Escáner en pausa</p>
              </div>
            )}

            {/* Estado de error de cámara */}
            {cameraError && !isPaused && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-950/85 p-4 text-center">
                <CameraOff className="h-7 w-7 text-amber-400" />
                <p className="text-xs text-zinc-200">{cameraError}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => setRetryCounter((c) => c + 1)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reintentar cámara
                </Button>
              </div>
            )}

            {/* Etiqueta de cámara activa */}
            <div className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-zinc-200">
              {facingMode === "environment" ? "Cámara trasera" : "Cámara frontal"}
            </div>

            {/* Botón circular verde central de Pausa / Reanudar (referencia) */}
            <div className="absolute inset-x-0 bottom-2.5 flex justify-center">
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                aria-label={isPaused ? "Reanudar escaneo" : "Pausar escaneo"}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-zinc-950 shadow-lg transition-transform hover:bg-emerald-400 active:scale-95"
              >
                {isPaused ? <Play className="h-4 w-4 fill-current" /> : <Pause className="h-4 w-4 fill-current" />}
              </button>
            </div>
          </div>
        </div>

        {/* Barra de ingreso manual o escáner Bluetooth/USB */}
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2 px-4 pt-3">
          <Input
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Escribe o escanea código de barras / SKU"
            className="h-9 border-zinc-800 bg-zinc-900 text-xs text-white placeholder:text-zinc-500"
          />
          <Button
            type="submit"
            size="sm"
            className="h-9 shrink-0 bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            Agregar
          </Button>
        </form>

        {/* Tarjeta de vinculación rápida cuando un código físico aún no existe en catálogo */}
        {unknownCode && (
          <div className="mx-4 mt-2.5 space-y-2 rounded-xl border border-amber-500/40 bg-amber-950/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-amber-200">
                Código <span className="font-mono font-bold">{unknownCode}</span> no registrado
              </p>
              <button
                type="button"
                className="text-zinc-400 hover:text-white"
                onClick={() => setUnknownCode(null)}
                aria-label="Descartar aviso"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Select value={linkProductId} onValueChange={setLinkProductId}>
                <SelectTrigger className="h-8 flex-1 border-zinc-700 bg-zinc-900 text-xs text-white">
                  <SelectValue placeholder="Elegir producto a vincular" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id} className="text-xs">
                      {p.sku} · {p.name} ({formatLempiras(p.unitPriceCents)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                disabled={linking}
                onClick={handleLinkUnknownBarcode}
                className="h-8 gap-1 bg-amber-500 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                <Link2 className="h-3.5 w-3.5" />
                {linking ? "Vinculando..." : "Vincular y agregar"}
              </Button>
            </div>
          </div>
        )}

        {/* Lista de ítems ya escaneados en el carrito */}
        <div className="mt-3 flex min-h-0 flex-1 flex-col border-t border-zinc-800/80 px-4 pt-2.5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-zinc-200">
              Productos ({cart.length} líneas · {Number.isInteger(totalUnitsInCart) ? totalUnitsInCart : totalUnitsInCart.toFixed(2)} und)
            </span>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="text-xs font-medium text-rose-400 hover:text-rose-300"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto pb-2">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-6 text-center text-xs text-zinc-500">
                <ScanBarcode className="mb-1.5 h-6 w-6 opacity-50" />
                Apunta la cámara al código de barras de cualquier producto
              </div>
            ) : (
              [...cart].reverse().map((item) => {
                const qtyNum = Number.parseFloat(item.quantity) || 1;
                const approxLineCents = Math.round(qtyNum * item.unitPriceCents);
                return (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-zinc-900/80 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white">
                        {item.description}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {formatLempiras(item.unitPriceCents)} c/u · {item.sku}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.productId, Math.max(0, qtyNum - 1))}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                        aria-label="Restar unidad"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono text-xs font-bold text-white">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.productId, qtyNum + 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                        aria-label="Sumar unidad"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="w-20 text-right text-xs font-bold tabular-nums text-emerald-400">
                      {formatLempiras(approxLineCents)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Barra inferior fija con total y CTA verde estilo referencia */}
        <div className="border-t border-zinc-800 bg-zinc-950 px-4 pt-2.5 pb-4">
          <div className="mb-2.5 flex items-baseline justify-between text-xs">
            <span className="text-zinc-400">Total actual (con ISV)</span>
            <span className="text-lg font-bold tabular-nums text-white">
              {formatLempiras(totalCents)}
            </span>
          </div>
          <Button
            type="button"
            onClick={onClose}
            className="h-11 w-full rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
          >
            {cart.length > 0
              ? `Listo · Ir a cobrar (${formatLempiras(totalCents)})`
              : "Volver al Punto de Venta"}
          </Button>
        </div>
      </div>
    </div>
  );
}
