import type { Metadata, Viewport } from "next";
import { getRequestLanguage } from "@/lib/i18n-server";
import "./globals.css";

export const metadata: Metadata = {
  title: "ExamType",
  description: "A locked typing space for paper exams.",
  applicationName: "ExamType",
  icons: { icon: "/app-icon/192", apple: "/app-icon/192" },
};

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await getRequestLanguage();
  return (
    <html lang={lang}>
      <body className="min-h-screen bg-white text-slate-900 antialiased">{children}</body>
    </html>
  );
}
