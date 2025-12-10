import type { Task } from "@/lib/types";
import type { Task as PrismaTask } from "@/lib/generated/prisma";

export const toApiTask = (task: PrismaTask): Task => ({
  id: task.id,
  title: task.title,
  description: task.description ?? undefined,
  completed: task.completed,
  createdAt: task.createdAt.getTime(),
  updatedAt: task.updatedAt.getTime(),
  pendingSync: false,
});
