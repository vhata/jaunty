// Entrypoint used only by the loopback Playwright harness.
import { createWorker } from "./index.js";

const worker = createWorker({
  id: "test",
  name: "Test",
  profile(url) {
    const subject = url.searchParams.get("user") || "alex";
    if (!["alex", "sam"].includes(subject)) return null;
    return {
      subject,
      name: subject === "alex" ? "Alex" : "Sam",
      email: subject + "@example.invalid",
    };
  },
});

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1")
      return new Response(null, { status: 404 });
    return worker.fetch(request, env);
  },
};
