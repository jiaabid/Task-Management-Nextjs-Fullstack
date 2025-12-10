import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Task } from "@/lib/types";
import { toApiTask } from "../transform";

type Params = { params: { id: string } };

// export const dynamic = "force-dynamic";
// export const runtime = "nodejs";

export async function PUT(request: Request, context: { params: { id: string } }) {
  try {
    const body = (await request.json()) as Partial<Task>;
    const { id } = await context.params;
    const payload = {
      title: body.title?.trim(),
      description:
        body.description === undefined ? undefined : body.description.trim() || null,
      completed: body.completed,
      createdAt: body.createdAt ? new Date(body.createdAt) : undefined,
      updatedAt: new Date(),
    };

    const existing = await prisma.task.findUnique({ where: { id } });

    if (existing) {
      const updated = await prisma.task.update({
        where: { id },
        data: payload,
      });
      return NextResponse.json(toApiTask(updated));
    }

    const created = await prisma.task.create({
      data: {
        id: id,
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

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  const { id } = await context.params;
  try {

    console.log(`Deleting task with id: ${id}`);
    await prisma.task.delete({ where: { id } });
    return NextResponse.json({ id });
  } catch (err: Error | any) {
    console.warn(`Error`, err);
    // Treat missing as success to keep sync idempotent
    return NextResponse.json({ id }, { status: 500, statusText: err?.message || 'Server error' });
  }
}
