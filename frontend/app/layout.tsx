import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ subsets: ["latin"] });
export const metadata: Metadata = { title: "The Fund Manager", description: "LGC admin portal" };
export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en"><body className={geist.className}>{children}</body></html>;
}
