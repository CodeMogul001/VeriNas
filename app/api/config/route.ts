import { publicConfig } from "@/lib/readiness";
export async function GET() { return Response.json(publicConfig()); }
