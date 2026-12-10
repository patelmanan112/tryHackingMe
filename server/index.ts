import "dotenv/config";
import { createApp } from "./app.js";
import { createLlmAdapter } from "./adapters/index.js";

const port = Number(process.env.PORT) || 3001;
const adapter = createLlmAdapter();
const app = createApp({ adapter });

app.listen(port, () => {
  console.log(
    `BriefReady server listening on http://localhost:${port} (provider=${adapter.info.id})`
  );
});
