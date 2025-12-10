import type { Task } from "@/lib/types";

export const taskStore: Task[] = [];

export const upsertTask = (task: Task) => {
  const index = taskStore.findIndex((item) => item.id === task.id);
  if (index >= 0) {
    taskStore[index] = task;
  } else {
    taskStore.push(task);
  }
  return task;
};

export const removeTask = (id: string) => {
  const index = taskStore.findIndex((item) => item.id === id);
  if (index >= 0) {
    taskStore.splice(index, 1);
  }
};
