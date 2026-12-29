import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export async function middleware(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  const isProtected = request.nextUrl.pathname.startsWith("/dashboard") || 
                      request.nextUrl.pathname.startsWith("/admin") || 
                      request.nextUrl.pathname.startsWith("/autos/nuevo");

  if (isProtected && !session) {
    const url = new URL("/login", request.url);
    url.searchParams.set("redirectTo", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}
export const config = { matcher: ["/dashboard/:path*", "/admin/:path*", "/autos/:path*"] };