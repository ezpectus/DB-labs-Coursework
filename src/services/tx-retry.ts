// Owner: Denys Stepanenko (@ezpectus)
// Files: src/services/tx-retry.ts
import { Prisma } from "@prisma/client";
import { AppError } from "../domain/app-error";

// Інтерактивні транзакції на одному PrismaClient стартують серійно
// (доведено probe-тестом inc-009: два клієнти — обидва живі, один клієнт —
// програвший P2028 навіть без конфлікту по рядках). P2028 означає, що
// транзакція НЕ ВСТИГЛА ПОЧАТИСЬ — жодного запиту не виконано, стану нема,
// тому повтор завжди безпечний. Ретраїмо лише цей код, з малим бюджетом
// спроб і затримкою, що перекриває серійне вікно старту (~2с за заміром).
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2100;

function isTransactionStartupTimeout(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2028"
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withTransactionRetry<T>(
  operation: () => Promise<T>,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isTransactionStartupTimeout(error) || attempt === MAX_ATTEMPTS) {
        if (isTransactionStartupTimeout(error) && attempt === MAX_ATTEMPTS) {
          throw new AppError("CONCURRENT_TRANSACTION_BUSY", 503);
        }
        throw error;
      }
      lastError = error;
      await sleep(RETRY_DELAY_MS);
    }
  }
  throw lastError;
}
