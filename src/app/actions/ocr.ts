"use server";

import { and, eq, gt, lte, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

export async function getAdultCompanionCount(): Promise<number> {
  const [result] = await db
    .select({ count: sql<number>`count(*)` })
    .from(users)
    .where(
      and(
        gt(users.age, 29),
        eq(users.registrationStatus, "completado"),
        ne(users.role, "ponente"),
      ),
    );
  return Number(result.count);
}

export async function getRegularRegistrationCount(): Promise<number> {
  const [result] = await db
    .select({ count: sql<number>`count(*)` })
    .from(users)
    .where(
      and(
        lte(users.age, 29),
        eq(users.registrationStatus, "completado"),
        ne(users.role, "ponente"),
      ),
    );
  return Number(result.count);
}
