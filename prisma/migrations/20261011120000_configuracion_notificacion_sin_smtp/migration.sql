-- El correo sale por la API de Resend (RESEND_API_KEY en env): el transporte SMTP
-- deja de configurarse desde el panel. Solo queda la identidad del remitente.
-- La contrasena SMTP cifrada (smtpSecreto) se descarta con la columna.
ALTER TABLE "ConfiguracionNotificacion" DROP COLUMN "smtpHabilitado",
DROP COLUMN "smtpHost",
DROP COLUMN "smtpPuerto",
DROP COLUMN "smtpSecreto",
DROP COLUMN "smtpSeguridad",
DROP COLUMN "smtpUsuario";
