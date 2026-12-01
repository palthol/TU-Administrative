import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  buildInvoiceViewModel,
  buildReceiptViewModel,
  formatInvoiceNumber,
  formatReceiptCode,
} from "./format.ts";
import type { Invoice, InvoiceViewModel, Receipt, ReceiptViewModel } from "./types.ts";

export const PAGE_WIDTH = 612;
export const PAGE_HEIGHT = 792;
const MARGIN = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const CONTENT_TOP = PAGE_HEIGHT - MARGIN;
const CONTENT_BOTTOM = 54;

const INK = rgb(0.102, 0.078, 0.071);
const MUTE = rgb(0.42, 0.39, 0.35);
const HAIR = rgb(0.77, 0.73, 0.69);
const WHITE = rgb(1, 1, 1);

const PUNCTUATION: Record<string, string> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201c": '"',
  "\u201d": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2026": "...",
  "\u00a0": " ",
};

export type BillingPdfFont = "regular" | "bold" | "mono";
export type BillingPdfColor = "ink" | "mute";

export type BillingPdfText = {
  page: number;
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;
  height: number;
  font: BillingPdfFont;
  color: BillingPdfColor;
};

export type BillingPdfLine = {
  page: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type BillingPdfPlacement = {
  pageCount: number;
  texts: BillingPdfText[];
  lines: BillingPdfLine[];
  title: string;
};

type FontSet = {
  regular: PDFFont;
  bold: PDFFont;
  mono: PDFFont;
};

function sanitize(text: string, font: PDFFont): string {
  let mapped = "";
  for (const character of text) mapped += PUNCTUATION[character] ?? character;
  let encoded = "";
  for (const character of mapped) {
    const printable = character === "\n" || character === "\t" ? " " : character;
    try {
      font.encodeText(printable);
      encoded += printable;
    } catch {
      encoded += printable === "·" ? "-" : "?";
    }
  }
  return encoded.replace(/\s+/g, " ").trim();
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = sanitize(text, font);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
      continue;
    }
    let chunk = "";
    for (const char of word) {
      const trial = chunk + char;
      if (font.widthOfTextAtSize(trial, size) <= maxWidth) chunk = trial;
      else {
        if (chunk) lines.push(chunk);
        chunk = char;
      }
    }
    current = chunk;
  }
  if (current) lines.push(current);
  return lines;
}

class PageWriter {
  texts: BillingPdfText[] = [];
  lines: BillingPdfLine[] = [];
  pageCount = 1;
  y = CONTENT_TOP;
  private fonts: FontSet;

  constructor(fonts: FontSet) {
    this.fonts = fonts;
  }

  fontOf(kind: BillingPdfFont): PDFFont {
    return this.fonts[kind];
  }

  widthOf(text: string, size: number, kind: BillingPdfFont): number {
    const font = this.fonts[kind];
    return font.widthOfTextAtSize(sanitize(text, font), size);
  }

  ensure(height: number): void {
    if (this.y - height >= CONTENT_BOTTOM) return;
    this.pageCount += 1;
    this.y = CONTENT_TOP;
  }

  text(
    raw: string,
    size: number,
    kind: BillingPdfFont,
    options: {
      x?: number;
      maxWidth?: number;
      color?: BillingPdfColor;
      gap?: number;
      align?: "left" | "right";
    } = {},
  ): number {
    const font = this.fontOf(kind);
    const maxWidth = options.maxWidth ?? CONTENT_WIDTH;
    const color = options.color ?? "ink";
    const lines = wrap(raw, font, size, maxWidth);
    if (!lines.length) return 0;
    const gap = options.gap ?? 4;
    let drawn = 0;
    for (const line of lines) {
      this.ensure(size + 2);
      const width = font.widthOfTextAtSize(line, size);
      const x =
        options.align === "right"
          ? (options.x ?? PAGE_WIDTH - MARGIN) - width
          : (options.x ?? MARGIN);
      this.texts.push({
        page: this.pageCount - 1,
        text: line,
        x,
        y: this.y - size,
        size,
        width,
        height: size,
        font: kind,
        color,
      });
      this.y -= size + 2;
      drawn += 1;
    }
    this.y -= gap;
    return drawn;
  }

  pair(label: string, value: string): void {
    this.ensure(16);
    const labelFont = this.fontOf("mono");
    const valueFont = this.fontOf("regular");
    const labelText = sanitize(label.toUpperCase(), labelFont);
    const valueLines = wrap(value, valueFont, 11, CONTENT_WIDTH - 130);
    const labelWidth = labelFont.widthOfTextAtSize(labelText, 8);
    this.texts.push({
      page: this.pageCount - 1,
      text: labelText,
      x: MARGIN,
      y: this.y - 11,
      size: 8,
      width: labelWidth,
      height: 8,
      font: "mono",
      color: "mute",
    });
    let y = this.y - 11;
    for (const line of valueLines.length ? valueLines : [""]) {
      const width = valueFont.widthOfTextAtSize(line, 11);
      this.texts.push({
        page: this.pageCount - 1,
        text: line,
        x: MARGIN + 130,
        y,
        size: 11,
        width,
        height: 11,
        font: "regular",
        color: "ink",
      });
      y -= 14;
    }
    this.y = Math.min(this.y - 18, y - 4);
    this.hairline();
  }

  hairline(): void {
    this.ensure(8);
    this.lines.push({
      page: this.pageCount - 1,
      x1: MARGIN,
      y1: this.y,
      x2: PAGE_WIDTH - MARGIN,
      y2: this.y,
    });
    this.y -= 10;
  }

  spacer(size = 10): void {
    this.y -= size;
  }

  rightLabel(label: string, value: string, size = 11): void {
    this.ensure(size + 6);
    const labelFont = this.fontOf("mono");
    const valueFont = this.fontOf("regular");
    const labelText = sanitize(label.toUpperCase(), labelFont);
    const valueText = sanitize(value, valueFont);
    const valueWidth = valueFont.widthOfTextAtSize(valueText, size);
    this.texts.push({
      page: this.pageCount - 1,
      text: labelText,
      x: MARGIN + CONTENT_WIDTH / 2,
      y: this.y - size,
      size: 8,
      width: labelFont.widthOfTextAtSize(labelText, 8),
      height: 8,
      font: "mono",
      color: "mute",
    });
    this.texts.push({
      page: this.pageCount - 1,
      text: valueText,
      x: PAGE_WIDTH - MARGIN - valueWidth,
      y: this.y - size,
      size,
      width: valueWidth,
      height: size,
      font: "regular",
      color: "ink",
    });
    this.y -= size + 8;
  }
}

function drawPlacement(
  pdf: PDFDocument,
  fonts: FontSet,
  writer: PageWriter,
): void {
  while (pdf.getPageCount() < writer.pageCount) pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  for (const page of pdf.getPages()) {
    page.drawRectangle({
      x: 0,
      y: 0,
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT,
      color: WHITE,
    });
  }
  for (const line of writer.lines) {
    pdf.getPage(line.page).drawLine({
      start: { x: line.x1, y: line.y1 },
      end: { x: line.x2, y: line.y2 },
      thickness: 0.6,
      color: HAIR,
    });
  }
  for (const text of writer.texts) {
    const page: PDFPage = pdf.getPage(text.page);
    page.drawText(text.text, {
      x: text.x,
      y: text.y,
      size: text.size,
      font: fonts[text.font],
      color: text.color === "mute" ? MUTE : INK,
    });
  }
}

async function fontsFor(pdf: PDFDocument): Promise<FontSet> {
  return {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    mono: await pdf.embedFont(StandardFonts.Courier),
  };
}

function writeReceipt(writer: PageWriter, model: ReceiptViewModel): void {
  writer.text(model.gymName.toUpperCase(), 11, "mono", { color: "mute", gap: 2 });
  writer.text("Receipt", 10, "regular", { color: "mute", gap: 8 });
  writer.text(model.amount, 28, "bold", { gap: 6 });
  writer.text(model.dateLine, 10, "regular", { color: "mute", gap: 12 });
  writer.hairline();
  for (const row of model.rows) writer.pair(row.label, row.value);
  writer.spacer(4);
  writer.text("Applied to", 8, "mono", { color: "mute", gap: 6 });
  for (const row of model.appliedTo) {
    writer.ensure(16);
    const amount = row.amount;
    const amountWidth = amount ? writer.widthOf(amount, 11, "regular") : 0;
    const lines = wrap(
      row.description,
      writer.fontOf("regular"),
      11,
      CONTENT_WIDTH - (amountWidth ? amountWidth + 12 : 0),
    );
    const startY = writer.y;
    if (amount) {
      writer.texts.push({
        page: writer.pageCount - 1,
        text: amount,
        x: PAGE_WIDTH - MARGIN - amountWidth,
        y: startY - 11,
        size: 11,
        width: amountWidth,
        height: 11,
        font: "regular",
        color: "ink",
      });
    }
    writer.y = startY;
    for (const line of lines) writer.text(line, 11, "regular", { gap: 2, maxWidth: CONTENT_WIDTH - 80 });
    writer.hairline();
  }
  writer.pair("Balance remaining", model.balanceRemaining);
  if (model.notes) writer.pair("Note", model.notes);
  writer.spacer(16);
  writer.text(model.receiptCode, 10, "mono", { gap: 0 });
}

function writeInvoice(writer: PageWriter, model: InvoiceViewModel): void {
  writer.text(model.gymName.toUpperCase(), 11, "mono", { color: "mute", gap: 2 });
  writer.text("Invoice", 10, "regular", { color: "mute", gap: 6 });
  writer.text(model.invoiceNumber, 16, "bold", { gap: 10 });
  writer.hairline();

  const col = CONTENT_WIDTH / 2 - 8;
  const startY = writer.y;
  writer.text("Bill to", 8, "mono", { color: "mute", gap: 4, maxWidth: col });
  writer.text(model.billToName, 12, "bold", { gap: 2, maxWidth: col });
  if (model.billToPlan) writer.text(model.billToPlan, 10, "regular", { color: "mute", gap: 2, maxWidth: col });
  if (model.billToEmail) writer.text(model.billToEmail, 10, "regular", { color: "mute", gap: 2, maxWidth: col });
  for (const line of model.billToAddress) {
    writer.text(line, 10, "regular", { color: "mute", gap: 2, maxWidth: col });
  }
  const afterBillTo = writer.y;

  writer.y = startY;
  writer.text("Issued", 8, "mono", {
    color: "mute",
    gap: 2,
    x: MARGIN + CONTENT_WIDTH / 2,
    maxWidth: col,
  });
  writer.text(model.issued, 11, "regular", {
    gap: 8,
    x: MARGIN + CONTENT_WIDTH / 2,
    maxWidth: col,
  });
  writer.text("Due", 8, "mono", {
    color: "mute",
    gap: 2,
    x: MARGIN + CONTENT_WIDTH / 2,
    maxWidth: col,
  });
  writer.text(model.due, 11, "regular", {
    gap: 8,
    x: MARGIN + CONTENT_WIDTH / 2,
    maxWidth: col,
  });
  writer.text("Status", 8, "mono", {
    color: "mute",
    gap: 2,
    x: MARGIN + CONTENT_WIDTH / 2,
    maxWidth: col,
  });
  writer.text(model.statusLabel, 11, "regular", {
    gap: 4,
    x: MARGIN + CONTENT_WIDTH / 2,
    maxWidth: col,
  });
  writer.y = Math.min(afterBillTo, writer.y) - 8;
  writer.hairline();

  writer.text("Description", 8, "mono", { color: "mute", gap: 0, maxWidth: CONTENT_WIDTH - 90 });
  writer.y += 10;
  writer.text("Amount", 8, "mono", {
    color: "mute",
    gap: 6,
    align: "right",
  });
  writer.hairline();

  for (const item of model.lineItems) {
    writer.ensure(20);
    const amountWidth = writer.widthOf(item.amount, 11, "regular");
    const qty = item.quantity ? `${item.quantity} x ` : "";
    const lines = wrap(
      `${qty}${item.description}`,
      writer.fontOf("regular"),
      11,
      CONTENT_WIDTH - amountWidth - 16,
    );
    const top = writer.y;
    writer.texts.push({
      page: writer.pageCount - 1,
      text: item.amount,
      x: PAGE_WIDTH - MARGIN - amountWidth,
      y: top - 11,
      size: 11,
      width: amountWidth,
      height: 11,
      font: "regular",
      color: "ink",
    });
    writer.y = top;
    for (const line of lines) {
      writer.text(line, 11, "regular", {
        gap: 2,
        maxWidth: CONTENT_WIDTH - amountWidth - 16,
      });
    }
    writer.spacer(6);
  }
  writer.hairline();
  writer.rightLabel("Subtotal", model.subtotal);
  if (model.discount) writer.rightLabel("Discount", model.discount);
  writer.rightLabel("Total", model.total, 12);
  writer.rightLabel("Amount paid", model.amountPaid);
  writer.rightLabel("Balance due", model.balanceDue, 12);
  if (model.notes) {
    writer.spacer(8);
    writer.pair("Note", model.notes);
  }
}

export function billingPdfText(placement: BillingPdfPlacement): string {
  return placement.texts.map((text) => text.text).join("\n");
}

export function billingPdfFilename(kind: "receipt" | "invoice", code: string): string {
  const safe = code.replace(/[^A-Z0-9-]/gi, "");
  return `${safe || kind}.pdf`;
}

export async function composeReceiptPdf(receipt: Receipt): Promise<{
  bytes: Uint8Array;
  placement: BillingPdfPlacement;
}> {
  const model = buildReceiptViewModel(receipt);
  const pdf = await PDFDocument.create();
  const fonts = await fontsFor(pdf);
  const writer = new PageWriter(fonts);
  writeReceipt(writer, model);
  drawPlacement(pdf, fonts, writer);
  const title = `${model.gymName} receipt ${model.receiptCode}`.trim();
  pdf.setTitle(title);
  const bytes = await pdf.save();
  return {
    bytes,
    placement: {
      pageCount: writer.pageCount,
      texts: writer.texts,
      lines: writer.lines,
      title,
    },
  };
}

export async function composeInvoicePdf(invoice: Invoice): Promise<{
  bytes: Uint8Array;
  placement: BillingPdfPlacement;
}> {
  const model = buildInvoiceViewModel(invoice);
  const pdf = await PDFDocument.create();
  const fonts = await fontsFor(pdf);
  const writer = new PageWriter(fonts);
  writeInvoice(writer, model);
  drawPlacement(pdf, fonts, writer);
  const title = `${model.gymName} invoice ${model.invoiceNumber}`.trim();
  pdf.setTitle(title);
  const bytes = await pdf.save();
  return {
    bytes,
    placement: {
      pageCount: writer.pageCount,
      texts: writer.texts,
      lines: writer.lines,
      title,
    },
  };
}

export function downloadPdf(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function receiptPdfFilename(receipt: Receipt): string {
  return billingPdfFilename(
    "receipt",
    formatReceiptCode(receipt.receipt_code || receipt.receipt_id),
  );
}

export function invoicePdfFilename(invoice: Invoice): string {
  return billingPdfFilename("invoice", formatInvoiceNumber(invoice.invoice_number));
}
