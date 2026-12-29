// Qui Stripe riporta l'allievo dopo il pagamento. Arrivarci non prova nulla: si
// chiede l'esito a Stripe, così il corso si apre anche se la conferma firmata tarda.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { controllaPagamento, ErroreUtente, getDb, leggiOrdine } from "@/lib/dominio";
import { richiediRuolo } from "@/lib/sessione";
import { configStripe } from "@/lib/vendite";

export async function GET(_request: Request, { params }: { params: Promise<{ ordineId: string }> }): Promise<Response> {
  const sessione = await richiediRuolo("allievo");
  const db = await getDb();
  const ordine = await leggiOrdine((await params).ordineId, db);
  if (!ordine || ordine.allievo_id !== sessione.id) redirect("/ordini");
  const stripe = configStripe();
  if (stripe && ordine.metodo === "online") {
    try {
      await controllaPagamento(ordine.id, stripe, db);
      revalidatePath("/", "layout");
    } catch (errore) {
      if (!(errore instanceof ErroreUtente)) throw errore;
    }
  }
  redirect(`/ordini/${ordine.id}?ritorno=1`);
}
