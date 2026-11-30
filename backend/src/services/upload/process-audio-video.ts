import { removeLocalFiles } from "./file-utils";
import { updateUploadJob } from "./job-store";
import { extractAudio, inspectDuration } from "./media-tools";
import type { UploadInput } from "./types";

export async function processAudioVideo(
  input: UploadInput,
  jobId: string,
): Promise<void> {
  const outputAudioPath = `${input.tempUploadPath}.processed.mp3`;

  try {
    updateUploadJob(jobId, {
      status: "inspecting",
      progressMessage: "Checking media duration.",
    });

    const durationSeconds = await inspectDuration(input.tempUploadPath);

    updateUploadJob(jobId, {
      status: "converting",
      progressMessage: "Extracting audio.",
    });

    await extractAudio(input.tempUploadPath, outputAudioPath, durationSeconds);

    try {
      updateUploadJob(jobId, {
        status: "completed",
        progressMessage: "Upload complete.",
        result: {
          // projectAssetId,
          duplicate: false,
          durationSeconds,
          title: input.originalFilename,
        },
      });
    } catch (error) {
      throw error;
    }
  } finally {
    // FFmpeg creates a second local file. Always delete it, including on errors.
    await removeLocalFiles(outputAudioPath);
  }
}
