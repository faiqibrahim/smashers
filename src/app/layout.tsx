import type { Metadata, Viewport } from "next";
import { Anton, Space_Grotesk, Space_Mono } from "next/font/google";
import { Providers } from "./providers";
import "./globals.css";

const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-anton",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const spaceMono = Space_Mono({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-space-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Smashers Table Tennis Club — Book a table in Wapda Town, Lahore",
  description:
    "Smashers Table Tennis Club, 2nd Floor, 336-K2, Chashma Road, Wapda Town, Lahore. Pro tables, real-time online booking, a weekend ranking league and coached group training. Call +92 370 7350426.",
  applicationName: "Smashers",
  // Installed as an app (manifest.ts): full screen with the Smashers name on iPhone too.
  appleWebApp: { capable: true, title: "Smashers", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0c",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${spaceGrotesk.variable} ${spaceMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
