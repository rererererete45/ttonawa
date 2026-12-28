import type { NextRequest } from "next/server";
import NextAuth from "next-auth";
import { getAuthOptions } from "@/lib/auth/options";
import { getAuthSetupMessage } from "@/lib/env";

async function handler(
  request: NextRequest,
  context: RouteContext<"/api/auth/[...nextauth]">,
): Promise<Response> {
  const setupMessage = getAuthSetupMessage();
  if (setupMessage) {
    return Response.json({ error: setupMessage }, { status: 503 });
  }
  return NextAuth(request, context, getAuthOptions());
}

export { handler as GET, handler as POST };
