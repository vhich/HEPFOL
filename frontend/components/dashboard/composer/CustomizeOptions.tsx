"use client";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_ADDITIONAL_INSTRUCTIONS_CHARS } from "@/lib/media-rules";
import {
  LANGUAGE_OPTIONS,
  TONE_OPTIONS,
  useComposerStore,
} from "@/stores/composer-store";

export function CustomizeOptions() {
  const tone = useComposerStore((state) => state.tone);
  const language = useComposerStore((state) => state.language);
  const additionalInstructions = useComposerStore(
    (state) => state.additionalInstructions,
  );
  const setTone = useComposerStore((state) => state.setTone);
  const setLanguage = useComposerStore((state) => state.setLanguage);
  const setAdditionalInstructions = useComposerStore(
    (state) => state.setAdditionalInstructions,
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="composer-tone" className="text-xs text-muted-foreground">
            Tone
          </Label>
          <select
            id="composer-tone"
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary"
          >
            {TONE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label
            htmlFor="composer-language"
            className="text-xs text-muted-foreground"
          >
            Output language
          </Label>
          <select
            id="composer-language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary"
          >
            {LANGUAGE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label
            htmlFor="composer-instructions"
            className="text-xs text-muted-foreground"
          >
            Additional instructions (optional)
          </Label>
          <span className="text-[11px] text-muted-foreground">
            {additionalInstructions.length}/{MAX_ADDITIONAL_INSTRUCTIONS_CHARS}
          </span>
        </div>
        <Textarea
          id="composer-instructions"
          value={additionalInstructions}
          maxLength={MAX_ADDITIONAL_INSTRUCTIONS_CHARS}
          onChange={(e) => setAdditionalInstructions(e.target.value)}
          placeholder="e.g. Include a CTA to subscribe, avoid emojis, keep sentences short..."
          className="min-h-20 resize-none text-sm"
        />
      </div>
    </div>
  );
}
