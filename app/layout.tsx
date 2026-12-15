import "./globals.css";
import AuthGate from "@/components/AuthGate";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Controle de Transporte",
  description: "Solicitação, acompanhamento e conciliação de corridas de táxi e roteirização de fretados",
  icons: { icon: "/logo-v.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <div className="brand-strip" aria-hidden="true" />
        <AuthGate>{children}</AuthGate>
      </body>
    </html>
  );
}
