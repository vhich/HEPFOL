import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const TEMP_ROOT = path.join(os.tmpdir(), "hepfol-uploads");

/**
 * Creates a restricted per-user, per-job temporary directory so temporary files
 * from different users never share a directory namespace.
 */
export async function createUserTempDir(
  userId: string,
  scope: string,
): Promise<string> {
  const safeUserDir = userId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  const safeScope = scope.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32);
  const uniqueId = crypto.randomBytes(12).toString("hex");
  const dirPath = path.join(TEMP_ROOT, safeUserDir, `${safeScope}-${uniqueId}`);

  await fs.mkdir(dirPath, { recursive: true, mode: 0o700 });
  return dirPath;
}

/** Reads leading bytes from disk for magic-signature inspection without loading the full file. */
export async function readMagicHeader(
  filePath: string,
  byteCount = 16,
): Promise<Buffer> {
  const handle = await fs.open(filePath, "r");
  try {
    const buffer = Buffer.alloc(byteCount);
    const { bytesRead } = await handle.read(buffer, 0, byteCount, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * Hashes the file incrementally instead of loading the whole file into RAM.
 * This is important because uploads can be tens of megabytes or larger.
 */
export async function sha256File(filePath: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  const handle = await fs.open(filePath, "r");

  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024); // 1 MiB working buffer.

    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
    }

    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

/** Best-effort cleanup; failure to remove a temporary file must not hide the original error. */
export async function removeLocalFiles(
  ...files: Array<string | undefined>
): Promise<void> {
  await Promise.all(
    files
      .filter((file): file is string => Boolean(file))
      .map((file) => fs.rm(file, { force: true }).catch(() => {})),
  );
}

/** Best-effort recursive removal for isolated job temporary directories. */
export async function removeDirectory(dirPath: string | undefined): Promise<void> {
  if (!dirPath) return;
  await fs.rm(dirPath, { recursive: true, force: true }).catch(() => {});
}
