"use client";
import type { ReactNode } from "react";
import { SolanaProviders } from "./wallet";

export function Providers({ children }: { children: ReactNode }) {
  return <SolanaProviders>{children}</SolanaProviders>;
}
