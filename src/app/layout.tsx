import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: "Blink Markets: prediction markets you trade inside a post",
  description:
    "Turn any question into a prediction market in 30 seconds and share it as a Solana Blink. People trade YES/NO right from their feed. Powered by the pm-AMM.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Providers>
          <Header />
          <main className="mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">{children}</main>
          <footer className="mx-auto max-w-6xl px-6 pb-10 text-center text-xs text-white/40">
            Solana devnet · test mUSDC only, no real money · markets priced by the{" "}
            <a className="underline" href="https://predict-pm-amm.dev" target="_blank">
              pm-AMM
            </a>{" "}
            · markets are resolved by their creator
          </footer>
        </Providers>
      </body>
    </html>
  );
}
