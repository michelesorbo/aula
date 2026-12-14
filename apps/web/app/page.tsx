import { redirect } from "next/navigation";
import { leggiSessione } from "@/lib/sessione";

export default async function Home() {
  const sessione = await leggiSessione();
  if (!sessione) redirect("/accesso");
  redirect(sessione.ruolo === "allievo" ? "/corsi" : "/edizioni");
}
