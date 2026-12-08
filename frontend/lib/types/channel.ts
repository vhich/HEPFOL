import type { SocialChannel } from "@/lib/api/types";
import type { IconType } from "react-icons";

export type ChannelMeta = {
  id: SocialChannel;
  label: string;
  icon: IconType;
  iconBackground: string;
  iconForeground: string;
  accountKinds: string[];
  maxCharacters: number;
};
