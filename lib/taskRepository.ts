import { TaskDatabase, getDb } from "./db";
import type {
  BulkOperation,
  OperationType,
  QueuedOperation,
  Task,
} from "./types";

const JSON_HEADERS = { "Content-Type": "application/json" };

const isOnline = () =>
  typeof navigator === "undefined" ? true : navigator.onLine;

const methodFor = (type: OperationType) => {
  switch (type) {
    case "create":
      return "POST";
    case "update":
      return "PUT";
    case "delete":
      return "DELETE";
    default:
      return "POST";
  }
};

const chunk = <T,>(arr: T[], size: number) => {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    result.push(arr.slice(i, i + size));
  }
  return result;
};

const compactOperations = (queued: QueuedOperation[]): BulkOperation[] => {
  const map = new Map<string, BulkOperation>();

  for (const op of queued) {
    const payload = op.payload as Task | { id: string };
    const id = (payload as Task).id ?? (payload as { id?: string }).id;
    if (!id) continue;

    const existing = map.get(id);

    if (op.type === "create") {
      map.set(id, { type: "create", payload: payload as Task });
      continue;
    }

    if (op.type === "update") {
      if (existing?.type === "create") {
        const merged = { ...(existing.payload as Task), ...(payload as Task) };
        map.set(id, { type: "create", payload: merged });
      } else if (existing?.type === "update") {
        const merged = { ...(existing.payload as Task), ...(payload as Task) };
        map.set(id, { type: "update", payload: merged });
      } else {
        map.set(id, { type: "update", payload: payload as Task });
      }
      continue;
    }

    if (op.type === "delete") {
      if (existing?.type === "create") {
        map.delete(id);
      } else {
        map.set(id, { type: "delete", payload: { id } });
      }
    }
  }

  return Array.from(map.values());
};
export class TaskRepository {
  private db: TaskDatabase | null = null;

  private ensureDb() {
    if (!this.db) {
      if (
        typeof window === "undefined" ||
        typeof indexedDB === "undefined"
      ) {
        throw new Error("IndexedDB is not available in this environment.");
      }
      this.db = getDb();
    }
    return this.db;
  }

  async getLocalTasks() {
    const db = this.ensureDb();
    return db.tasks.orderBy("updatedAt").reverse().toArray();
  }

  async getQueueLength() {
    const db = this.ensureDb();
    return db.queue.count();
  }

  async cacheThenNetwork() {
    const cached = await this.getLocalTasks();
    this.refreshFromNetwork().catch(() => undefined);
    return cached;
  }

  async refreshFromNetwork() {
    const db = this.ensureDb();
    const response = await fetch("/api/tasks", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("Failed to fetch tasks from server.");
    }

    const tasks: Task[] = await response.json();
    await db.transaction("rw", [db.tasks], async () => {
      await db.tasks.clear();
      await db.tasks.bulkPut(
        tasks.map((task) => ({ ...task, pendingSync: false }))
      );
    });

    return this.getLocalTasks();
  }

  private async enqueueOperation(
    operation: Omit<QueuedOperation, "timestamp">
  ) {
    const db = this.ensureDb();
    await db.queue.put({ ...operation, timestamp: Date.now() });
  }

  private withPending(task: Task): Task {
    return { ...task, pendingSync: true };
  }

  async createTask(input: { title: string; description?: string }) {
    const now = Date.now();
    const newTask: Task = {
      id: crypto.randomUUID(),
      title: input.title.trim(),
      description: input.description?.trim(),
      completed: false,
      createdAt: now,
      updatedAt: now,
      pendingSync: !isOnline(),
    };

    const db = this.ensureDb();
    await db.tasks.put(newTask);

    if (!isOnline()) {
      await this.enqueueOperation({
        id: crypto.randomUUID(),
        type: "create",
        endpoint: "/api/tasks",
        payload: newTask,
      });
      return newTask;
    }

    try {
      const created = await this.sendToApi("create", "/api/tasks", newTask);
      if (created) {
        await db.tasks.put({ ...created, pendingSync: false });
      }
      return created;
    } catch {
      await this.enqueueOperation({
        id: crypto.randomUUID(),
        type: "create",
        endpoint: "/api/tasks",
        payload: newTask,
      });
      return this.withPending(newTask);
    }
  }

  async updateTask(
    id: string,
    updates: Partial<Omit<Task, "id" | "createdAt">>
  ) {
    const db = this.ensureDb();
    const existing = await db.tasks.get(id);
    if (!existing) {
      throw new Error("Task not found in cache.");
    }

    const updatedTask: Task = {
      ...existing,
      ...updates,
      updatedAt: Date.now(),
      pendingSync: existing.pendingSync || !isOnline(),
    };

    await db.tasks.put(updatedTask);

    if (!isOnline()) {
      await this.enqueueOperation({
        id: crypto.randomUUID(),
        type: "update",
        endpoint: `/api/tasks/${id}`,
        payload: updatedTask,
      });
      return updatedTask;
    }

    try {
      const updated = await this.sendToApi(
        "update",
        `/api/tasks/${id}`,
        updatedTask
      );
      if (updated) {
        await db.tasks.put({ ...updated, pendingSync: false });
      }
      return updated;
    } catch {
      await this.enqueueOperation({
        id: crypto.randomUUID(),
        type: "update",
        endpoint: `/api/tasks/${id}`,
        payload: updatedTask,
      });
      return this.withPending(updatedTask);
    }
  }

  async deleteTask(id: string) {
    const db = this.ensureDb();
    await db.tasks.delete(id);

    if (!isOnline()) {
      await this.enqueueOperation({
        id: crypto.randomUUID(),
        type: "delete",
        endpoint: `/api/tasks/${id}`,
        payload: { id },
      });
      return;
    }

    try {
      // await this.sendToApi("delete", `/api/tasks/${id}`, { id });
       const response = await fetch(`/api/tasks/${id}`, {
      method: "DELETE"});
      console.log('Delete response status:', response.status);
      if (!response.ok) {
        throw new Error("Failed to delete task from server.");
      }
    } catch {
      await this.enqueueOperation({
        id: crypto.randomUUID(),
        type: "delete",
        endpoint: `/api/tasks/${id}`,
        payload: { id },
      });
    }
  }

  async processQueue() {
    const db = this.ensureDb();
    const queued = await db.queue.orderBy("timestamp").toArray();

    if (!queued.length) {
      return this.getLocalTasks();
    }

    const operations = compactOperations(queued);
    const batches = chunk(operations, 25);

    for (const batch of batches) {
      const response = await fetch("/api/tasks/bulk", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ operations: batch }),
      });

      if (!response.ok) {
        throw new Error("Bulk queue processing failed");
      }

      const result = (await response.json()) as {
        applied: Task[];
        deletedIds: string[];
      };

      await db.transaction("rw", [db.tasks, db.queue], async () => {
        if (Array.isArray(result.deletedIds)) {
          for (const id of result.deletedIds) {
            await db.tasks.delete(id);
          }
        }
        if (Array.isArray(result.applied)) {
          await db.tasks.bulkPut(
            result.applied.map((task) => ({ ...task, pendingSync: false }))
          );
        }
      });
    }

    await db.queue.clear();
    return this.getLocalTasks();
  }

  private async sendToApi(
    type: OperationType,
    endpoint: string,
    payload: Record<string, unknown>
  ) {
    const response = await fetch(endpoint, {
      method: methodFor(type),
      headers: type === "delete" ? undefined : JSON_HEADERS,
      body: type === "delete" ? undefined : JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error("Failed request");
    }

    if (type === "delete") {
      return null;
    }

    return (await response.json()) as Task;
  }
}
