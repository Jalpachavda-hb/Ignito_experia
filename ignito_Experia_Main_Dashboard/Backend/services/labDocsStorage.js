// Storage for Owner-uploaded supporting lab documents (PDF guides, manuals, ...).
//
//  - S3 (preferred, used when LAB_DOCS_S3_BUCKET is set): private objects under
//    LAB_DOCS_S3_PREFIX (default "lab-details/"), server-side encrypted. Credentials come from the
//    standard AWS chain (instance role / env); nothing is exposed to browsers.
//  - Local (fallback, the same disk the existing logo upload uses): LAB_DOCS_LOCAL_DIR, default
//    Backend/private_storage/lab-docs. This folder is NOT served statically (unlike /uploads).
//
// Files are never served by URL. Owners download through the authenticated owner API; students
// and tenant admins through the student API, which fetches the bytes over the internal API.
// Lab documents never go to ECS workspace storage.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LOCAL_ROOT = path.resolve(__dirname, "../private_storage/lab-docs");

const streamToBuffer = async (body) => {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (typeof body.transformToByteArray === "function") return Buffer.from(await body.transformToByteArray());
  const chunks = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
};

/** Object key for one stored file. Only server-generated ids are used (no user input). */
export const storageKeyFor = (labDbId, fileId, ext) => {
  const lab = String(labDbId).replace(/[^0-9]/g, "");
  const id = String(fileId).replace(/[^a-zA-Z0-9-]/g, "");
  const suffix = /^\.[a-z0-9]{1,8}$/i.test(ext || "") ? ext.toLowerCase() : "";
  if (!lab || !id) throw new Error("Invalid storage key parts");
  return `lab-${lab}/${id}${suffix}`;
};

export function createLocalStorage(root = process.env.LAB_DOCS_LOCAL_DIR || DEFAULT_LOCAL_ROOT) {
  const base = path.resolve(root);
  const resolveKey = (key) => {
    const full = path.resolve(base, key);
    if (full !== base && !full.startsWith(base + path.sep)) throw new Error("Storage key escapes the storage root");
    return full;
  };
  return {
    driver: "local",
    async put(key, buffer) {
      const full = resolveKey(key);
      await fs.promises.mkdir(path.dirname(full), { recursive: true });
      // Write to a temp file and rename, so a reader never sees a half-written document.
      const tmp = `${full}.${process.pid}.${Date.now()}.tmp`;
      await fs.promises.writeFile(tmp, buffer, { mode: 0o600 });
      await fs.promises.rename(tmp, full);
    },
    async get(key) {
      try {
        return await fs.promises.readFile(resolveKey(key));
      } catch (err) {
        if (err.code === "ENOENT") return null;
        throw err;
      }
    },
    async remove(key) {
      await fs.promises.rm(resolveKey(key), { force: true });
    },
  };
}

export function createS3Storage({ bucket, prefix = "lab-details/", client, commands }) {
  if (!bucket) throw new Error("LAB_DOCS_S3_BUCKET is not set");
  const objectKey = (key) => `${prefix.replace(/\/*$/, "/")}${key}`;
  let sdk = commands ? Promise.resolve(commands) : null;
  const loadSdk = () => (sdk ||= import("@aws-sdk/client-s3"));
  let s3 = client || null;
  const getClient = async () => {
    if (s3) return s3;
    const { S3Client } = await loadSdk();
    s3 = new S3Client({ region: process.env.LAB_DOCS_S3_REGION || process.env.AWS_REGION || "ap-south-1" });
    return s3;
  };
  return {
    driver: "s3",
    async put(key, buffer, contentType) {
      const { PutObjectCommand } = await loadSdk();
      await (await getClient()).send(new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey(key),
        Body: buffer,
        ContentType: contentType,
        ServerSideEncryption: "AES256",
      }));
    },
    async get(key) {
      const { GetObjectCommand } = await loadSdk();
      try {
        const res = await (await getClient()).send(new GetObjectCommand({ Bucket: bucket, Key: objectKey(key) }));
        return await streamToBuffer(res.Body);
      } catch (err) {
        if (err?.name === "NoSuchKey" || err?.$metadata?.httpStatusCode === 404) return null;
        throw err;
      }
    },
    async remove(key) {
      const { DeleteObjectCommand } = await loadSdk();
      await (await getClient()).send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey(key) }));
    },
  };
}

let defaultStorages = null;

/** Storage for a driver name ("s3" | "local"); new uploads use the configured default. */
export function getLabDocsStorage(driver) {
  if (!defaultStorages) {
    defaultStorages = { local: createLocalStorage() };
    if (process.env.LAB_DOCS_S3_BUCKET) {
      defaultStorages.s3 = createS3Storage({
        bucket: process.env.LAB_DOCS_S3_BUCKET,
        prefix: process.env.LAB_DOCS_S3_PREFIX || "lab-details/",
      });
    }
  }
  const wanted = driver || (defaultStorages.s3 ? "s3" : "local");
  const storage = defaultStorages[wanted];
  if (!storage) throw new Error(`Lab document storage "${wanted}" is not configured on this server`);
  return storage;
}

/** Tests only. */
export function setLabDocsStorageForTests(storages) {
  defaultStorages = storages;
}
