import { PrismaClient } from '@prisma/client';

// Las transacciones interactivas (`$transaction(async (tx) => ...)`) tienen por
// defecto 5 s de vida y 2 s para conseguir conexion. Contra el pooler de Supabase
// cada consulta es una ida y vuelta de red (se midio ~1 s por `SELECT 1` en dias
// malos), asi que una transaccion de 15-20 consultas se pasaba del limite y fallaba
// con P2028 ("Transaction not found"): el ciudadano veia un 500 al enviar el
// reporte. El techo alto no hace mas lentas las que andan bien; solo evita matar
// las que tardan por la red.
export const prisma = new PrismaClient({
  transactionOptions: {
    maxWait: 10_000,
    timeout: 30_000,
  },
});
