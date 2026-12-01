import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { getLegalCopy } from "./waiver-legal.ts";
import { cropSignaturePng } from "./waiver-png.ts";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const HEADER_TITLE_Y = PAGE_HEIGHT - 38;
const HEADER_SUBTITLE_Y = PAGE_HEIGHT - 52;
const HEADER_RULE_Y = PAGE_HEIGHT - 60;
const CONTENT_TOP = PAGE_HEIGHT - 76;
const CONTENT_BOTTOM = 78;
const FOOTER_RULE_Y = 64;
const FOOTER_TEXT_Y = 48;
const LABEL_WIDTH = 128;
const LABEL_GAP = 12;
const VALUE_WIDTH = CONTENT_WIDTH - LABEL_WIDTH - LABEL_GAP;
const SIGNATURE_BOX_WIDTH = Math.min(360, CONTENT_WIDTH);
const SIGNATURE_BOX_HEIGHT = 96;
const INK = rgb(0, 0, 0);
const GYM_NAME = "Temple Underground";
const DOCUMENT_TITLE = "Health assessment and waiver";
const METADATA_TITLE = "Document metadata";
const METADATA_NOTICE = "Record metadata, optional to print";
const METADATA_EXPLAIN =
  "This page is not part of the signed waiver. Print it only when you need the record details. The preceding pages are the complete document.";
const READING_COPY_NOTE =
  "Reading copy of the signed record. The archived file and audit hash were not changed.";

const LAYOUT_MESSAGE =
  "The signed document could not be assembled completely, so it was not opened.";
const SIGNATURE_MESSAGE =
  "The signature image could not be read, so the document was not opened. Refresh the document link and try again.";
const RECORD_MESSAGE =
  "The signed waiver record could not be loaded, so the document was not opened.";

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

export class WaiverDocumentError extends Error {
  readonly detail?: string;

  constructor(message: string, detail?: string) {
    super(message);
    this.name = "WaiverDocumentError";
    this.detail = detail;
  }
}

export function presentWaiverPdfError(error: unknown): string {
  if (error instanceof DOMException && error.name === "AbortError") return "";
  if (error instanceof WaiverDocumentError) return error.message;
  if (
    error instanceof Error &&
    /^(Unavailable:|Session expired|Your staff role|The API returned|Request timed out|Connection unavailable|Class response)/.test(
      error.message,
    )
  ) {
    return error.message;
  }
  return "The signed document could not be opened. Refresh the document link and try again.";
}

type FontKind = "regular" | "bold";

export type PlacedText = {
  page: number;
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;
  height: number;
  font: FontKind;
  region: "header" | "body" | "footer" | "metadata";
};

export type PlacedImage = {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type WaiverPdfPlacement = {
  pageCount: number;
  contentPageCount: number;
  texts: PlacedText[];
  signature: PlacedImage & { caption: string; box: PlacedImage };
};

type DrawImage = PlacedImage & { png: Uint8Array };
type DrawRect = PlacedImage;
type DrawRule = { page: number; y: number; thickness: number };
type PageKind = "content" | "metadata";

export type WaiverPdfInput = {
  waiverId: string;
  signedAt: string | null;
  locale: string | null;
  contentVersion: string | null;
  documentSha256: string | null;
  fullName: string | null;
  dateOfBirth: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  emergencyName: string | null;
  emergencyRelationship: string | null;
  emergencyPhone: string | null;
  emergencyEmail: string | null;
  medical: Array<{ label: string; value: string }>;
  consent: string | null;
  initials: Array<{ label: string; value: string | null }>;
  signaturePng: Uint8Array;
};

type CalendarDay = { y: number; m: number; d: number };

function calendarDay(value: string | null | undefined): CalendarDay | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function signedDay(value: string | null | undefined): CalendarDay | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return calendarDay(trimmed);
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return calendarDay(trimmed);
  return calendarDay(parsed.toISOString());
}

export function isMinorAtSigning(
  dateOfBirth: string | null | undefined,
  signedAt: string | null | undefined,
): boolean {
  const birth = calendarDay(dateOfBirth);
  const signed = signedDay(signedAt);
  if (!birth || !signed) return false;
  const adult = Date.UTC(birth.y + 18, birth.m - 1, birth.d);
  const signedUtc = Date.UTC(signed.y, signed.m - 1, signed.d);
  return signedUtc < adult;
}

function formatSignedDate(value: string | null | undefined): string | null {
  const day = signedDay(value);
  if (!day) return asText(value);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(Date.UTC(day.y, day.m - 1, day.d)));
}

function utcDay(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

export function waiverRecordPath(signedAt: unknown, offset = 0): string {
  const params = new URLSearchParams({
    sort: "signed_at_utc",
    order: "desc",
    limit: "50",
    offset: String(Math.max(0, offset)),
  });
  const day = utcDay(signedAt);
  if (day) {
    params.set("start", day);
    const end = new Date(`${day}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    params.set("end", end.toISOString().slice(0, 10));
  }
  return `/api/admin/reporting/views/waiver-documents?${params}`;
}

export async function findWaiverRecord(
  read: (path: string) => Promise<{ rows?: Record<string, unknown>[] }>,
  waiverId: string,
  signedAt: unknown,
): Promise<Record<string, unknown>> {
  const dated = await scanWaiverPages(read, waiverId, signedAt);
  if (dated) return dated;
  if (utcDay(signedAt)) {
    const fallback = await scanWaiverPages(read, waiverId, null);
    if (fallback) return fallback;
  }
  throw new WaiverDocumentError(RECORD_MESSAGE);
}

async function scanWaiverPages(
  read: (path: string) => Promise<{ rows?: Record<string, unknown>[] }>,
  waiverId: string,
  signedAt: unknown,
): Promise<Record<string, unknown> | null> {
  for (let page = 0; page < 20; page++) {
    const data = await read(waiverRecordPath(signedAt, page * 50));
    const rows = Array.isArray(data.rows) ? data.rows : [];
    const match = rows.find((row) => String(row.waiver_id ?? "") === waiverId);
    if (match) return match;
    if (rows.length < 50) return null;
  }
  return null;
}

function asText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function yesNo(value: unknown): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "Not recorded";
}

function addressOf(record: Record<string, unknown>): string | null {
  const city = [
    asText(record.participant_city),
    asText(record.participant_state),
    asText(record.participant_zip),
  ]
    .filter(Boolean)
    .join(", ");
  const parts = [asText(record.participant_address_line), city || null].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function injurySummary(record: Record<string, unknown>): string {
  const parts: string[] = [];
  if (record.injuries_knees === true) parts.push("Knees");
  if (record.injuries_lower_back === true) parts.push("Lower back");
  if (record.injuries_neck_shoulders === true) parts.push("Neck and shoulders");
  if (record.injuries_hip_pelvis === true) parts.push("Hip and pelvis");
  if (record.injuries_other_has === true) {
    const details = asText(record.injuries_other_details);
    parts.push(details ? `Other (${details})` : "Other");
  }
  return parts.length ? parts.join(", ") : "Not recorded";
}

export function sourceFromRecord(
  record: Record<string, unknown>,
  extras: {
    signaturePng: Uint8Array;
    locale?: string | null;
    contentVersion?: string | null;
    documentSha256?: string | null;
  },
): WaiverPdfInput {
  const hash = asText(extras.documentSha256);
  return {
    waiverId: String(record.waiver_id ?? ""),
    signedAt: asText(record.signed_at_utc),
    locale: asText(extras.locale) ?? asText(record.locale),
    contentVersion: asText(extras.contentVersion) ?? asText(record.content_version),
    documentSha256: hash && /^[a-fA-F0-9]{32,128}$/.test(hash) ? hash.toLowerCase() : null,
    fullName: asText(record.participant_full_name),
    dateOfBirth: asText(record.participant_date_of_birth),
    email: asText(record.participant_email),
    phone: asText(record.participant_cell_phone) ?? asText(record.participant_home_phone),
    address: addressOf(record),
    emergencyName: asText(record.emergency_contact_name),
    emergencyRelationship: asText(record.emergency_contact_relationship),
    emergencyPhone: asText(record.emergency_contact_phone),
    emergencyEmail: asText(record.emergency_contact_email),
    medical: [
      ["Heart disease", yesNo(record.heart_disease)],
      ["Shortness of breath", yesNo(record.shortness_of_breath)],
      ["High blood pressure", yesNo(record.high_blood_pressure)],
      ["Smoking", yesNo(record.smoking)],
      ["Diabetes", yesNo(record.diabetes)],
      ["Family history", yesNo(record.family_history)],
      ["Workouts", yesNo(record.workouts)],
      ["Medication", yesNo(record.medication)],
      ["Alcohol", yesNo(record.alcohol)],
      ["Last physical", asText(record.last_physical) ?? "Not recorded"],
      ["Exercise restrictions", asText(record.exercise_restriction) ?? "Not recorded"],
      ["Injuries", injurySummary(record)],
      ["Recent injury", yesNo(record.had_recent_injury)],
      ["Injury details", asText(record.injury_details) ?? "Not recorded"],
      ["Physician cleared", yesNo(record.physician_cleared)],
      ["Clearance notes", asText(record.clearance_notes) ?? "Not recorded"],
    ].map(([label, value]) => ({ label, value })),
    consent:
      record.consent_acknowledged === true
        ? "Yes"
        : record.consent_acknowledged === false
          ? "No"
          : null,
    initials: [
      { label: "Risk initials", value: asText(record.initials_risk_assumption) },
      { label: "Release initials", value: asText(record.initials_release) },
      {
        label: "Indemnification initials",
        value: asText(record.initials_indemnification),
      },
      { label: "Media initials", value: asText(record.initials_media_release) },
    ],
    signaturePng: extras.signaturePng,
  };
}

export async function readSignaturePng(
  url: string,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new WaiverDocumentError(SIGNATURE_MESSAGE);
  }
  if (!response.ok) throw new WaiverDocumentError(SIGNATURE_MESSAGE);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50) {
    throw new WaiverDocumentError(SIGNATURE_MESSAGE);
  }
  return bytes;
}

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
      encoded += "?";
    }
  }
  return encoded.replace(/\s+/g, " ").trim();
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  const push = (value: string) => {
    if (value) lines.push(value);
  };
  for (const word of words) {
    let remaining = word;
    while (font.widthOfTextAtSize(remaining, size) > maxWidth) {
      let count = 1;
      while (
        count < remaining.length &&
        font.widthOfTextAtSize(remaining.slice(0, count + 1), size) <= maxWidth
      ) {
        count += 1;
      }
      if (current) {
        push(current);
        current = "";
      }
      push(remaining.slice(0, count));
      remaining = remaining.slice(count);
    }
    const next = current ? `${current} ${remaining}` : remaining;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) current = next;
    else {
      push(current);
      current = remaining;
    }
  }
  push(current);
  return lines.length ? lines : ["Not recorded"];
}

class PageLayout {
  readonly texts: PlacedText[] = [];
  readonly images: DrawImage[] = [];
  readonly rects: DrawRect[] = [];
  readonly rules: DrawRule[] = [];
  private page = 0;
  private baseline = CONTENT_TOP;
  private readonly kinds: PageKind[] = ["content"];
  private readonly regular: PDFFont;
  private readonly bold: PDFFont;

  constructor(regular: PDFFont, bold: PDFFont) {
    this.regular = regular;
    this.bold = bold;
  }

  private face(kind: FontKind): PDFFont {
    return kind === "bold" ? this.bold : this.regular;
  }

  private region(): "body" | "metadata" {
    return this.kinds[this.page] === "metadata" ? "metadata" : "body";
  }

  private place(
    page: number,
    text: string,
    x: number,
    y: number,
    size: number,
    kind: FontKind,
    region: PlacedText["region"],
  ): PlacedText {
    const font = this.face(kind);
    const safe = sanitize(text, font);
    const width = font.widthOfTextAtSize(safe, size);
    if (x < MARGIN - 0.01 || x + width > PAGE_WIDTH - MARGIN + 0.01) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "text outside the content box");
    }
    const run: PlacedText = {
      page,
      text: safe,
      x,
      y,
      size,
      width,
      height: size,
      font: kind,
      region,
    };
    this.texts.push(run);
    return run;
  }

  private breakPage() {
    const next: PageKind = this.kinds[this.page] === "metadata" ? "metadata" : "content";
    this.page += 1;
    this.kinds.push(next);
    this.baseline = CONTENT_TOP;
  }

  private ensureSpace(height: number) {
    if (this.baseline < CONTENT_BOTTOM + height) this.breakPage();
  }

  private line(text: string, size: number, kind: FontKind, leading: number, x = MARGIN) {
    const font = this.face(kind);
    const safe = sanitize(text, font);
    const width = font.widthOfTextAtSize(safe, size);
    if (width > CONTENT_WIDTH + 0.01) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "line wider than the content box");
    }
    this.ensureSpace(size);
    this.place(this.page, safe, x, this.baseline, size, kind, this.region());
    this.baseline -= size + leading;
  }

  paragraph(text: string, size: number, kind: FontKind, leading = 3, after = 8) {
    const font = this.face(kind);
    const safe = sanitize(text, font) || "Not recorded";
    const lines = wrapText(safe, font, size, CONTENT_WIDTH);
    const compact = (value: string) => value.replace(/\s+/g, "");
    if (compact(lines.join("")) !== compact(safe)) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "wrapped text dropped characters");
    }
    for (let index = 0; index < lines.length; index++) {
      this.line(lines[index], size, kind, index === lines.length - 1 ? after : leading);
    }
  }

  heading(text: string, hold = 24) {
    this.ensureSpace(11 + 28 + hold);
    this.baseline -= 12;
    this.line(text, 11, "bold", 5);
    this.rules.push({ page: this.page, y: this.baseline + 3, thickness: 0.5 });
    this.baseline -= 8;
  }

  field(label: string, value: string | null) {
    const labelSize = 8;
    const valueSize = 10;
    const leading = 3;
    const after = 8;
    const labelFont = this.bold;
    const valueFont = this.regular;
    const safeLabel = sanitize(label, labelFont);
    const safeValue = sanitize(value?.trim() || "Not recorded", valueFont);
    const labelLines = wrapText(safeLabel, labelFont, labelSize, LABEL_WIDTH);
    const valueLines = wrapText(safeValue, valueFont, valueSize, VALUE_WIDTH);
    const compact = (value: string) => value.replace(/\s+/g, "");
    if (compact(valueLines.join("")) !== compact(safeValue)) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "wrapped text dropped characters");
    }
    const rows = Math.max(labelLines.length, valueLines.length);
    const rowHeight = valueSize + leading;
    this.ensureSpace(valueSize + (rows - 1) * rowHeight + 2);
    const start = this.baseline;
    for (let index = 0; index < labelLines.length; index++) {
      this.place(
        this.page,
        labelLines[index],
        MARGIN,
        start - index * rowHeight,
        labelSize,
        "bold",
        this.region(),
      );
    }
    for (let index = 0; index < valueLines.length; index++) {
      this.place(
        this.page,
        valueLines[index],
        MARGIN + LABEL_WIDTH + LABEL_GAP,
        start - index * rowHeight,
        valueSize,
        "regular",
        this.region(),
      );
    }
    this.baseline = start - (rows - 1) * rowHeight - valueSize - after;
  }

  signature(caption: string, image: { png: Uint8Array; width: number; height: number }) {
    const size = 11;
    const nameBlock = 70;
    this.ensureSpace(size + 8 + SIGNATURE_BOX_HEIGHT + nameBlock);
    const captionBaseline = this.baseline;
    this.line(caption, size, "bold", 8);
    const boxTop = captionBaseline - size - 8;
    const boxBottom = boxTop - SIGNATURE_BOX_HEIGHT;
    const pad = 8;
    const scale = Math.min(
      (SIGNATURE_BOX_WIDTH - pad * 2) / image.width,
      (SIGNATURE_BOX_HEIGHT - pad * 2) / image.height,
    );
    if (!Number.isFinite(scale) || scale <= 0) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "signature scale");
    }
    const width = image.width * scale;
    const height = image.height * scale;
    const x = MARGIN + (SIGNATURE_BOX_WIDTH - width) / 2;
    const y = boxBottom + (SIGNATURE_BOX_HEIGHT - height) / 2;
    this.rects.push({
      page: this.page,
      x: MARGIN,
      y: boxBottom,
      width: SIGNATURE_BOX_WIDTH,
      height: SIGNATURE_BOX_HEIGHT,
    });
    this.images.push({ page: this.page, png: image.png, x, y, width, height });
    this.baseline = boxBottom - 14;
    return { captionBaseline, boxBottom };
  }

  startMetadataPage() {
    this.page += 1;
    this.kinds.push("metadata");
    this.baseline = CONTENT_TOP;
  }

  decorate(waiverId: string) {
    for (let page = 0; page < this.pageCount; page++) {
      const kind = this.kinds[page];
      const continued = kind === "content" && page > 0;
      const subtitle =
        kind === "metadata"
          ? METADATA_TITLE
          : continued
            ? `${DOCUMENT_TITLE} (continued)`
            : DOCUMENT_TITLE;
      this.place(page, GYM_NAME, MARGIN, HEADER_TITLE_Y, 13, "bold", "header");
      this.place(page, subtitle, MARGIN, HEADER_SUBTITLE_Y, 9, "regular", "header");
      this.rules.push({ page, y: HEADER_RULE_Y, thickness: 1 });
      this.rules.push({ page, y: FOOTER_RULE_Y, thickness: 0.4 });
      const idSize = 7;
      this.place(page, `Waiver ID  ${waiverId}`, MARGIN, FOOTER_TEXT_Y, idSize, "regular", "footer");
      const pageLabel =
        kind === "metadata"
          ? "Optional to print"
          : `Page ${page + 1} of ${this.contentPageCount}`;
      const pageWidth = this.regular.widthOfTextAtSize(pageLabel, idSize);
      this.place(
        page,
        pageLabel,
        PAGE_WIDTH - MARGIN - pageWidth,
        FOOTER_TEXT_Y,
        idSize,
        "regular",
        "footer",
      );
    }
  }

  get pageCount() {
    return this.kinds.length;
  }

  get contentPageCount() {
    return this.kinds.filter((kind) => kind === "content").length;
  }
}

export async function composeWaiverPdf(input: WaiverPdfInput): Promise<{
  bytes: Uint8Array;
  placement: WaiverPdfPlacement;
}> {
  if (!input.waiverId.trim()) throw new WaiverDocumentError(RECORD_MESSAGE);
  const cropped = await cropSignaturePng(input.signaturePng);
  if (!cropped) throw new WaiverDocumentError(SIGNATURE_MESSAGE);

  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const layout = new PageLayout(regular, bold);
  const minor = isMinorAtSigning(input.dateOfBirth, input.signedAt);
  const caption = minor ? "Parent or guardian signature" : "Participant signature";
  const legal = getLegalCopy(input.locale);

  layout.heading("Participant");
  layout.field("Full name", input.fullName);
  layout.field("Date of birth", input.dateOfBirth);
  layout.field("Email", input.email);
  layout.field("Phone", input.phone);
  layout.field("Address", input.address);

  layout.heading("Emergency contact");
  layout.field("Name", input.emergencyName);
  layout.field("Relationship", input.emergencyRelationship);
  layout.field("Phone", input.emergencyPhone);
  layout.field("Email", input.emergencyEmail);

  layout.heading("Health assessment");
  for (const item of input.medical) layout.field(item.label, item.value);

  layout.heading("Waiver terms");
  for (const section of [legal.release, legal.indemnification, legal.media, legal.acknowledgement]) {
    layout.paragraph(section.title, 11, "bold", 2, 6);
    layout.paragraph(section.body, 10, "regular", 3, 10);
  }

  layout.heading("Confirmation");
  layout.field("Terms accepted", input.consent);
  for (const item of input.initials) layout.field(item.label, item.value);

  layout.heading("Signature", 8 + SIGNATURE_BOX_HEIGHT + 70);
  if (minor) {
    layout.paragraph(
      "Participant was under 18 on the signed date. The stored mark is the parent or guardian signature.",
      10,
      "regular",
      3,
      8,
    );
  }
  layout.signature(caption, cropped);
  layout.field("Signed name", input.fullName);
  layout.field("Date signed", formatSignedDate(input.signedAt));

  layout.startMetadataPage();
  layout.paragraph(METADATA_NOTICE, 11, "bold", 2, 6);
  layout.paragraph(METADATA_EXPLAIN, 9, "regular", 3, 12);
  layout.field("Waiver ID", input.waiverId);
  layout.field("Signed timestamp", input.signedAt);
  layout.field("Content version", input.contentVersion);
  layout.field("Locale", input.locale);
  layout.field("Audit hash", input.documentSha256);
  layout.paragraph(READING_COPY_NOTE, 9, "regular", 3, 8);
  layout.decorate(input.waiverId);

  const signature = layout.images[0];
  const box = layout.rects[0];
  const captionRun = layout.texts.find((text) => text.text === caption && text.region === "body");
  if (!signature || !box || !captionRun || signature.page !== captionRun.page || signature.page !== box.page) {
    throw new WaiverDocumentError(LAYOUT_MESSAGE, "signature separated from its label");
  }
  if (signature.y + signature.height > captionRun.y - 4) {
    throw new WaiverDocumentError(LAYOUT_MESSAGE, "signature overlaps its label");
  }
  if (
    signature.x < box.x ||
    signature.y < box.y ||
    signature.x + signature.width > box.x + box.width + 0.01 ||
    signature.y + signature.height > box.y + box.height + 0.01
  ) {
    throw new WaiverDocumentError(LAYOUT_MESSAGE, "signature outside its box");
  }
  for (const text of layout.texts) {
    if (text.region !== "body" || text.page !== signature.page || text === captionRun) continue;
    const textTop = text.y + text.height;
    const textBottom = text.y - 2;
    const overlaps =
      text.x < signature.x + signature.width &&
      text.x + text.width > signature.x &&
      textBottom < signature.y + signature.height &&
      textTop > signature.y;
    if (overlaps) throw new WaiverDocumentError(LAYOUT_MESSAGE, "signature overlaps document text");
  }
  for (const text of layout.texts) {
    if (text.x < MARGIN - 0.01 || text.x + text.width > PAGE_WIDTH - MARGIN + 0.01) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "text clipped at the page edge");
    }
    if (
      (text.region === "body" || text.region === "metadata") &&
      (text.y < CONTENT_BOTTOM || text.y > CONTENT_TOP)
    ) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "text outside the page body");
    }
    if (text.region === "header" && (text.y < HEADER_RULE_Y || text.y > PAGE_HEIGHT - 24)) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "header outside the header band");
    }
    if (text.region === "footer" && (text.y > CONTENT_BOTTOM || text.y < 24)) {
      throw new WaiverDocumentError(LAYOUT_MESSAGE, "footer outside the footer band");
    }
  }
  const footers = layout.texts.filter((text) => text.region === "footer");
  for (let index = 0; index < footers.length; index++) {
    for (let other = index + 1; other < footers.length; other++) {
      const left = footers[index];
      const right = footers[other];
      if (left.page !== right.page || Math.abs(left.y - right.y) > 1) continue;
      const overlaps =
        left.x < right.x + right.width && left.x + left.width > right.x;
      if (overlaps) throw new WaiverDocumentError(LAYOUT_MESSAGE, "footer overlap");
    }
  }

  for (let index = 0; index < layout.pageCount; index++) pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const embedded = await pdf.embedPng(cropped.png);
  for (const rule of layout.rules) {
    pdf.getPage(rule.page).drawLine({
      start: { x: MARGIN, y: rule.y },
      end: { x: PAGE_WIDTH - MARGIN, y: rule.y },
      thickness: rule.thickness,
      color: INK,
    });
  }
  for (const text of layout.texts) {
    pdf.getPage(text.page).drawText(text.text, {
      x: text.x,
      y: text.y,
      size: text.size,
      font: text.font === "bold" ? bold : regular,
      color: INK,
    });
  }
  pdf.getPage(box.page).drawRectangle({
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    borderWidth: 1,
    borderColor: INK,
    color: rgb(1, 1, 1),
  });
  pdf.getPage(signature.page).drawImage(embedded, {
    x: signature.x,
    y: signature.y,
    width: signature.width,
    height: signature.height,
  });
  pdf.setTitle("Temple Underground health assessment and waiver");

  const bytes = await pdf.save();
  return {
    bytes,
    placement: {
      pageCount: layout.pageCount,
      contentPageCount: layout.contentPageCount,
      texts: layout.texts,
      signature: {
        page: signature.page,
        x: signature.x,
        y: signature.y,
        width: signature.width,
        height: signature.height,
        caption,
        box,
      },
    },
  };
}

export function documentText(placement: WaiverPdfPlacement): string {
  return placement.texts.map((text) => text.text).join("\n");
}

export function documentBodyText(placement: WaiverPdfPlacement): string {
  return placement.texts
    .filter((text) => text.region === "body")
    .map((text) => text.text)
    .join("\n");
}

export function documentMetadataText(placement: WaiverPdfPlacement): string {
  return placement.texts
    .filter((text) => text.region === "metadata")
    .map((text) => text.text)
    .join("\n");
}
