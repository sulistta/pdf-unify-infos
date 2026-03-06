import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PDF Unify Infos",
  description:
    "Cruze um catálogo PDF com uma planilha XLSX, aplique preços por SKU e gere um novo PDF com tradução local opcional para pt-BR.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
