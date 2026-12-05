import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, verifyToken } from "@/lib/session";

const PUBLIC_PATHS = ["/login", "/signup", "/welcome"];

// First gate: every page except the public ones needs a valid signed session.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();

  const token = req.cookies.get(COOKIE_NAME)?.value;
  const secret = process.env.SESSION_SECRET;
  const session = token && secret ? await verifyToken(token, secret) : null;

  if (!session) {
    const url = req.nextUrl.clone();
    // Visitors who open the site's front page see the landing page; everything else goes to sign-in.
    url.pathname = pathname === "/" ? "/welcome" : "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
