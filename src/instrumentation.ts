export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SCHEDULER_ENABLED === "true") {
    const { startScheduler } = await import("./lib/scheduler");
    startScheduler();
  }
}
