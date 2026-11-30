import fsp from "node:fs/promises";
import { PDFParse } from "pdf-parse";
import { updateUploadJob } from "./job-store";
import { getPdfPageCount } from "./pdf-tools";
import type { UploadInput } from "./types";

export async function processPdf(
  input: UploadInput,
  jobId: string,
): Promise<void> {
  updateUploadJob(jobId, {
    status: "inspecting",
    progressMessage: "Checking PDF.",
  });

  await getPdfPageCount(input.tempUploadPath);

  // const mediaHash = await sha256File(input.tempUploadPath);

  // const existingProject = await findDuplicateProjectAsset(
  //   input.userId,
  //   mediaHash,
  // );

  // if (existingProject) {
  //   updateUploadJob(jobId, {
  //     status: "completed",
  //     progressMessage: "Duplicate PDF detected.",
  //     result: {
  //       projectAssetId: existingProject.id,
  //       duplicate: true,
  //       durationSeconds: 0,
  //       title: input.originalFilename,
  //     },
  //   });

  //   return;
  // }

  const buffer = await fsp.readFile(input.tempUploadPath);
  const parser = new PDFParse({ data: buffer });
  try {
    await parser.getText();
  } finally {
    await parser.destroy().catch(() => {});
  }
  try {
    updateUploadJob(jobId, {
      status: "completed",
      progressMessage: "PDF uploaded successfully.",
      result: {
        duplicate: false,
        durationSeconds: 0,
        title: input.originalFilename,
      },
    });
  } catch (error) {
    throw error;
  }
}
