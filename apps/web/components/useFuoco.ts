"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Negli editor, dopo aver aggiunto o tolto un blocco: porta il fuoco su
 * `#blocco-<id>`, o sul suo primo campo. Senza, chi usa la tastiera o uno
 * screen reader resta su un pulsante sparito e riparte dall'inizio della pagina.
 */
export function useFuoco(blocchi: unknown): (id: string | undefined, sulCampo?: boolean) => void {
  const prossimo = useRef<{ id: string | undefined; sulCampo: boolean } | null>(null);
  useEffect(() => {
    if (!prossimo.current) return;
    const { id, sulCampo } = prossimo.current;
    prossimo.current = null;
    const blocco = document.getElementById(id === undefined ? "aggiungi-blocco" : `blocco-${id}`);
    ((sulCampo && blocco?.querySelector<HTMLElement>("div input, div textarea, div select")) || blocco)?.focus();
  }, [blocchi]);
  return (id, sulCampo = false) => {
    prossimo.current = { id, sulCampo };
  };
}

/** Se cambiando `valore` è sparito l'elemento con il fuoco, lo porta sul primo comando del riquadro. */
export function useFuocoPerso<T extends HTMLElement>(valore: unknown): RefObject<T | null> {
  const riquadro = useRef<T>(null);
  const prima = useRef(valore);
  useEffect(() => {
    if (prima.current === valore) return;
    prima.current = valore;
    if (document.activeElement === document.body) riquadro.current?.querySelector<HTMLElement>("button, input")?.focus();
  }, [valore]);
  return riquadro;
}
