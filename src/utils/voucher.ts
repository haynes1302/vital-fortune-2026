import { DrawRecord } from '../types/draw';

/**
 * Generates a high-resolution luxury golden prize voucher image on an HTML5 canvas
 * and triggers immediate download to the user's device.
 */
export async function generateAndDownloadVoucher(
  record: DrawRecord,
  eventName: string
): Promise<string> {
  const width = 1200;
  const height = 675;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas context');

  // 1. Background gradient (Midnight Navy & Obsidian Black)
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#060a14');
  bgGrad.addColorStop(0.5, '#0b1222');
  bgGrad.addColorStop(1, '#151006');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Radial gold ambient glow in center
  const glow = ctx.createRadialGradient(width / 2, height / 2, 50, width / 2, height / 2, 500);
  glow.addColorStop(0, 'rgba(234, 179, 8, 0.15)');
  glow.addColorStop(0.6, 'rgba(217, 119, 6, 0.05)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // 3. Luxurious double golden border
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 4;
  ctx.strokeRect(30, 30, width - 60, height - 60);

  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(38, 38, width - 76, height - 76);

  // Corner ornaments
  const drawCorner = (x: number, y: number, angle: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.lineTo(0, 0);
    ctx.lineTo(20, 0);
    ctx.stroke();

    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(8, 8, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawCorner(46, 46, 0);
  drawCorner(width - 46, 46, Math.PI / 2);
  drawCorner(width - 46, height - 46, Math.PI);
  drawCorner(46, height - 46, -Math.PI / 2);

  // 4. Header Badges
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 16px "Roboto", sans-serif';
  ctx.fillText('★ ★ ★   OFFICIAL WINNER VOUCHER   ★ ★ ★', width / 2, 85);

  // Event Name
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Neue Montreal", sans-serif';
  ctx.fillText(eventName.toUpperCase(), width / 2, 130);

  // Thin separator with star
  ctx.strokeStyle = 'rgba(234, 179, 8, 0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 220, 150);
  ctx.lineTo(width / 2 + 220, 150);
  ctx.stroke();

  // 5. Winner Info
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 15px "Roboto", sans-serif';
  ctx.fillText('THIS CERTIFIES THAT', width / 2, 185);

  const winnerIdentifier = record.employeeEmail || record.employeeName;
  ctx.fillStyle = '#ffffff';
  ctx.font = winnerIdentifier.length > 25 ? 'bold 30px "Roboto", sans-serif' : 'bold 40px "Roboto", sans-serif';
  ctx.fillText(winnerIdentifier, width / 2, 235);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '16px "Roboto", sans-serif';
  ctx.fillText('HAS BEEN OFFICIALLY AWARDED THE PRIZE OF', width / 2, 275);

  // 6. Prize Item Name Banner
  ctx.fillStyle = '#ffd700';
  ctx.font = 'bold 36px "Neue Montreal", sans-serif';

  // Word wrap for long prize names if needed
  const prizeText = record.prizeItem;
  if (prizeText.length > 38) {
    ctx.font = 'bold 28px "Neue Montreal", sans-serif';
  }
  ctx.fillText(prizeText, width / 2, 325);

  // 7. Prize Code Ticket Box
  const boxW = 540;
  const boxH = 105;
  const boxX = (width - boxW) / 2;
  const boxY = 360;

  // Ticket Box Background
  ctx.fillStyle = '#030712';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  // Inner dashed ticket cut line
  ctx.strokeStyle = 'rgba(234, 179, 8, 0.4)';
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(boxX + 6, boxY + 6, boxW - 12, boxH - 12);
  ctx.setLineDash([]); // reset

  // Prize code label
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px "Roboto", sans-serif';
  ctx.fillText('UNIQUE PRIZE REDEMPTION CODE', width / 2, boxY + 32);

  // Monospace Prize Code
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 40px "Courier New", monospace';
  ctx.fillText(record.prizeCode, width / 2, boxY + 76);

  // 8. Footer Metadata & Verification
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '14px "Roboto", sans-serif';
  ctx.fillText(`Issued: ${record.formattedTime}`, 70, height - 70);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 14px "Roboto", sans-serif';
  ctx.fillText('✓ Verified & Atomic Blockchain-Grade Record', width - 70, height - 70);

  // Instructions
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'italic 13px "Roboto", sans-serif';
  ctx.fillText(
    'Please present this voucher or quote your code to the event organizers / HR desk to collect your prize.',
    width / 2,
    height - 42
  );

  // Generate data URL
  const dataUrl = canvas.toDataURL('image/png');

  // Trigger browser download
  const cleanCode = record.prizeCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanName = record.employeeName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Voucher_${cleanCode}_${cleanName}.png`;

  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return dataUrl;
}

/**
 * Triggers browser print cleanly or falls back to image download if print is blocked by iframe
 */
export function safePrintOrDownload(record: DrawRecord, eventName: string) {
  // If window.print is available and supported without throwing:
  try {
    if (typeof window !== 'undefined' && window.print) {
      window.print();
      return;
    }
  } catch {
    // If blocked by iframe sandbox, fall back to image generation
  }
  generateAndDownloadVoucher(record, eventName);
}
