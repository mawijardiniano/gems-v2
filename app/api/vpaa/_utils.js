import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireRole } from "@/data/lib/auth";
import { rateLimiters } from "@/data/lib/rateLimit";
import { VpaaInputError, parseTerm } from "@/data/lib/vpaaStudents";
import { SpecialCategoryInputError } from "@/data/lib/specialCategories";

/* Shared by every /api/vpaa route: only the VPAA role may call them. */
export const VPAA_ROLES = ["VPAA"];

/**
 * Runs `handler({ user })` for a VPAA caller, mapping input errors to 4xx.
 * `limiter` names a rateLimiters entry for the write routes.
 */
export async function vpaaRoute(req, handler, { limiter = null } = {}) {
  if (limiter) {
    const limited = await rateLimiters[limiter](req);
    if (limited.error)
      return NextResponse.json(
        { message: limited.error },
        { status: limited.status, headers: limited.headers },
      );
  }
  const { user, error, status, headers } = await requireRole(req, VPAA_ROLES);
  if (error) return NextResponse.json({ message: error, error }, { status, headers });
  try {
    await connectDB();
    const result = await handler({ user });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof VpaaInputError || err instanceof SpecialCategoryInputError)
      return NextResponse.json({ message: err.message }, { status: err.status });
    console.error("[vpaa]", err);
    return NextResponse.json(
      { message: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
}

/** The term in the query string, defaulting to the active one. */
export function termFromQuery(searchParams, active) {
  const school_year = searchParams.get("school_year") || active?.school_year;
  const semester = searchParams.get("semester") || active?.semester;
  return parseTerm({ school_year, semester });
}

export async function readJson(req) {
  try {
    return await req.json();
  } catch {
    throw new VpaaInputError("The request body is not valid JSON.");
  }
}
