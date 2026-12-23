import { createFileRoute } from "@tanstack/react-router";

// The website's help chat, for admins: its conversations, its monthly limit and its switch.
export const Route = createFileRoute("/api/help-chats")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { helpChatAdminGet } = await import("@/lib/help-chat.server");
        return helpChatAdminGet(request);
      },
      POST: async ({ request }) => {
        const { helpChatAdminPost } = await import("@/lib/help-chat.server");
        return helpChatAdminPost(request);
      },
    },
  },
});
