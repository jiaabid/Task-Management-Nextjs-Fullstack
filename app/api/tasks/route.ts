import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Task } from "@/lib/types";
import { toApiTask } from "./transform";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const tasks = await prisma.task.findMany({
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json(tasks.map(toApiTask));
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<Task>;
    const created = await prisma.task.create({
      data: {
        id: body.id ?? crypto.randomUUID(),
        title: body.title?.trim() ?? "",
        description: body.description?.trim() || null,
        completed: body.completed ?? false,
        createdAt: body.createdAt ? new Date(body.createdAt) : undefined,
      },
    });

    return NextResponse.json(toApiTask(created), { status: 201 });
  } catch (error) {
    console.error("POST /api/tasks failed", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
