import { ImagePlus } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";

export function FileUploadLabel({
  role,
  labelFor,
  className,
  setIsDragging,
  isDragging,
  validateAndAddFiles,
}: {
  role: string;
  labelFor: string;
  className?: string;
  setIsDragging: Dispatch<SetStateAction<boolean>>;
  isDragging: boolean;
  validateAndAddFiles: (e: FileList) => void;
}) {
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        validateAndAddFiles(e.dataTransfer.files);
      }}
      htmlFor={labelFor}
      role={role}
      aria-roledescription={role}
      className={`flex cursor-pointer select-none flex-col items-center justify-center rounded-xl border-2 border-dashed p-3 text-center transition-colors ${className ?? ""} ${
        isDragging
          ? "border-primary bg-primary/10"
          : "border-border hover:border-primary/50 hover:bg-muted/50"
      }`}
    >
      <ImagePlus className="mb-2 size-5 text-muted-foreground" />

      <span className="text-xs leading-snug text-muted-foreground">
        Drag &amp; drop or{" "}
        <span className="block font-medium text-primary hover:underline">
          attach media
        </span>
      </span>
    </label>
  );
}
