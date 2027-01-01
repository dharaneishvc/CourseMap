import { NextResponse, type NextRequest } from "next/server";
import { rows } from "@/server/db";
import { getEditor } from "@/server/session";
import { contains } from "@/lib/rules";

/** Course suggestions for the editors' "add course" box. */
export async function GET(req: NextRequest) {
  const user = await getEditor();
  if (!user) return NextResponse.json([], { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 50);
  if (q.length < 2) return NextResponse.json([]);
  const list = await rows<{ code: string; title: string; status: string }>(
    `select code, title, status from course where code is not null and (code ilike $1 or title ilike $1) and status <> 'withdrawn'
     order by (code ilike $2) desc, base_code, year desc limit 20`, [contains(q), contains(q).slice(1)]);
  return NextResponse.json(list, { headers: { "Cache-Control": "private, no-store" } });
}
