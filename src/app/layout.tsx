import type { Metadata } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import "./globals.css";

// The firm's website fonts (acuproconsulting.com): Inter for text, Source Serif 4 for page titles.
const inter = Inter({ subsets: ["latin"], variable: "--font-ui" });
const serif = Source_Serif_4({ subsets: ["latin"], weight: ["600"], variable: "--font-head" });

export const metadata: Metadata = { title: "Acupro Practice" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${serif.variable}`}>{children}</body>
    </html>
  );
}
