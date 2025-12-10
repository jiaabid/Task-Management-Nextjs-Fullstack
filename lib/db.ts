import Dexie, { Table } from "dexie";
import type { QueuedOperation, Task } from "./types";

export class TaskDatabase extends Dexie {
  tasks!: Table<Task>;
  queue!: Table<QueuedOperation>;

  constructor() {
    super("OfflineTaskManager");
    this.version(1).stores({
      tasks: "id, updatedAt, completed",
      queue: "id, timestamp, type",
    });
  }
}

let db: TaskDatabase | null = null;

export function getDb() {
  if (typeof indexedDB === "undefined") {
    throw new Error("IndexedDB is not available in this environment.");
  }

  if (!db) {
    db = new TaskDatabase();
  }
  return db;
}
