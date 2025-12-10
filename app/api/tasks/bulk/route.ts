import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { OperationType, Task } from "@/lib/types";
import { toApiTask } from "../transform";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Operation =
  | { type: Extract<OperationType, "create" | "update">; payload: Task }
  | { type: "delete"; payload: { id: string } };

type BulkRequest = { operations: Operation[] };

export async function POST(request: Request) {
  const body = (await request.json()) as BulkRequest;
  const operations = body.operations ?? [];

  if (!Array.isArray(operations) || operations.length === 0) {
    return NextResponse.json({ message: "No operations to process." }, { status: 400 });
  }

  const applied: Task[] = [];
  const deletedIds: string[] = [];

  await prisma.$transaction(async (tx) => {
    for (const operation of operations) {
      if (operation.type === "delete") {
        const id = operation.payload.id;
        try {
          await tx.task.delete({ where: { id } });
          deletedIds.push(id);
        } catch {
          // ignore missing deletes to keep sync flowing
        }
        continue;
      }

      const payload = operation.payload;
      const data = {
        title: payload.title?.trim() ?? "",
        description: payload.description?.trim() || null,
        completed: payload.completed ?? false,
        createdAt: payload.createdAt ? new Date(payload.createdAt) : undefined,
        updatedAt: payload.updatedAt ? new Date(payload.updatedAt) : undefined,
      };

      if (operation.type === "create") {
        const created = await tx.task.upsert({
          where: { id: payload.id },
          update: data,
          create: { id: payload.id ?? crypto.randomUUID(), ...data },
        });
        applied.push(toApiTask(created));
      } else if (operation.type === "update") {
        try {
          const updated = await tx.task.update({
            where: { id: payload.id },
            data,
          });
          applied.push(toApiTask(updated));
        } catch {
          // If missing, create to avoid losing data
          const created = await tx.task.create({
            data: { id: payload.id ?? crypto.randomUUID(), ...data },
          });
          applied.push(toApiTask(created));
        }
      }
    }
  });

  return NextResponse.json({ applied, deletedIds });
}
