import { cn } from "@/lib/utils";
import { AppProviders } from "@/providers/AppProviders";
import { scrollBarThin } from "@/utils/general_styles";
import type { Metadata } from "next";
import { Fredoka, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-fredoka",
});

export const metadata: Metadata = {
  title: "Hepfol — Repurpose once, publish everywhere",
  description:
    "Turn one recording into platform-native posts for LinkedIn, X, Instagram, TikTok, Facebook and Threads.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full antialiased",
        inter.variable,
        jetbrainsMono.variable,
        fredoka.variable,
      )}
    >
      <body className={cn("min-h-full flex flex-col", scrollBarThin)}>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
