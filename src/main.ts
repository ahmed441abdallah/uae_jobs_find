import { bootstrapApp } from './bootstrap';

/**
 * Main application entrypoint: Telegram bot + REST admin/health API.
 * The BullMQ processor + scheduler also run in this process unless
 * RUN_WORKER_IN_PROCESS=false (see AppModule). In Docker Compose a
 * separate worker service (src/worker.ts) runs alongside.
 * Start with: npm start
 */
void bootstrapApp();
