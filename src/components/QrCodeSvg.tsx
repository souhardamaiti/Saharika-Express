import QRCode from 'qrcode';
import { useMemo } from 'react';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
}

/**
 * Renders a genuine ISO-standard scannable QR code using the `qrcode` library
 * so mobile phone cameras and the in-app Conductor QR Scanner can decode it reliably.
 */
export function QrCodeSvg({
  value,
  size = 128,
  label = 'Digital ticket QR code',
}: QrCodeSvgProps) {
  const qrData = useMemo(() => {
    const qr = QRCode.create(value || 'SAGARIKA', { errorCorrectionLevel: 'M' });
    const moduleCount = qr.modules.size;
    const rows: boolean[][] = [];
    for (let r = 0; r < moduleCount; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < moduleCount; c++) {
        row.push(Boolean(qr.modules.get(r, c)));
      }
      rows.push(row);
    }
    return { moduleCount, rows };
  }, [value]);

  const quietZone = 2;
  const viewSize = qrData.moduleCount + quietZone * 2;

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      shapeRendering="crispEdges"
      className="bg-white rounded-lg border border-slate-200 shrink-0"
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      {qrData.rows.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect
              key={`${r}-${c}`}
              x={c + quietZone}
              y={r + quietZone}
              width={1}
              height={1}
              fill="#0f172a"
            />
          ) : null
        )
      )}
    </svg>
  );
}
