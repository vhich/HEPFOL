import { updateUploadJob } from "./job-store";
import type { UploadInput } from "./types";

export async function processImage(
  input: UploadInput,
  jobId: string,
): Promise<void> {
  try {
    updateUploadJob(jobId, {
      status: "completed",
      progressMessage: "Image uploaded successfully.",
      result: {
        // projectAssetId: project.id,
        duplicate: false,
        durationSeconds: 0,
        title: input.originalFilename,
      },
    });
  } catch (error) {
    throw error;
  }
}
