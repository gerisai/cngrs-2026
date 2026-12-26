import { type NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/app/actions/auth";
import {
  appleInstallUrl,
  googleInstallUrl,
  installedWallets,
  syncPass,
} from "@/lib/wallet";

// Ruta y no Server Action: Safari sólo abre Apple Wallet si el .pkpass llega
// como respuesta con su Content-Type.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ platform: string }> },
) {
  const { platform } = await params;
  if (platform !== "apple" && platform !== "google") {
    return fail("No encontrado", 404);
  }

  const user = await getSessionUser();
  if (!user) return fail("Inicia sesión para obtener tu pase", 401);
  if (user.role !== "user" || user.registrationStatus !== "completado") {
    return fail("Tu pase se activará al completar tu pago", 403);
  }

  if (!process.env.WALLETWALLET_API_KEY) {
    return fail("Los pases de wallet no están disponibles", 503);
  }

  if ((await installedWallets(user.walletSerial))[platform]) {
    return fail("Tu pase ya está en tu wallet", 409);
  }

  try {
    const { serial, applePass } = await syncPass(user.id);
    if (platform === "google") {
      return NextResponse.redirect(googleInstallUrl(serial));
    }
    // Pase ya existente: la API no devuelve el archivo, se instala desde su página
    if (!applePass) return NextResponse.redirect(appleInstallUrl(serial));
    return new NextResponse(Buffer.from(applePass, "base64"), {
      headers: {
        "Content-Type": "application/vnd.apple.pkpass",
        "Content-Disposition": 'attachment; filename="CNGRS26.pkpass"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error al crear el pase de wallet:", error);
    return fail("No se pudo crear tu pase. Descarga el boleto en PDF.", 502);
  }
}

function fail(message: string, status: number) {
  return new NextResponse(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
