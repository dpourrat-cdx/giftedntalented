import { buildApp } from "./app.js";
import { configuredDashboard } from "./routes/quality.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { buildNovaRuntime } from "./services/nova/runtime.js";

// US20: v2 is disabled unless configured; an invalid configuration only disables v2.
const nova = await buildNovaRuntime(process.env);
if (nova.problem) logger.error({ event: "nova_config_invalid", reason: nova.problem }, "Nova v2 disabled");
const { deps, origins } = nova;
const admin = deps && configuredDashboard(process.env, () => {
  try { return deps.registry.forStart(); } catch { return undefined; }
});
const app = buildApp({ deps, origins }, admin ?? undefined);

app.listen(env.PORT, () => {
  logger.info(
    {
      port: env.PORT,
      environment: env.NODE_ENV,
      novaMode: nova.deps ? nova.mode : "disabled",
    },
    "Captain Nova backend is listening",
  );
});
