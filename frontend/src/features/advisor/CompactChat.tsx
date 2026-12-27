import Conversation from "./Conversation";
import { useAdvisorChat } from "./useAdvisorChat";

export default function CompactChat() {
  return <Conversation compact chat={useAdvisorChat()} />;
}
