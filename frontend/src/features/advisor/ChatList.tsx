import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { User } from "firebase/auth";
import { Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, ErrorNotice } from "../../components/ui";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import type { AdvisorChat } from "./useAdvisorChat";

type SavedChat = { sessionId: string; updatedAt: string; title: string };

export default function ChatList({ user, chat }: { user: User; chat: AdvisorChat }) {
  const { t } = useTranslation("advisor");
  const format = useFormat();
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ["advisor-chats", user.uid],
    queryFn: async () =>
      api<{ sessions: SavedChat[] }>("/advisor/history", { token: await user.getIdToken() }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) =>
      api(`/advisor/history/${id}`, { method: "DELETE", token: await user.getIdToken() }),
    onSuccess: (_, id) => {
      if (id === chat.sessionId) chat.openChat();
      return client.invalidateQueries({ queryKey: ["advisor-chats"] });
    },
  });
  const chats = list.data?.sessions ?? [];

  return (
    <aside className="chat-list" aria-label={t("chats")}>
      <h2>{t("chats")}</h2>
      {(list.isError || remove.isError) && <ErrorNotice error={list.error ?? remove.error} />}
      {list.isSuccess && chats.length === 0 && <p className="lead-text">{t("noChats")}</p>}
      <ul>
        {chats.map(({ sessionId, title, updatedAt }) => (
          <li key={sessionId} className={sessionId === chat.sessionId ? "is-current" : undefined}>
            <button
              type="button"
              disabled={chat.loading}
              aria-current={sessionId === chat.sessionId || undefined}
              onClick={() => chat.openChat(sessionId)}
            >
              <span dir="auto">{title || t("untitled")}</span>
              <small>{format.day(updatedAt)}</small>
            </button>
            <button
              type="button"
              className="chat-delete"
              aria-label={t("deleteChat", { title })}
              disabled={remove.isPending}
              onClick={() => remove.mutate(sessionId)}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <Button look="soft" disabled={chat.loading} onClick={() => chat.openChat()}>
        <Plus size={20} aria-hidden="true" /> {t("newChat")}
      </Button>
    </aside>
  );
}
