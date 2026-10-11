import { Resend } from 'resend';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { BadRequestError } from '../utils/errors';

/**
 * Canal de salida por correo, via la API de Resend. El TRANSPORTE no se configura
 * desde el panel: la credencial es `RESEND_API_KEY` (env) y sin ella el canal
 * queda apagado. Lo unico editable es el REMITENTE (`remitente*` de la fila unica
 * de `ConfiguracionNotificacion`, pantalla Webhooks), y se lee en cada envio
 * porque puede haber cambiado hace un segundo. A quien se le manda no esta aca:
 * lo decide cada `ReglaWebhook`.
 *
 * ⚠️ Resend solo acepta un `From` de un dominio verificado en la cuenta (hoy
 * `larreadg.dev`, default `aguard@larreadg.dev`). Un remitente de otro dominio
 * cargado en Webhooks hace que Resend rechace el envio.
 */

export interface CorreoSaliente {
  para: string | string[];
  asunto: string;
  texto: string;
  html?: string;
}

/** Parte `"a@x.com, b@y.com"` en una lista limpia, sin vacios ni duplicados. */
export function parsearDestinatarios(crudo: string): string[] {
  const partes = crudo
    .split(',')
    .map((parte) => parte.trim())
    .filter(Boolean);
  return [...new Set(partes)];
}

/** `true` si el servidor tiene con que mandar correos. */
export function correoDisponible(): boolean {
  return Boolean(env.resendApiKey);
}

/** El `From` que se usa cuando la pantalla Webhooks no definio uno. */
export function remitentePorDefecto(): string {
  return env.resendFrom;
}

// El cliente se crea recien en el primer envio: el constructor de Resend tira si
// no hay API key, y la app tiene que poder arrancar sin ella.
let cliente: Resend | null = null;

function obtenerCliente(): Resend {
  if (!env.resendApiKey) {
    throw new BadRequestError('El envio de correos no esta disponible en este servidor.');
  }
  cliente ??= new Resend(env.resendApiKey);
  return cliente;
}

/** Cabecera `From` ya armada con el remitente configurado en Webhooks. */
async function resolverRemitente(): Promise<string> {
  const config = await prisma.configuracionNotificacion.findUnique({
    where: { id: 1 },
    select: { remitenteNombre: true, remitenteCorreo: true },
  });

  const correoFrom = config?.remitenteCorreo || remitentePorDefecto();
  return config?.remitenteNombre
    ? `"${config.remitenteNombre.replace(/"/g, '')}" <${correoFrom}>`
    : correoFrom;
}

/**
 * Envia un correo. La API de Resend NO tira ante un rechazo (devuelve
 * `{ error }`), asi que aca se convierte en excepcion: el llamador decide si la
 * traduce a 502 o la registra y sigue, igual que con cualquier otro fallo.
 */
export async function enviarCorreo(correo: CorreoSaliente): Promise<void> {
  const resend = obtenerCliente();
  const from = await resolverRemitente();

  const { error } = await resend.emails.send({
    from,
    to: correo.para,
    subject: correo.asunto,
    text: correo.texto,
    ...(correo.html ? { html: correo.html } : {}),
  });

  if (error) {
    throw new Error(`${error.name}: ${error.message}`);
  }
}
