import type { BuilderProduct } from '../types/builder';
import type { CompatibilityIssue } from './pcBuilderValidator';

export interface BuilderSlotMeta {
    index: number;
    title: string;
}

export interface ExportBuildImageParams {
    configId: number;
    slots: BuilderSlotMeta[];
    selectedItems: Record<number, { product: BuilderProduct; quantity: number }>;
    totalCost: number;
    totalTdp: number;
    recommendedPsu: number;
    compatibilityIssues: CompatibilityIssue[];
}

function wrapText(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines = 2
): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
        const testLine = currentLine ? `${currentLine} ${word}` : word;
        if (ctx.measureText(testLine).width <= maxWidth) {
            currentLine = testLine;
        } else {
            if (currentLine) {
                lines.push(currentLine);
                if (lines.length >= maxLines) {
                    const last = lines[maxLines - 1];
                    let trimmed = last;
                    while (trimmed.length > 0 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
                        trimmed = trimmed.slice(0, -1);
                    }
                    lines[maxLines - 1] = `${trimmed}…`;
                    return lines;
                }
            }
            currentLine = word;
        }
    }

    if (currentLine && lines.length < maxLines) {
        lines.push(currentLine);
    }

    return lines.length > 0 ? lines : [text];
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number
) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
}

export async function exportBuildConfigurationPng({
    configId,
    slots,
    selectedItems,
    totalCost,
    totalTdp,
    recommendedPsu,
    compatibilityIssues,
}: ExportBuildImageParams): Promise<void> {
    if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
    }

    const activeRows = slots
        .map((slot) => ({
            slot,
            entry: selectedItems[slot.index],
        }))
        .filter((row) => Boolean(row.entry));

    if (activeRows.length === 0) {
        throw new Error('EMPTY_BUILD');
    }

    const scale = 2;
    const width = 1080;
    const padX = 40;
    const padY = 36;
    const innerWidth = width - padX * 2;
    const fontFamily = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    // Measure dynamic row heights first using a temporary canvas
    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    if (!measureCtx) {
        throw new Error('CANVAS_UNSUPPORTED');
    }
    measureCtx.font = `600 13px ${fontFamily}`;

    const colSlotW = 195;
    const colQtyW = 56;
    const colUnitW = 135;
    const colTotalW = 145;
    const colProductW = innerWidth - colSlotW - colQtyW - colUnitW - colTotalW - 40;

    const preparedRows = activeRows.map(({ slot, entry }) => {
        const titleLines = wrapText(measureCtx, entry.product.title, colProductW, 2);
        const rowHeight = Math.max(58, 26 + titleLines.length * 18 + 18);
        return {
            slot,
            entry,
            titleLines,
            rowHeight,
        };
    });

    const headerHeight = 92;
    const metricsBarHeight = 46;
    const tableHeaderHeight = 38;
    const rowsHeight = preparedRows.reduce((sum, r) => sum + r.rowHeight, 0);
    const footerHeight = 76;
    const totalHeight =
        padY * 2 +
        headerHeight +
        16 +
        metricsBarHeight +
        16 +
        tableHeaderHeight +
        rowsHeight +
        20 +
        footerHeight;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = totalHeight * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('CANVAS_UNSUPPORTED');
    }

    ctx.scale(scale, scale);

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, totalHeight);

    let y = padY;

    // Header
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 22px ${fontFamily}`;
    ctx.fillText(`Bảng cấu hình PC — Cấu hình ${configId}`, padX, y + 24);

    const dateStr = new Date().toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
    ctx.fillStyle = '#64748b';
    ctx.font = `400 13px ${fontFamily}`;
    ctx.fillText(`PCStore Builder • Ngày xuất: ${dateStr}`, padX, y + 48);

    // Compatibility pill on top right
    const isCompatible = compatibilityIssues.length === 0;
    const badgeText = isCompatible
        ? 'Tương thích hoàn toàn'
        : `Cảnh báo: ${compatibilityIssues.length} lỗi tương thích`;
    ctx.font = `600 12px ${fontFamily}`;
    const badgeW = ctx.measureText(badgeText).width + 24;
    const badgeX = width - padX - badgeW;
    const badgeY = y + 6;
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, 28, 6);
    ctx.fillStyle = isCompatible ? '#ecfdf5' : '#fef2f2';
    ctx.fill();
    ctx.strokeStyle = isCompatible ? '#a7f3d0' : '#fecaca';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = isCompatible ? '#047857' : '#b91c1c';
    ctx.fillText(badgeText, badgeX + 12, badgeY + 18);

    // Divider under header
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y + headerHeight - 16);
    ctx.lineTo(width - padX, y + headerHeight - 16);
    ctx.stroke();

    y += headerHeight;

    // Metrics strip
    drawRoundedRect(ctx, padX, y, innerWidth, metricsBarHeight, 6);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = `500 13px ${fontFamily}`;
    const metricY = y + 28;
    ctx.fillText(`Số linh kiện: ${activeRows.length}/10`, padX + 16, metricY);
    ctx.fillText(`Tổng TDP ước tính: ${totalTdp}W`, padX + 210, metricY);
    ctx.fillText(`Nguồn đề xuất: ≥ ${recommendedPsu}W`, padX + 430, metricY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 14px ${fontFamily}`;
    ctx.fillText(`Dự tính: ${totalCost.toLocaleString('vi-VN')} đ`, width - padX - 16, metricY);
    ctx.textAlign = 'left';

    y += metricsBarHeight + 16;

    // Table container outline
    const tableTotalH = tableHeaderHeight + rowsHeight;
    drawRoundedRect(ctx, padX, y, innerWidth, tableTotalH, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Table header bar
    ctx.save();
    drawRoundedRect(ctx, padX, y, innerWidth, tableTotalH, 6);
    ctx.clip();

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(padX, y, innerWidth, tableHeaderHeight);

    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(padX, y + tableHeaderHeight);
    ctx.lineTo(padX + innerWidth, y + tableHeaderHeight);
    ctx.stroke();

    const xSlot = padX + 14;
    const xProduct = padX + colSlotW + 12;
    const xQtyRight = padX + innerWidth - colTotalW - colUnitW - 14;
    const xUnitRight = padX + innerWidth - colTotalW - 14;
    const xTotalRight = padX + innerWidth - 14;

    ctx.fillStyle = '#475569';
    ctx.font = `600 12px ${fontFamily}`;
    const thY = y + 24;
    ctx.fillText('Hạng mục', xSlot, thY);
    ctx.fillText('Linh kiện', xProduct, thY);
    ctx.textAlign = 'right';
    ctx.fillText('SL', xQtyRight, thY);
    ctx.fillText('Đơn giá', xUnitRight, thY);
    ctx.fillText('Thành tiền', xTotalRight, thY);
    ctx.textAlign = 'left';

    let rowY = y + tableHeaderHeight;

    preparedRows.forEach(({ slot, entry, titleLines, rowHeight }, idx) => {
        if (idx % 2 === 1) {
            ctx.fillStyle = '#fafbfc';
            ctx.fillRect(padX, rowY, innerWidth, rowHeight);
        }

        if (idx > 0) {
            ctx.strokeStyle = '#e2e8f0';
            ctx.beginPath();
            ctx.moveTo(padX, rowY);
            ctx.lineTo(padX + innerWidth, rowY);
            ctx.stroke();
        }

        const slotNum = String(slot.index).padStart(2, '0');
        ctx.fillStyle = '#64748b';
        ctx.font = `600 12px ${fontFamily}`;
        ctx.fillText(slotNum, xSlot, rowY + 24);

        ctx.fillStyle = '#0f172a';
        ctx.font = `600 12px ${fontFamily}`;
        const slotTitleLines = wrapText(ctx, slot.title, colSlotW - 36, 2);
        slotTitleLines.forEach((line, lineIdx) => {
            ctx.fillText(line, xSlot + 24, rowY + 24 + lineIdx * 16);
        });

        ctx.fillStyle = '#0f172a';
        ctx.font = `600 13px ${fontFamily}`;
        titleLines.forEach((line, lineIdx) => {
            ctx.fillText(line, xProduct, rowY + 24 + lineIdx * 18);
        });

        const metaText = `Mã: ${entry.product.productCode} • BH: ${entry.product.warranty || '36 tháng'}`;
        ctx.fillStyle = '#64748b';
        ctx.font = `400 11.5px ${fontFamily}`;
        ctx.fillText(metaText, xProduct, rowY + 24 + titleLines.length * 18 + 2);

        const unitPrice = entry.product.price;
        const lineTotal = unitPrice * entry.quantity;

        ctx.textAlign = 'right';
        ctx.fillStyle = '#334155';
        ctx.font = `500 13px ${fontFamily}`;
        ctx.fillText(String(entry.quantity), xQtyRight, rowY + 24);
        ctx.fillText(`${unitPrice.toLocaleString('vi-VN')} đ`, xUnitRight, rowY + 24);

        ctx.fillStyle = '#0f172a';
        ctx.font = `600 13px ${fontFamily}`;
        ctx.fillText(`${lineTotal.toLocaleString('vi-VN')} đ`, xTotalRight, rowY + 24);
        ctx.textAlign = 'left';

        rowY += rowHeight;
    });

    ctx.restore();

    y += tableTotalH + 20;

    // Footer summary box
    drawRoundedRect(ctx, padX, y, innerWidth, footerHeight, 6);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = `400 12px ${fontFamily}`;
    ctx.fillText('Giá bán đã bao gồm VAT. Thông số công suất là mức ước tính tham khảo.', padX + 16, y + 32);
    ctx.fillText('Tạo từ công cụ PC Builder — PCStore', padX + 16, y + 52);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#475569';
    ctx.font = `500 12px ${fontFamily}`;
    ctx.fillText('Tổng chi phí dự tính', width - padX - 16, y + 26);

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 22px ${fontFamily}`;
    ctx.fillText(`${totalCost.toLocaleString('vi-VN')} đ`, width - padX - 16, y + 54);
    ctx.textAlign = 'left';

    const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((result) => resolve(result), 'image/png', 1)
    );

    if (!blob) {
        throw new Error('BLOB_FAILED');
    }

    const url = URL.createObjectURL(blob);
    try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `PC_Builder_CauHinh_${configId}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } finally {
        URL.revokeObjectURL(url);
    }
}
