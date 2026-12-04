import { parentPort, workerData } from 'node:worker_threads';
import { runJobs, type Job } from './jobs';
import type { Content } from '@vanguard/sim';

const { content, jobs } = workerData as { content: Content; jobs: Job[] };
parentPort!.postMessage(runJobs(content, jobs));
