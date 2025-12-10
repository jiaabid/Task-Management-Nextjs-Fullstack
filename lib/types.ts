export type Task = {
  id: string;
  title: string;
  description?: string;
  completed: boolean;
  createdAt: number;
  updatedAt: number;
  pendingSync?: boolean;
};

export type OperationType = "create" | "update" | "delete";

export type QueuedOperation = {
  id: string;
  type: OperationType;
  endpoint: string;
  payload: Record<string, unknown>;
  timestamp: number;
};

export type BulkOperation =
  | { type: Extract<OperationType, "create" | "update">; payload: Task }
  | { type: "delete"; payload: { id: string } };
