// Sostituti di next/headers, next/navigation e next/cache per i test: cookie e
// intestazioni si impostano da qui, redirect e notFound diventano errori.
const biscotti = new Map<string, string>();
let intestazioni = new Headers();

export const imposta = {
  cookie: (nome: string, valore: string) => biscotti.set(nome, valore),
  intestazioni: (valori: Record<string, string>) => {
    intestazioni = new Headers(valori);
  },
  azzera: () => {
    biscotti.clear();
    intestazioni = new Headers();
  },
};
export const leggiCookie = (nome: string) => biscotti.get(nome);

export class Rinvio extends Error {
  readonly verso: string;
  constructor(verso: string) {
    super(`redirect ${verso}`);
    this.verso = verso;
  }
}

// next/headers
export const cookies = async () => ({
  get: (nome: string) => (biscotti.has(nome) ? { name: nome, value: biscotti.get(nome)! } : undefined),
  set: (nome: string, valore: string) => void biscotti.set(nome, valore),
  delete: (nome: string) => void biscotti.delete(nome),
});
export const headers = async () => intestazioni;
// next/navigation
export const redirect = (verso: string): never => {
  throw new Rinvio(verso);
};
export const notFound = (): never => {
  throw new Error("NON_TROVATO");
};
// next/cache
export const refresh = () => undefined;
export const revalidatePath = () => undefined;
