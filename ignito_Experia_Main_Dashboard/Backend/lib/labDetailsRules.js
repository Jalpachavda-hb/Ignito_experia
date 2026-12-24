// Validation and sanitisation rules for Owner-managed lab details (short description, detailed
// Markdown content, supporting files). Pure functions: covered by test/labDetailsRules.test.mjs.
import path from "path";

export const SHORT_DESCRIPTION_MAX = Number(process.env.LAB_SHORT_DESCRIPTION_MAX || 1000);
export const DETAILS_CONTENT_MAX = Number(process.env.LAB_DETAILS_CONTENT_MAX || 50000);
export const LAB_DOC_MAX_BYTES = Number(process.env.LAB_DOCS_MAX_FILE_MB || 20) * 1024 * 1024;
export const LAB_DOC_MAX_FILES_PER_LAB = Number(process.env.LAB_DOCS_MAX_FILES_PER_LAB || 10);
export const LAB_DOC_MAX_FILES_PER_REQUEST = 5;

export class ValidationError extends Error {
  constructor(message, code = "VALIDATION_ERROR", statusCode = 400) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

// Real HTML element names. Only these are stripped from Markdown, so code such as
// `List<int>` or `Dictionary<string, int>` in the content is kept as written.
const HTML_ELEMENTS = new Set((
  "a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption " +
  "cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset " +
  "figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hr html i iframe img " +
  "input ins kbd label legend li link main map mark meta meter nav noscript object ol optgroup option " +
  "output p param picture pre progress q rp rt ruby s samp script section select slot small source " +
  "span strong style sub summary sup svg table tbody td template textarea tfoot th thead time title " +
  "tr track u ul var video wbr math base marquee applet"
).split(/\s+/));

// Control characters except tab and newline.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const stripHtml = (text) =>
  text
    .replace(/<!--[\s\S]*?-->/g, "")
    // Content of executable / styling elements is removed together with the tags.
    .replace(/<\s*(script|style|iframe|object|embed|template|noscript)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\/?\s*([a-zA-Z][a-zA-Z0-9-]*)(\s[^<>]*)?\/?>/g, (tag, name) =>
      HTML_ELEMENTS.has(String(name).toLowerCase()) ? "" : tag,
    );

const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

// [text](url): links with any other scheme (javascript:, data:, vbscript:, relative paths) keep
// only their text. The renderers also refuse such links; this keeps them out of storage.
const neutraliseLinks = (text) =>
  text.replace(/\[([^\]\n]*)\]\(\s*([^)\s]*)(\s+"[^"\n]*")?\s*\)/g, (match, label, url) =>
    SAFE_LINK.test(url) ? match : label,
  );

const normaliseText = (value) =>
  String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "");

/** Short description shown on lab cards: plain text, no HTML, single paragraph-ish. */
export function sanitizeShortDescription(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new ValidationError("shortDescription must be text");
  const clean = stripHtml(normaliseText(value)).replace(/<[^>]*>/g, "").trim();
  if (clean.length > SHORT_DESCRIPTION_MAX) {
    throw new ValidationError(`Short description must be at most ${SHORT_DESCRIPTION_MAX} characters`);
  }
  return clean;
}

/** Detailed lab content: Markdown. HTML elements are removed, unsafe link schemes neutralised. */
export function sanitizeDetailsContent(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new ValidationError("detailsContent must be text");
  const clean = neutraliseLinks(stripHtml(normaliseText(value))).trim();
  if (clean.length > DETAILS_CONTENT_MAX) {
    throw new ValidationError(`Lab details must be at most ${DETAILS_CONTENT_MAX} characters`);
  }
  return clean;
}

// Allowed supporting-file types. The type is decided from the extension and confirmed from the
// file's first bytes; the browser-supplied MIME type is never trusted.
const ZIP = [0x50, 0x4b, 0x03, 0x04];
export const LAB_DOC_TYPES = {
  ".pdf": { mime: "application/pdf", magic: [[0x25, 0x50, 0x44, 0x46, 0x2d]] }, // %PDF-
  ".docx": { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: [ZIP] },
  ".pptx": { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", magic: [ZIP] },
  ".xlsx": { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: [ZIP] },
  ".png": { mime: "image/png", magic: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]] },
  ".jpg": { mime: "image/jpeg", magic: [[0xff, 0xd8, 0xff]] },
  ".jpeg": { mime: "image/jpeg", magic: [[0xff, 0xd8, 0xff]] },
  ".txt": { mime: "text/plain; charset=utf-8", text: true },
  ".md": { mime: "text/markdown; charset=utf-8", text: true },
};
export const LAB_DOC_EXTENSIONS = Object.keys(LAB_DOC_TYPES);

const startsWith = (buffer, bytes) => bytes.every((b, i) => buffer[i] === b);

const isUtf8Text = (buffer) => {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
};

/** Display name stored for a file: no directories, no control or path characters. */
export function sanitizeFileName(originalName) {
  const base = path.basename(String(originalName || "").replace(/\\/g, "/"));
  const clean = base
    .replace(CONTROL_CHARS, "")
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_")
    .replace(/^\.+/, "")
    .trim();
  if (!clean) return "";
  if (clean.length <= 200) return clean;
  const ext = path.extname(clean).slice(0, 10);
  return clean.slice(0, 200 - ext.length) + ext;
}

/**
 * Validates one uploaded supporting file ({ originalname, buffer, size }).
 * Returns { name, ext, mimeType, size }; throws ValidationError otherwise.
 */
export function validateLabDocument(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) throw new ValidationError("No file uploaded");
  const name = sanitizeFileName(file.originalname);
  if (!name) throw new ValidationError("The file name is not valid");
  const ext = path.extname(name).toLowerCase();
  const type = LAB_DOC_TYPES[ext];
  if (!type) {
    throw new ValidationError(
      `File type not allowed (${ext || "no extension"}). Allowed: ${LAB_DOC_EXTENSIONS.join(", ")}`,
      "FILE_TYPE_NOT_ALLOWED",
    );
  }
  const size = file.buffer.length;
  if (size === 0) throw new ValidationError(`${name} is empty`, "FILE_EMPTY");
  if (size > LAB_DOC_MAX_BYTES) {
    throw new ValidationError(
      `${name} is larger than ${Math.round(LAB_DOC_MAX_BYTES / 1024 / 1024)} MB`,
      "FILE_TOO_LARGE",
      413,
    );
  }
  const contentMatches = type.text
    ? isUtf8Text(file.buffer)
    : type.magic.some((bytes) => startsWith(file.buffer, bytes));
  if (!contentMatches) {
    throw new ValidationError(`${name} does not look like a valid ${ext} file`, "FILE_CONTENT_MISMATCH");
  }
  return { name, ext, mimeType: type.mime, size };
}

/** Content-Disposition value safe for any file name (RFC 6266 / 5987). */
export function contentDisposition(name, disposition = "attachment") {
  const fallback = String(name || "file").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name || "file")}`;
}

/** Files that browsers may show inline (opened in a new tab); everything else is downloaded. */
export const isInlineViewable = (mimeType) =>
  /^(application\/pdf|image\/png|image\/jpeg|text\/plain|text\/markdown)/i.test(String(mimeType || ""));
