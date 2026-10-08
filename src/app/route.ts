import { db } from "@/prisma/db";
import { NextResponse } from "next/server";

export async function GET() {
  const products = await db.orm.public.Product.all();

  return NextResponse.json(products);
}