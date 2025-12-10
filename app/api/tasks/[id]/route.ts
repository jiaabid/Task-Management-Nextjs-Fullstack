import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Task } from "@/lib/types";
import { toApiTask } from "../transform";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(request: Request, { params }: Params) {
  try {
    const body = (await request.json()) as Partial<Task>;

    const payload = {
      title: body.title?.trim(),
      description:
        body.description === undefined ? undefined : body.description.trim() || null,
      completed: body.completed,
      createdAt: body.createdAt ? new Date(body.createdAt) : undefined,
      updatedAt: new Date(),
    };

    const existing = await prisma.task.findUnique({ where: { id: params.id } });

    if (existing) {
      const updated = await prisma.task.update({
        where: { id: params.id },
        data: payload,
      });
      return NextResponse.json(toApiTask(updated));
    }

    const created = await prisma.task.create({
      data: {
        id: params.id,
        ...payload,
        title: payload.title ?? "",
        completed: payload.completed ?? false,
        createdAt: payload.createdAt ?? new Date(),
      },
    });

    return NextResponse.json(toApiTask(created), { status: 201 });
  } catch (error) {
    console.error("PUT /api/tasks/[id] failed", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

export async function DELETE(_: Request, { params }: Params) {
  try {
    await prisma.task.delete({ where: { id: params.id } });
    return NextResponse.json({ id: params.id });
  } catch {
    // Treat missing as success to keep sync idempotent
    return NextResponse.json({ id: params.id }, { status: 200 });
  }
}
