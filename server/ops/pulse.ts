/**
 * What this server process has seen since it started: when each timer last ran and how the
 * last emails went. In memory on purpose. It holds times and counts, never who or what.
 */

export type JobName = "emails" | "reminders";
export interface JobPulse {
  lastRunAt: Date | null;
  lastOkAt: Date | null;
}

export const pulse = {
  startedAt: new Date(),
  jobs: { emails: { lastRunAt: null, lastOkAt: null }, reminders: { lastRunAt: null, lastOkAt: null } } as Record<JobName, JobPulse>,
  mail: { lastOkAt: null as Date | null, lastFailAt: null as Date | null, failedInARow: 0 },
};

/** Runs a timer's work and notes that it ran, and whether it finished. Errors still reach the caller. */
export async function track<T>(job: JobName, work: () => Promise<T>): Promise<T> {
  pulse.jobs[job].lastRunAt = new Date();
  const result = await work();
  pulse.jobs[job].lastOkAt = new Date();
  return result;
}

export function mailWorked() {
  pulse.mail.lastOkAt = new Date();
  pulse.mail.failedInARow = 0;
}
export function mailFailed() {
  pulse.mail.lastFailAt = new Date();
  pulse.mail.failedInARow++;
}
