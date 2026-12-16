import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { rateLimiters } from "@/data/lib/rateLimit";
import { SpecialCategoryInputError } from "@/data/lib/specialCategories";

/* Shared by the student's /api/special-categories routes: any signed-in
   account; the service checks that the caller is a student. */
export async function studentRoute(req, handler, { limiter = null } = {}) {
  if (limiter) {
    const limited = await rateLimiters[limiter](req);
    if (limited.error)
      return NextResponse.json(
        { message: limited.error },
        { status: limited.status, headers: limited.headers },
      );
  }
  const { user, error, status, headers } = await requireAuth(req);
  if (error) return NextResponse.json({ message: error, error }, { status, headers });
  try {
    await connectDB();
    return NextResponse.json(await handler({ user }));
  } catch (err) {
    if (err instanceof SpecialCategoryInputError)
      return NextResponse.json({ message: err.message }, { status: err.status });
    console.error("[special-categories]", err);
    return NextResponse.json(
      { message: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
}

export async function readBody(req) {
  try {
    return await req.json();
  } catch {
    throw new SpecialCategoryInputError("The request body is not valid JSON.");
  }
}
