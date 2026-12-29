// Riceve le conferme di Stripe. Il corpo è input non fidato finché la firma non è
// verificata, e va letto com'è arrivato: riscriverlo cambierebbe la firma.
// Stripe ripete gli eventi e non ne garantisce l'ordine: la registrazione è idempotente.
// Una risposta diversa da 2xx fa riprovare Stripe, quindi un errore nostro resta un 500.
import { firmaStripeValida, gestisciEventoStripe, getDb } from "@/lib/dominio";
import { configStripe } from "@/lib/vendite";

const DIMENSIONE_MASSIMA = 1024 * 1024;

export async function POST(request: Request): Promise<Response> {
  const stripe = configStripe();
  if (!stripe) return new Response("Stripe non è collegato", { status: 503 });

  const corpo = await request.text();
  if (corpo.length > DIMENSIONE_MASSIMA) return new Response("Corpo troppo grande", { status: 413 });
  if (!firmaStripeValida(corpo, request.headers.get("stripe-signature"), stripe.segretoWebhook)) return new Response("Firma non valida", { status: 400 });

  let evento: unknown;
  try {
    evento = JSON.parse(corpo);
  } catch {
    return new Response("Corpo non valido", { status: 400 });
  }
  return Response.json({ esito: await gestisciEventoStripe(evento, await getDb()) });
}
