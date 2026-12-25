import "dotenv/config";
import { z } from "zod";
import { Prisma, PrismaClient } from "@prisma/client";

const int = (value: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(value);
export const config = z.object({
  PORT: int(3000, 1, 65535),
  APP_BASE_URL: z.url().default(process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  HOST: z.enum(["127.0.0.1", "0.0.0.0"]).default(process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"),
  LLM_PROVIDER: z.enum(["gemini", "groq", "openrouter"]).default("gemini"),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  PASSWORD_RESET_FROM: z.string().optional(),
  PASSWORD_RESET_TTL_MINUTES: int(15, 5, 60),
  WEATHER_ENABLED: z.enum(["true", "false"]).default("true").transform(value => value === "true"),
  GEMINI_REQUEST_INTERVAL_MS: z.coerce.number().int().min(0).max(60000).default(0),
  CONFIRMATION_TTL_SECONDS: int(300, 5, 1800),
  ORDER_SIMULATION_SPEED: z.coerce.number().min(1).max(3600).default(1),
  DELIVERY_FEE_PAISE: int(0, 0, 100000),
  TRAVEL_SPEED_KMH: z.coerce.number().min(5).max(80).default(22),
  TRUST_PROXY_HOPS: int(0, 0, 5),
  DATASET_DIR: z.string().default("data/twiggy_genie_v1")
}).parse(process.env);
export const db = new PrismaClient();
export async function transaction<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(run, { isolationLevel: "Serializable" });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") || attempt >= 3) throw error;
    }
  }
}
