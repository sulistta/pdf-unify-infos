import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const artifactDirectory = path.join("/tmp", "pdf-unify-infos-artifacts");
const artifactTtlMs = 1000 * 60 * 60 * 6;

interface ArtifactMetadata {
  fileName: string;
  createdAt: number;
}

function getArtifactPaths(token: string) {
  return {
    pdfPath: path.join(artifactDirectory, `${token}.pdf`),
    metadataPath: path.join(artifactDirectory, `${token}.json`),
  };
}

async function ensureArtifactDirectory() {
  await mkdir(artifactDirectory, { recursive: true });
}

async function cleanupExpiredArtifacts() {
  await ensureArtifactDirectory();

  const now = Date.now();
  const entries = await readdir(artifactDirectory, { withFileTypes: true });

  await Promise.all(
    entries.map(async (entry) => {
      if (!entry.isFile()) {
        return;
      }

      const absolutePath = path.join(artifactDirectory, entry.name);
      const fileStats = await stat(absolutePath);

      if (now - fileStats.mtimeMs <= artifactTtlMs) {
        return;
      }

      await unlink(absolutePath).catch(() => undefined);
    }),
  );
}

export async function createPdfArtifact(bytes: Uint8Array, fileName: string) {
  await cleanupExpiredArtifacts();

  const token = randomUUID();
  const { metadataPath, pdfPath } = getArtifactPaths(token);
  const metadata: ArtifactMetadata = {
    fileName,
    createdAt: Date.now(),
  };

  await Promise.all([
    writeFile(pdfPath, bytes),
    writeFile(metadataPath, JSON.stringify(metadata), "utf8"),
  ]);

  return token;
}

export async function readPdfArtifact(token: string) {
  if (!/^[a-f0-9-]{36}$/iu.test(token)) {
    return null;
  }

  const { metadataPath, pdfPath } = getArtifactPaths(token);

  try {
    const [bytes, metadataContent] = await Promise.all([
      readFile(pdfPath),
      readFile(metadataPath, "utf8"),
    ]);
    const metadata = JSON.parse(metadataContent) as ArtifactMetadata;

    return {
      bytes: new Uint8Array(bytes),
      fileName: metadata.fileName,
    };
  } catch {
    return null;
  }
}
