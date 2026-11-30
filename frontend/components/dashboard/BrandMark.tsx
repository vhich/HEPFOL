import { cn } from "@/lib/utils";

/**
 * Wordmark used next to the logo icon. Kept as live text (not an image) so it
 * inherits the current theme colour and stays crisp at every size.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("font-heading font-semibold", className)}>
      Hepfol
      <span className="text-primary">.</span>
    </span>
  );
}
