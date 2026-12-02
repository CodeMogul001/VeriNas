import { currentUser } from "@/lib/auth";
import { getConfig } from "@/lib/config";
export async function GET() {
  const u = await currentUser();
  return Response.json({ address: u, isAdmin: !!u && getConfig().admins.includes(u as `0x${string}`) });
}
