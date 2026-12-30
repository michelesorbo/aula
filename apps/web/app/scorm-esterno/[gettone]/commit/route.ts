// Progressi del contenuto dall'origine separata.
import { tentativoEsterno } from "@/lib/scorm-esterno";
import { esitoCommit, riceviCommit } from "@/lib/scorm-tentativo";

export async function POST(request: Request, { params }: { params: Promise<{ gettone: string }> }): Promise<Response> {
  const tentativo = await tentativoEsterno(request, (await params).gettone);
  return tentativo ? riceviCommit(request, tentativo.id) : esitoCommit(false, 404);
}
