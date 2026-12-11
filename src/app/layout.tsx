import type { Metadata, Viewport } from "next";
import {
  Atkinson_Hyperlegible_Next,
  IBM_Plex_Mono,
  Inter,
  Literata,
  Playfair_Display,
  Source_Sans_3,
} from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import { THEME_INIT_SCRIPT } from "@/components/theme-script";
import "./globals.css";

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  display: "swap",
});

const sourceSans = Source_Sans_3({
  variable: "--font-source-sans",
  subsets: ["latin"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

// Alternative font styles (Settings > Font). Not preloaded: the browser fetches one only once it is chosen.
const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

const atkinson = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  adjustFontFallback: false,
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

const fontVariables = [playfair, sourceSans, plexMono, literata, inter, atkinson].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  title: "Catholica",
  description: "A personal companion for the Mass.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Lets env(safe-area-inset-*) report the home-indicator area so the tab bar can clear it.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${fontVariables} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
