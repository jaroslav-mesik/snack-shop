import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const apiKey =
    process.env.PACKETA_API_KEY ||
    process.env.NEXT_PUBLIC_PACKETA_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { isValid: false, error: "Packeta API key is not configured." },
      { status: 503 },
    );
  }

  const body = await request.json();
  const response = await fetch(
    "https://widget.packeta.com/v6/pps/api/widget/v1/validate",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Language": "sk",
      },
      body: JSON.stringify({
        apiKey,
        point: body.point,
        options: body.options,
      }),
    },
  );

  const result = await response.json();
  return NextResponse.json(result, { status: response.status });
}
