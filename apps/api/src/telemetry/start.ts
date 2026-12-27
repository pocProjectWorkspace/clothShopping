/** Side-effect module: the first import of main.ts, so instrumentation wraps every later require. */
import { startTelemetry } from './tracing';

startTelemetry();
