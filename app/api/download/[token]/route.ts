import { readPdfArtifact } from "@/lib/catalog/artifact-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildContentDisposition(fileName: string) {
  const asciiName = fileName.replace(/[^\x20-\x7E]/g, "_");
  const encodedName = encodeURIComponent(fileName);

  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const artifact = await readPdfArtifact(token);

  if (!artifact) {
    return Response.json({ message: "Arquivo gerado não encontrado." }, { status: 404 });
  }

  return new Response(artifact.bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": buildContentDisposition(artifact.fileName),
      "Content-Length": String(artifact.bytes.byteLength),
      "Cache-Control": "no-store",
    },
  });
}
