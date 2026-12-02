import { errorResponse, HttpError } from "@/lib/auth";
import { db } from "@/lib/db";
import { isUuid, user } from "@/lib/http";
import { renderReportPdf } from "@/lib/pdf";
import type { ReportBody } from "@/lib/agents/types";

/** :id is the investigation id. ?format=pdf returns the PDF. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const owner = await user("report-get");
    const { id } = await params;
    if (!isUuid(id)) throw new HttpError(400, "Invalid id");
    const { rows } = await db().query(
      "SELECT r.body FROM reports r JOIN investigations i ON i.id=r.investigation_id WHERE i.id=$1 AND i.owner=$2 AND i.status='completed'", [id, owner]);
    if (!rows[0]) throw new HttpError(404, "Report not found");
    const body = rows[0].body as ReportBody;
    if (new URL(req.url).searchParams.get("format") === "pdf") {
      const pdf = await renderReportPdf(body);
      return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="verinas-${id}.pdf"` } });
    }
    return Response.json(body);
  } catch (e) { return errorResponse(e); }
}
