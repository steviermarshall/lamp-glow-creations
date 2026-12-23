import { createFileRoute } from "@tanstack/react-router";

// The website's help chat, for anyone. GET: is Claude answering? POST: one question.
export const Route = createFileRoute("/api/help-chat")({
  server: {
    handlers: {
      GET: async () => {
        const { helpChatStatus } = await import("@/lib/help-chat.server");
        return helpChatStatus();
      },
      POST: async ({ request }) => {
        const { helpChatAsk } = await import("@/lib/help-chat.server");
        return helpChatAsk(request);
      },
    },
  },
});
