"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { TaskRepository } from "@/lib/taskRepository";
import type { Task } from "@/lib/types";

type FormState = { title: string; description: string };

export default function Home() {
  const [repo] = useState(() => new TaskRepository());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [queueSize, setQueueSize] = useState(0);
  const [form, setForm] = useState<FormState>({ title: "", description: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refreshLocal = useCallback(async () => {
    const [localTasks, queued] = await Promise.all([
      repo.getLocalTasks(),
      repo.getQueueLength(),
    ]);
    setTasks(localTasks);
    setQueueSize(queued);
  }, [repo]);

  useEffect(() => {
    setHydrated(true);
    let cancelled = false;

    const bootstrap = async () => {
      await refreshLocal();
      try {
        const latest = await repo.refreshFromNetwork();
        if (!cancelled) {
          setTasks(latest);
          setLastSynced(Date.now());
        }
      } catch {
        if (!cancelled) {
          setMessage(
            "Working offline. Changes stay local and sync once you are back online."
          );
        }
      } finally {
        const queued = await repo.getQueueLength();
        if (!cancelled) {
          setQueueSize(queued);
        }
      }
    };

    bootstrap();

    const flushInitialQueue = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      const queued = await repo.getQueueLength();
      if (queued === 0) return;
      setSyncing(true);
      try {
        await repo.processQueue();
        await refreshLocal();
      } finally {
        setSyncing(false);
      }
    };

    flushInitialQueue();

    const handleOnline = async () => {
      setIsOnline(true);
      setSyncing(true);
      await repo.processQueue();
      await refreshLocal();

      try {
        const latest = await repo.refreshFromNetwork();
        setTasks(latest);
        setLastSynced(Date.now());
      } catch {
        setMessage("Back online but waiting for the server to respond.");
      } finally {
        setQueueSize(await repo.getQueueLength());
        setSyncing(false);
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      setMessage("Offline mode enabled. Changes will sync when possible.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      cancelled = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [refreshLocal, repo]);
  const resetForm = () => {
    setForm({ title: "", description: "" });
    setEditingId(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.title.trim()) return;

    setMessage(null);

    if (editingId) {
      await repo.updateTask(editingId, {
        title: form.title,
        description: form.description || undefined,
      });
    } else {
      await repo.createTask({
        title: form.title,
        description: form.description || undefined,
      });
    }

    await refreshLocal();
    resetForm();
  };

  const toggleComplete = async (task: Task) => {
    await repo.updateTask(task.id, { completed: !task.completed });
    await refreshLocal();
  };

  const removeTask = async (task: Task) => {
    console.log('deleting task',task.id)
    await repo.deleteTask(task.id);
    await refreshLocal();
  };

  const startEditing = (task: Task) => {
    setEditingId(task.id);
    setForm({ title: task.title, description: task.description ?? "" });
  };

  const lastSyncedText = useMemo(() => {
    if (!lastSynced) return "Awaiting first sync";
    const date = new Date(lastSynced);
    return `Last synced ${date.toLocaleDateString()} at ${date.toLocaleTimeString()}`;
  }, [lastSynced]);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-stone-100 to-white text-stone-900">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-12">
          <div className="h-10 w-48 animate-pulse rounded-full bg-stone-200" />
          <div className="h-[420px] animate-pulse rounded-2xl bg-white/70" />
        </div>
      </div>
    );
  }

  
  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-stone-100 to-white text-stone-900">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-12">
        <header className="flex flex-col gap-3">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-orange-700">
            Offline-first workspace
          </p>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold text-stone-900 sm:text-4xl">
                Task Management Playground
              </h1>
              <p className="mt-2 max-w-2xl text-base text-stone-600">
                Create, edit, and complete tasks with optimistic updates,
                IndexedDB caching, and an offline write queue that syncs when
                you are back online.
              </p>
            </div>
            <div
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium shadow-sm ${
                isOnline
                  ? "bg-emerald-100 text-emerald-900"
                  : "bg-amber-100 text-amber-900"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isOnline ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {isOnline ? "Online" : "Offline"}
            </div>
          </div>
        </header>

        <section className="grid gap-4 md:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-2xl border border-stone-200 bg-white/80 p-6 shadow-sm backdrop-blur">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-stone-900">
                Tasks ({tasks.length})
              </h2>
              <div className="text-xs text-stone-500">{lastSyncedText}</div>
            </div>

            <div className="flex flex-col gap-3">
              {tasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 px-4 py-8 text-center text-sm text-stone-500">
                  No tasks yet. Add your first task to see offline persistence in
                  action.
                </div>
              ) : (
                tasks.map((task) => (
                  <div
                    key={task.id}
                    className="group flex items-start gap-3 rounded-xl border border-stone-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <button
                      onClick={() => toggleComplete(task)}
                      className={`mt-1 flex h-5 w-5 items-center justify-center rounded-full border transition ${
                        task.completed
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-stone-300 bg-white text-white hover:border-stone-400"
                      }`}
                      aria-label="Toggle complete"
                    >
                      {task.completed && "\u2713"}
                    </button>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p
                          className={`text-base font-semibold text-stone-900 ${
                            task.completed ? "line-through opacity-60" : ""
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.pendingSync && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                            Unsynced
                          </span>
                        )}
                      </div>
                      {task.description && (
                        <p className="mt-1 text-sm text-stone-600">
                          {task.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-stone-500">
                        <span>
                          Updated {new Date(task.updatedAt).toLocaleString()}
                        </span>
                        <span className="h-1 w-1 rounded-full bg-stone-300" />
                        <span>
                          Created {new Date(task.createdAt).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => startEditing(task)}
                        className="rounded-lg border border-stone-200 px-3 py-2 text-sm font-medium text-stone-700 transition hover:border-stone-300 hover:bg-stone-50"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => removeTask(task)}
                        className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 transition hover:border-red-300 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="rounded-2xl border border-stone-200 bg-white/80 p-5 shadow-sm backdrop-blur">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-stone-900">
                  {editingId ? "Edit task" : "Add a task"}
                </h2>
                {editingId && (
                  <button
                    onClick={resetForm}
                    className="text-sm font-medium text-orange-700 hover:underline"
                  >
                    Cancel edit
                  </button>
                )}
              </div>
              <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
                <label className="text-sm font-medium text-stone-700">
                  Title
                  <input
                    value={form.title}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, title: e.target.value }))
                    }
                    placeholder="Draft marketing plan"
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm shadow-sm outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
                    required
                  />
                </label>
                <label className="text-sm font-medium text-stone-700">
                  Details
                  <textarea
                    value={form.description}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        description: e.target.value,
                      }))
                    }
                    placeholder="Add context, links, or checklist notes"
                    className="mt-1 min-h-[96px] w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm shadow-sm outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
                  />
                </label>
                <button
                  type="submit"
                  className="mt-2 inline-flex items-center justify-center rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
                >
                  {editingId ? "Save changes" : "Add task"}
                </button>
              </form>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white/80 p-5 shadow-sm backdrop-blur">
              <h3 className="text-sm font-semibold uppercase tracking-[0.2em] text-stone-700">
                Sync status
              </h3>
              <div className="mt-3 flex flex-col gap-2 text-sm text-stone-700">
                <div className="flex items-center justify-between">
                  <span>Queued writes</span>
                  <span className="rounded-full bg-stone-900 px-2 py-1 text-xs font-semibold text-white">
                    {queueSize}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Syncing</span>
                  <span
                    className={`rounded-full px-2 py-1 text-xs font-semibold ${
                      syncing
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-stone-100 text-stone-700"
                    }`}
                  >
                    {syncing ? "In progress" : "Idle"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Network</span>
                  <span
                    className={`rounded-full px-2 py-1 text-xs font-semibold ${
                      isOnline
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {isOnline ? "Online" : "Offline"}
                  </span>
                </div>
                {message && (
                  <div className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">
                    {message}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
