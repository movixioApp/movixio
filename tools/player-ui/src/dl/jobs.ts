// What is asked to be downloaded and has no release yet (get.tsx finds one): it is on the screens at once, as the first
// step of the download, and goes to the engine's list (native.ts) once a release is opened.

import { useSyncExternalStore } from 'react';
import { keyOf } from './util';

export interface Job {
  id: number;
  card: any;
  season: number;       // 0: a film
  eps: number[];        // the episodes still to be found; a film: [0]
  state: 'find' | 'open' | 'fail';
  step: string;         // what is going on, in words
  off?: boolean;        // cancelled
}

let jobs: Job[] = [];
let last = 0;
const subs = new Set<() => void>();

function set(next: Job[]) {
  jobs = next;
  subs.forEach((fn) => { try { fn(); } catch (e) { /* one listener must not stop the rest */ } });
}

export function getJobs(): Job[] {
  return jobs;
}

export function subscribeJobs(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

export function useJobs(): Job[] {
  return useSyncExternalStore(subscribeJobs, getJobs);
}

export function addJob(j: Omit<Job, 'id' | 'state' | 'step'>): Job {
  const job: Job = { ...j, id: ++last, state: 'find', step: '' };
  // what failed before gives way to the new try
  const mine = new Set(job.eps.map((e) => keyOf(j.card, j.season, e)));
  set(jobs.filter((x) => !(x.state === 'fail' && x.eps.some((e) => mine.has(keyOf(x.card, x.season, e))))).concat(job));
  return job;
}

/** The job's own object stays (its runner holds it); the list is a new one, so that React sees the change. */
export function touchJob(job: Job, put: Partial<Job>) {
  Object.assign(job, put);
  set(jobs.slice());
}

export function dropJob(job: Job) {
  job.off = true;
  set(jobs.filter((x) => x !== job));
}

export function jobOf(card: any, season = 0, episode = 0): Job | undefined {
  const key = keyOf(card, season, episode);
  return jobs.find((x) => x.eps.some((e) => keyOf(x.card, x.season, e) === key));
}
