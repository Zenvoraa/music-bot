const { createApplication } = require('./src/app');
const { logger } = require('./src/utils/logger');

const app = createApplication();

let shuttingDown = false;
async function handleShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  await app.stop(signal);
  process.exit(0);
}

process.once('SIGINT', () => handleShutdown('SIGINT'));
process.once('SIGTERM', () => handleShutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Promise Rejection', {
    source: 'process',
    error: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined
  });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception', {
    source: 'process',
    error: err.message,
    stack: err.stack
  });
});

app.start().catch(async (err) => {
  logger.error('Failed to start Music Downloader Bot', {
    source: 'bootstrap',
    error: err.message
  });
  await app.stop('STARTUP_ERROR');
  process.exit(1);
});
