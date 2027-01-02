"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import { emParts, textFor, type SheetTexts, type TextKey } from "@/lib/texts";

/** The sheet's Texts tab (config.texts), shared by every section. */
const TextsContext = createContext<SheetTexts | undefined>(undefined);

export function TextsProvider({ texts, children }: { texts: SheetTexts | undefined; children: ReactNode }) {
  return <TextsContext.Provider value={texts}>{children}</TextsContext.Provider>;
}

/** `t("rates.title")` → the owner's text, the default, or "" (hidden). */
export function useText() {
  const texts = useContext(TextsContext);
  return useCallback((key: TextKey) => textFor(texts, key), [texts]);
}

/** A title with `*word*` drawn orange (SectionTitle styles `em`). */
export function Em({ text }: { text: string }) {
  return (
    <>
      {emParts(text).map((p, i) => (p.em ? <em key={i}>{p.text}</em> : <span key={i}>{p.text}</span>))}
    </>
  );
}
